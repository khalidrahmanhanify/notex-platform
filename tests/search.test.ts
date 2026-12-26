/**
 * Studio's search (apps/studio/electron/services/search.ts): one box for
 * everything in the library, by title, by people and places, and by what is
 * written in the notes.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { makeSearch, plainText, type Hit } from "../apps/studio/electron/services/search.ts";
import { loadLibrary, type Library } from "../packages/content-engine/src/index.ts";

const note = (id: string, subjectId: string, title: string, lectureLabel: string, body: string, more = {}) => ({
  file: `content/resources/${subjectId}/${id}.md`,
  data: { id, subjectId, semesterId: subjectId.split("/")[0], title, description: "", lectureLabel, lectureDate: "2026-08-26", order: 1, status: "published", language: "en", ...more },
  body,
});
const subject = (id: string, name: string, more = {}) => ({
  file: `content/subjects/${id}.json`,
  data: { id, semesterId: id.split("/")[0], name, teacher: "", room: "", day: "", description: "", files: [], videos: [], ...more },
});

const library = {
  semesters: [{ file: "", data: { id: "semester-4", name: "Semester 4", description: "", status: "active" } }],
  subjects: [
    subject("semester-4/dba", "Database Administration", {
      teacher: "Ahmad Karimi",
      room: "408",
      day: "Monday",
      files: [{ id: "f1", title: "Course Policy", path: "documents/semester-4/dba/course-policy.pdf" }],
      videos: [{ id: "v1", title: "Installing Oracle on Windows", youtubeId: "abc" }],
    }),
    subject("semester-4/islam", "Religions and Sects"),
  ],
  resources: [
    note("n1", "semester-4/dba", "SQL Constraints", "Lecture 11", "# SQL Constraints\n\nA **primary key** is unique.\n\n```sql\nSELECT * FROM employees;\n```\n\nA *foreign key* points at another table. A primary key never repeats."),
    note("n2", "semester-4/dba", "Backup and Recovery", "Lecture 3", "Normalization is explained in [another note](https://example.com/primary). Use C++ if you must."),
    note("n3", "semester-4/islam", "معرفی ادیان", "Lecture 1", "کتاب‌های آسمانی و زندگی پیامبران", { language: "fa" }),
  ],
  problems: [],
} as unknown as Library;

const search = makeSearch(library);
const names = (query: string) => search(query).hits.map((hit) => `${hit.kind}:${hit.title}`);
const marked = (text: string, marks: [number, number][]) => marks.map(([from, to]) => text.slice(from, to));
const first = (query: string): Hit => search(query).hits[0];

test("finds each kind of thing: a subject, a note, a file, a video, a semester", () => {
  assert.deepEqual(names("administration"), ["subject:Database Administration"]);
  assert.equal(names("recovery")[0], "note:Backup and Recovery");
  assert.deepEqual(names("course policy"), ["file:Course Policy"]);
  assert.deepEqual(names("installing"), ["video:Installing Oracle on Windows"]);
  assert.equal(names("semester 4")[0], "semester:Semester 4");
});

test("finds a subject by its teacher, room or day", () => {
  for (const query of ["karimi", "408", "monday"]) assert.deepEqual(names(query), ["subject:Database Administration"], query);
});

test("finds what is written inside a note, and shows the words around it, marked", () => {
  const hit = first("foreign key");

  assert.equal(hit.title, "SQL Constraints");
  assert.equal(hit.label, "Lecture 11");
  assert.equal(hit.where, "Semester 4 · Database Administration");
  assert.match(hit.excerpt, /A foreign key points at another table/);
  assert.deepEqual(marked(hit.excerpt, hit.excerptMarks), ["foreign key"]);
  assert.deepEqual(hit.find, { text: "foreign key", nth: 0 });
});

test("a title counts for more than the text of a note", () => {
  assert.deepEqual(names("constraints"), ["note:SQL Constraints"]);
  assert.deepEqual(marked(first("constraints").title, first("constraints").titleMarks), ["Constraints"]);
});

test("half a word is enough, at its start or inside it", () => {
  assert.equal(first("constr").title, "SQL Constraints");
  assert.equal(first("malizat").title, "Backup and Recovery");
});

test("every word has to be there; the subject's name counts, so it can narrow a search", () => {
  assert.deepEqual(names("database lecture 3"), ["note:Backup and Recovery"]);
  assert.deepEqual(names("recovery zebra"), []);
});

test("the subject's name alone doesn't bring up all its notes", () => {
  assert.deepEqual(names("database"), ["subject:Database Administration"]);
});

test("symbols are looked for as they are written", () => {
  assert.deepEqual(names("select * from"), ["note:SQL Constraints"]);
  assert.deepEqual(names("c++"), ["note:Backup and Recovery"]);
});

test("with symbols, what has them exactly comes alone; without such a text, the words do", () => {
  assert.deepEqual(names("primary key."), ["note:SQL Constraints"]); // nowhere as typed: the words
  const both = { ...library, resources: [...library.resources, note("n4", "semester-4/dba", "Select Boxes", "Lecture 5", "A select box from HTML.")] } as unknown as Library;
  assert.deepEqual(makeSearch(both)("select * from").hits.map((hit) => hit.title), ["SQL Constraints"]);
});

test("the name of a semester or subject finds that, not what merely shares a word with it", () => {
  // Recovery is "Lecture 3" of Semester 4; it has nothing to do with Semester 3.
  const more = { ...library, semesters: [...library.semesters, { file: "", data: { id: "semester-3", name: "Semester 3", description: "", status: "completed" } }] } as unknown as Library;
  assert.deepEqual(makeSearch(more)("semester 3").hits.map((hit) => hit.title), ["Semester 3"]);
});

test("a date is found as it is written, and its numbers alone aren't", () => {
  assert.equal(names("26 august 2026").length, 3);
  assert.equal(names("2026-08-26").length, 3);
  assert.deepEqual(names("26"), []);
});

test("a spelling mistake still finds it, and says it is a guess", () => {
  const found = search("recovrey");
  assert.equal(found.hits[0].title, "Backup and Recovery");
  assert.equal(found.guess, true);
  assert.equal(search("recovery").guess, false);
});

test("Dari and Arabic are found however the letters were typed", () => {
  assert.equal(first("معرفي اديان").title, "معرفی ادیان"); // Arabic ي for Dari ی
  assert.equal(first("كتابهای").title, "معرفی ادیان"); // Arabic ك, and no half-space
  assert.deepEqual(marked(first("پیامبران").excerpt, first("پیامبران").excerptMarks), ["پیامبران"]);
});

test("the address behind a link isn't text; the link's words are", () => {
  assert.deepEqual(names("example.com"), []);
  assert.equal(first("another note").title, "Backup and Recovery");
});

test("nothing typed, nothing found", () => {
  for (const query of ["", "   "]) assert.deepEqual(search(query), { hits: [], counts: {}, guess: false });
});

test("Markdown becomes the text a reader sees", () => {
  assert.equal(
    plainText("## Title\n\n> [!TIP] Look\n> here\n\n- [ ] one **two** `three*`\n\n| a | b |\n| --- | --- |\n| c | d |\n\n![pic](x.png) <br> end"),
    "Title Look here one two three* a b c d pic end",
  );
});

test("the real library: known things are found, quickly", () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const real = loadLibrary(root);
  const began = performance.now();
  const find = makeSearch(real);
  const built = performance.now() - began;

  for (const subject of real.subjects) {
    assert.ok(find(subject.data.name).hits.some((hit) => hit.kind === "subject" && hit.id === subject.data.id), subject.data.name);
  }
  for (const resource of real.resources) {
    assert.ok(find(resource.data.title).hits.some((hit) => hit.id === resource.data.id), resource.data.title);
  }

  const asked = performance.now();
  for (const query of ["s", "sql", "primary key", "the", "javascript function"]) find(query);
  assert.ok(built < 3000, `getting ready took ${Math.round(built)} ms`);
  assert.ok((performance.now() - asked) / 5 < 250, "a search takes a moment at most");
});
