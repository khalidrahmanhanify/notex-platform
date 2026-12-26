/**
 * Studio's search: one box for the whole library. Semesters, subjects (their
 * teacher, room and day too), notes (every word written in them), slides and
 * files by their titles, and videos.
 *
 * MiniSearch (a small full-text index, in memory) finds words, half-typed
 * ones too, and when nothing has them, near misses. What it doesn't do is
 * added here: the exact text as typed, with its symbols ("SELECT *") or from
 * the middle of a word; the words around a match; and where in the note it is.
 *
 * Plain Node, no Electron, like the library service. What is inside a PDF or
 * a PowerPoint file is not searched.
 */

import MiniSearch from "minisearch";
import type { Library } from "@notex/content-engine";
import { fold, places, unfold, type Folded } from "../../src/fold.ts";

export type Kind = "semester" | "subject" | "note" | "file" | "video";
/** Pieces of a text to mark, as [start, end]. */
export type Marks = [number, number][];

export interface Hit {
  kind: Kind;
  id: string;
  semesterId: string;
  /** The subject it is in (a subject's own ID for a subject, "" for a semester). */
  subjectId: string;
  title: string;
  titleMarks: Marks;
  /** "Lecture 3", "PDF". */
  label: string;
  /** "Semester 4 · Web Technologies". */
  where: string;
  /** The words around the match, or a line about it. */
  excerpt: string;
  excerptMarks: Marks;
  /** For a match inside a note: the text that was found, and which of its places in the note this is (0 is the first). */
  find: { text: string; nth: number } | null;
}

export interface Found {
  /** Best first; at most LIMITS of each kind. */
  hits: Hit[];
  /** How many of each kind there are in all. */
  counts: Partial<Record<Kind, number>>;
  /** Nothing had the words as typed: these are near misses. */
  guess: boolean;
}

const LIMITS: Record<Kind, number> = { semester: 6, subject: 12, note: 40, file: 25, video: 12 };

/* ---------- A note's Markdown, as the text a reader sees ---------- */

export function plainText(markdown: string) {
  const prose = (text: string) =>
    text
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, " $1 ") // a picture: its description
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // a link: its words
      .replace(/<\/?[a-z][^>\n]*>/gi, " ")
      .replace(/^(?:[ \t]*>)+ ?/gm, "")
      .replace(/^\s*\[![A-Za-z]+\][-+]?/gm, "")
      .replace(/^\s{0,3}#{1,6}\s+/gm, "")
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/gm, "")
      .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|?)+\s*$/gm, " ") // a table's ruler, or a divider
      .replace(/\|/g, " ")
      .replace(/\*\*|__|~~/g, "")
      .replace(/(^|[\s(])[*_](?=\S)([^*_\n]+)[*_](?=$|[\s).,;:!?])/gm, "$1$2")
      .replace(/\\([\\`*_{}[\]()#+\-.!|>~$])/g, "$1");

  return markdown
    .split(/(^[ \t>]*```[^\n]*\n[\s\S]*?^[ \t>]*```[ \t]*$|`[^`\n]+`)/m)
    .map((part) => {
      if (/^[ \t>]*```/.test(part)) return part.replace(/^[ \t>]*```.*$/gm, " ");
      return part.length > 2 && part.startsWith("`") && part.endsWith("`") ? part.slice(1, -1) : prose(part);
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

/* ---------- The index ---------- */

interface Entry {
  key: number;
  hit: Omit<Hit, "titleMarks" | "excerpt" | "excerptMarks" | "find">;
  /** A line about it, shown when the match isn't in its text. */
  line: string;
  body: string;
  /** The searched fields, folded. */
  fields: { title: string; label: string; about: string; place: string; body: string };
  /** Its day, folded: found as it is written ("26 August"), not by its numbers alone. */
  date: string;
  foldedBody: Folded;
}

const WORD = /[\p{L}\p{N}]/u;
/** The words of a folded text. "c++" and "#include" stay whole. */
const words = (text: string) => text.split(/[^\p{L}\p{N}+#_]+/u).filter((word) => WORD.test(word));

const longDate = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
};
const roomLabel = (room: string) => (/^\d/.test(room) ? `Room ${room}` : room);
const line = (...parts: (string | undefined | null)[]) => parts.filter(Boolean).join(" · ");

function entriesOf(library: Library): Entry[] {
  const entries: Entry[] = [];
  const semesterName = new Map(library.semesters.map(({ data }) => [data.id, data.name]));
  const subjectName = new Map(library.subjects.map(({ data }) => [data.id, data.name]));

  const add = (hit: Entry["hit"], more: { about?: string; line?: string; body?: string; date?: string }) => {
    const body = more.body ?? "";
    const foldedBody = fold(body);
    entries.push({
      key: entries.length,
      hit,
      line: more.line ?? "",
      body,
      foldedBody,
      date: more.date ? fold(`${longDate(more.date)} ${more.date}`).text : "",
      fields: { title: fold(hit.title).text, label: fold(hit.label).text, about: fold(more.about ?? "").text, place: fold(hit.where).text, body: foldedBody.text },
    });
  };

  for (const { data } of library.semesters) {
    add({ kind: "semester", id: data.id, semesterId: data.id, subjectId: "", title: data.name, label: "", where: "" }, { about: data.description, line: data.description });
  }

  for (const { data } of library.subjects) {
    const semester = semesterName.get(data.semesterId) ?? "";
    const inside = { semesterId: data.semesterId, subjectId: data.id };
    const about = line(data.teacher, data.room && roomLabel(data.room), data.day);

    add({ ...inside, kind: "subject", id: data.id, title: data.name, label: "", where: semester }, { about: `${about} ${data.description ?? ""}`, line: about });

    for (const file of data.files) {
      const name = file.path.split("/").pop() ?? "";
      const type = /\.([a-z0-9]+)$/i.exec(name)?.[1].toUpperCase() ?? "File";
      add({ ...inside, kind: "file", id: file.id, title: file.title, label: type, where: line(semester, data.name) }, { about: name, line: file.date && longDate(file.date), date: file.date });
    }

    for (const video of data.videos) {
      add({ ...inside, kind: "video", id: video.id, title: video.title, label: "Video", where: line(semester, data.name) }, {});
    }
  }

  for (const { data, body } of library.resources) {
    add(
      { kind: "note", id: data.id, semesterId: data.semesterId, subjectId: data.subjectId, title: data.title, label: data.lectureLabel, where: line(semesterName.get(data.semesterId), subjectName.get(data.subjectId)) },
      { about: `${data.description ?? ""} ${data.status === "published" ? "" : data.status}`, line: data.description || longDate(data.lectureDate), body: plainText(body), date: data.lectureDate },
    );
  }

  return entries;
}

/* ---------- Where a match is ---------- */

/** What to look for in a text: the words as typed together, or else each at the start of a word. */
interface Wanted {
  phrase: string;
  words: string[];
}

/** The matches in a folded text, as [place, length]. */
function matches(text: string, { phrase, words }: Wanted): [number, number][] {
  const whole = places(text, phrase);
  if (whole.length > 0) return whole.map((from) => [from, phrase.length]);

  return words
    .flatMap((word) => places(text, word).filter((from) => from === 0 || !WORD.test(text[from - 1])).map((from): [number, number] => [from, word.length]))
    .sort((a, b) => a[0] - b[0] || b[1] - a[1])
    .filter(([from], at, all) => at === 0 || from >= all[at - 1][0] + all[at - 1][1]);
}

const marksIn = (text: string, wanted: Wanted): Marks => {
  const folded = fold(text);
  return matches(folded.text, wanted).map(([from, length]) => unfold(folded, from, length));
};

/** The part of a note with the most of what was asked for close together, about two lines long. */
function excerptOf(entry: Entry, wanted: Wanted): Pick<Hit, "excerpt" | "excerptMarks" | "find"> | null {
  const { body, foldedBody } = entry;
  const all = matches(foldedBody.text, wanted);
  if (all.length === 0) return null;

  const piece = ([from, length]: [number, number]) => foldedBody.text.slice(from, from + length);
  const near = (at: number) => new Set(all.filter(([from]) => from >= all[at][0] && from < all[at][0] + 130).map(piece)).size;

  let best = 0;
  for (let at = 1, most = near(0); at < Math.min(all.length, 400); at++) {
    const count = near(at);
    if (count > most) [best, most] = [at, count];
  }

  const [found, foundEnd] = unfold(foldedBody, ...all[best]);
  let start = Math.max(0, found - 55);
  if (start > 0) start = Math.min(found, body.indexOf(" ", start) + 1 || found);
  let end = Math.min(body.length, Math.max(start + 190, foundEnd));
  if (end < body.length) end = Math.max(foundEnd, body.lastIndexOf(" ", end));

  const before = start > 0 ? "… " : "";
  const excerpt = before + body.slice(start, end) + (end < body.length ? " …" : "");
  const excerptMarks = all
    .map((match) => unfold(foldedBody, ...match))
    .filter(([from, to]) => from >= start && to <= end)
    .map(([from, to]): [number, number] => [from - start + before.length, to - start + before.length]);

  return {
    excerpt,
    excerptMarks,
    find: { text: body.slice(found, foundEnd), nth: places(foldedBody.text, piece(all[best])).indexOf(all[best][0]) },
  };
}

/* ---------- Searching ---------- */

export function makeSearch(library: Library): (query: string) => Found {
  const entries = entriesOf(library);
  const index = new MiniSearch<{ key: number } & Entry["fields"]>({
    idField: "key",
    fields: ["title", "label", "about", "place", "body"],
    tokenize: words,
    processTerm: (term) => term, // folded already
    searchOptions: { combineWith: "AND", boost: { title: 6, label: 3, about: 3, place: 0.5 } },
  });
  index.addAll(entries.map(({ key, fields }) => ({ key, ...fields })));

  /** The names of the semesters and subjects: things' places. */
  const placeNames = new Set(entries.filter(({ hit }) => hit.kind === "semester" || hit.kind === "subject").map(({ fields }) => fields.title));

  return (query) => {
    const phrase = fold(query).text.replace(/\s+/g, " ").trim();
    if (!phrase) return { hits: [], counts: {}, guess: false };

    const scored = new Map<number, { score: number; words: string[] }>();
    const typed = words(phrase);

    const ask = (guessing: boolean) => {
      const results = index.search(phrase, {
        // A number is that number: "lecture 3" isn't lecture 30.
        prefix: (term) => !/^\d+$/.test(term),
        fuzzy: guessing ? (term) => (term.length > 3 ? 0.25 : false) : false,
      });

      for (const { id, score, match, terms } of results) {
        // Only its subject or semester has the words: that one is found itself.
        // When what was typed is the name of one, none of the words may be only there.
        const outside = Object.keys(match).filter((term) => match[term].some((field) => field !== "place"));
        if (outside.length === 0) continue;
        if (placeNames.has(phrase) && !typed.every((word) => outside.some((term) => term.startsWith(word)))) continue;
        scored.set(id, { score, words: guessing ? terms : typed });
      }
    };

    ask(false);

    // The text exactly as typed counts for more, and is found inside words and with its symbols.
    if (phrase.length > 1) {
      const exact = new Set<number>();

      for (const { key, fields, date } of entries) {
        const weight = fields.title === phrase ? 10 : fields.title.startsWith(phrase) ? 6 : fields.title.includes(phrase) ? 4 : fields.about.includes(phrase) || date.includes(phrase) ? 2.5 : fields.body.includes(phrase) ? 1.5 : 0;
        if (weight === 0 || (date.includes(phrase) && !/\D/.test(phrase))) continue;
        scored.set(key, { score: (scored.get(key)?.score ?? 1) * weight, words: typed });
        exact.add(key);
      }

      // Typed with symbols ("select *"), and there as typed: only that was meant.
      if (exact.size > 0 && phrase !== typed.join(" ")) {
        for (const key of [...scored.keys()]) if (!exact.has(key)) scored.delete(key);
      }
    }

    const guess = scored.size === 0;
    if (guess) ask(true);

    const counts: Found["counts"] = {};
    const hits: Hit[] = [];

    for (const [key, { words }] of [...scored].sort((a, b) => b[1].score - a[1].score || a[0] - b[0])) {
      const entry = entries[key];
      const count = (counts[entry.hit.kind] = (counts[entry.hit.kind] ?? 0) + 1);
      if (count > LIMITS[entry.hit.kind]) continue;

      const wanted = { phrase, words };
      const inText = excerptOf(entry, wanted) ?? { excerpt: entry.line, excerptMarks: marksIn(entry.line, wanted), find: null };
      hits.push({ ...entry.hit, titleMarks: marksIn(entry.hit.title, wanted), ...inText });
    }

    return { hits, counts, guess: guess && hits.length > 0 };
  };
}
