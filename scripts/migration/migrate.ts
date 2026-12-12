/**
 * Brings the old NoteX site's content into this project's format.
 *
 *   pnpm migrate "D:/Kardan University/NoteX - Copy"
 *
 * It only reads the old project and only adds to this one. It is safe to
 * run again: a resource that was already migrated keeps its ID, and a file
 * that is already here is not copied twice.
 *
 * What goes where is described in docs/MIGRATION.md.
 */

import { randomUUID } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatResource, parseResource } from "@notex/content-engine";
import { lectureSlug, toIsoDate } from "@notex/content-schema";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OLD = process.argv[2];

if (!OLD || !existsSync(path.join(OLD, "src", "data", "semesters.json"))) {
  console.error('Give the old project\'s folder: pnpm migrate "D:/path/to/NoteX"');
  process.exit(1);
}

const report: string[] = [];
const note = (line: string) => report.push(line);

const writeJson = (file: string, data: unknown) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
};

/** Copies a file unless the same one (by size) is already there. */
const copy = (from: string, to: string) => {
  if (existsSync(to) && statSync(to).size === statSync(from).size) return false;

  mkdirSync(path.dirname(to), { recursive: true });
  copyFileSync(from, to);
  return true;
};

const copyFolder = (from: string, to: string): number =>
  !existsSync(from)
    ? 0
    : readdirSync(from, { withFileTypes: true }).reduce((count, entry) => {
        const [a, b] = [path.join(from, entry.name), path.join(to, entry.name)];
        return count + (entry.isDirectory() ? copyFolder(a, b) : Number(copy(a, b)));
      }, 0);

const posix = (file: string) => file.replace(/\\/g, "/");
const titleCase = (text: string) => text.trim().replace(/^./, (letter) => letter.toUpperCase());

/* =========================================================
   Semesters and subjects
   ========================================================= */

interface OldSubject {
  subjectName: string;
  coverImage: string;
  iconName: string;
  teacher: string;
  location: string;
  day: string;
  path: string;
  materials: { title: string; file: string; date?: string }[];
  videos?: { title: string; youtubeId: string }[];
}

interface OldSemester {
  semesterName: string;
  slug: string;
  credits: number;
  subjects: OldSubject[];
}

const oldSemesters: OldSemester[] = JSON.parse(
  readFileSync(path.join(OLD, "src", "data", "semesters.json"), "utf8"),
);

/** Where the old site kept each subject's notes: "semester-2/biography-…". */
const notesFolderOf = (subject: OldSubject) =>
  subject.path.split("/").filter(Boolean).slice(-2).join("/");

/** Old notes folder → the new subject that owns those notes. */
const owners = new Map<string, string>();

/** Files and videos keep the ID they were given the first time. */
const keptIds = (file: string, list: "files" | "videos", key: string) => {
  if (!existsSync(file)) return new Map<string, string>();

  const existing = JSON.parse(readFileSync(file, "utf8"))[list] ?? [];
  return new Map<string, string>(existing.map((item: Record<string, string>) => [item[key], item.id]));
};

oldSemesters.forEach((semester, index) => {
  const number = Number(/\d+/.exec(semester.semesterName)?.[0] ?? index + 1);

  writeJson(path.join(ROOT, "content", "semesters", `${semester.slug}.json`), {
    id: semester.slug,
    number,
    name: semester.semesterName,
    slug: semester.slug,
    // The last semester listed is the one being studied.
    status: index === oldSemesters.length - 1 ? "active" : "completed",
    credits: semester.credits,
    // The old site worked the fee out from the credits and showed it.
    totalFee: semester.credits * 2800 + 1000,
    publishFee: true,
    order: number,
    visible: true,
  });

  semester.subjects.forEach((subject, at) => {
    const slug = subject.path.split("/").filter(Boolean).pop()!;
    const id = `${semester.slug}/${slug}`;
    const file = path.join(ROOT, "content", "subjects", semester.slug, `${slug}.json`);
    const folder = notesFolderOf(subject);

    // A subject listed under two semesters: its notes stay with the semester
    // they were written in.
    if (folder === id) owners.set(folder, id);
    else note(`"${subject.subjectName}" is listed under ${semester.slug} but its notes are filed under ${folder}. It was kept as a subject of ${semester.slug} with no notes of its own.`);

    const cover = path.basename(subject.coverImage);
    copy(
      path.join(OLD, "src", "assets", "images", "subjectsCovers", cover),
      path.join(ROOT, "assets", "images", "covers", cover),
    );

    const fileIds = keptIds(file, "files", "path");
    const videoIds = keptIds(file, "videos", "youtubeId");

    writeJson(file, {
      id,
      semesterId: semester.slug,
      name: subject.subjectName,
      slug,
      teacher: subject.teacher,
      room: subject.location,
      day: subject.day ? titleCase(subject.day) : "",
      icon: subject.iconName,
      cover: posix(path.relative(path.dirname(file), path.join(ROOT, "assets", "images", "covers", cover))),
      order: at + 1,
      visible: true,
      files: subject.materials.map((material) => {
        const assetPath = `documents/${material.file.replace(/^\/materials\//, "")}`;
        const date = material.date ? toIsoDate(material.date) : null;

        return {
          id: fileIds.get(assetPath) ?? randomUUID(),
          title: material.title,
          path: assetPath,
          ...(date ? { date } : {}),
        };
      }),
      videos: (subject.videos ?? []).map((video) => ({
        id: videoIds.get(video.youtubeId) ?? randomUUID(),
        title: video.title,
        youtubeId: video.youtubeId,
      })),
    });
  });
});

/* =========================================================
   Files: slides, PDFs, covers, icons
   ========================================================= */

const documents = copyFolder(path.join(OLD, "public", "materials"), path.join(ROOT, "assets", "documents"));
const icons = copyFolder(path.join(OLD, "src", "icons"), path.join(ROOT, "apps", "web", "src", "icons"));
const fonts = copyFolder(path.join(OLD, "public", "fonts"), path.join(ROOT, "apps", "web", "public", "fonts"));

/* =========================================================
   Notes
   ========================================================= */

const oldNotes = path.join(OLD, "src", "data", "notes");
let notes = 0;

for (const semester of readdirSync(oldNotes)) {
  for (const subject of readdirSync(path.join(oldNotes, semester))) {
    const from = path.join(oldNotes, semester, subject);
    if (!statSync(from).isDirectory()) continue;

    const subjectId = owners.get(`${semester}/${subject}`);

    if (!subjectId) {
      note(`The notes in ${semester}/${subject} belong to no listed subject. They were NOT migrated.`);
      continue;
    }

    const to = path.join(ROOT, "content", "resources", semester, subject);

    // Pictures the notes use sit beside them, as before.
    copyFolder(path.join(from, "images"), path.join(to, "images"));

    const files = readdirSync(from)
      .filter((name) => name.toLowerCase().endsWith(".md"))
      .map((name) => {
        const { data, body } = parseResource(readFileSync(path.join(from, name), "utf8"));
        return { name, data: data as Record<string, unknown>, body };
      })
      // The old site listed the highest `order` first: Lecture 1 had 16.
      .sort((a, b) => Number(b.data.order ?? 0) - Number(a.data.order ?? 0));

    files.forEach(({ name, data, body }, at) => {
      const target = path.join(to, name);
      const lecture = String(data.lecture ?? name.replace(/\.md$/i, "").replace(/-/g, " "));
      const date = toIsoDate(data.date);

      if (!date) note(`${semester}/${subject}/${name} has no usable date ("${data.date}"). It was given 1970-01-01: fix it.`);

      const arabic = body.match(/[\u0600-\u06FF]/g)?.length ?? 0;
      const latin = body.match(/[A-Za-z]/g)?.length ?? 0;
      const lectureNumber = Number(/\d+/.exec(lecture)?.[0]);

      // Run again, a note keeps the ID it was given the first time.
      const existingId = existsSync(target)
        ? (parseResource(readFileSync(target, "utf8")).data as { id?: string }).id
        : undefined;

      writeFileSync(
        (mkdirSync(to, { recursive: true }), target),
        formatResource(
          {
            id: existingId ?? randomUUID(),
            title: String(data.title ?? lecture),
            // The same last part of the address as on the old site.
            slug: lectureSlug(lecture),
            semesterId: subjectId.split("/")[0],
            subjectId,
            type: "lecture-notes",
            description: String(data.description ?? ""),
            lectureLabel: lecture,
            ...(Number.isFinite(lectureNumber) ? { lectureNumber } : {}),
            lectureDate: date ?? "1970-01-01",
            order: at + 1,
            language: arabic > latin ? "fa" : "en",
            tags: [],
            status: "published",
          },
          body,
        ),
        "utf8",
      );

      notes++;
    });
  }
}

/* =========================================================
   Site settings, and what happened
   ========================================================= */

const settings = path.join(ROOT, "content", "settings", "site.json");

if (!existsSync(settings)) {
  writeJson(settings, {
    name: "NoteX",
    tagline: "Learn. Organize. Share.",
    description:
      "Lecture notes, slides and videos from my university courses, organised by semester and subject.",
    author: "Khalid Rahman Hanify",
    github: "https://github.com/khalidrahmanhanify/notex-platform",
    url: "https://the-notex.netlify.app",
    currency: "AFN",
  });
}

console.log(`Migrated ${oldSemesters.length} semesters, ${oldSemesters.reduce((sum, semester) => sum + semester.subjects.length, 0)} subjects, ${notes} notes.`);
console.log(`Copied ${documents} documents, ${icons} icons, ${fonts} fonts (files already here were skipped).`);

if (report.length > 0) {
  console.log("\nThings to know:");
  for (const line of report) console.log("  - " + line);
}
