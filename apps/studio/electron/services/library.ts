/**
 * Everything NoteX Studio does to a library on disk.
 *
 * Plain Node, no Electron: the desktop app calls these through its main
 * process, and the dev server calls the very same functions, so what is
 * tested in a browser is what runs in the window.
 *
 * Every function takes the library's folder (`root`) from the app itself,
 * never from the screen, and every path it touches is built here from parts
 * that are checked first.
 */

import { createHash, randomUUID } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import {
  formatResource,
  loadLibrary,
  missingFiles,
  parseResource,
  schemas,
  storageUsed,
} from "@notex/content-engine";
import { isSlug, lectureSlug, slugify } from "@notex/content-schema";
import { makeSearch } from "./search.ts";

/** An error whose message is meant for the person using the app. */
export class Problem extends Error {}

/*
 * Stops with `message` unless `condition` holds. It is a function declaration
 * on purpose: TypeScript only narrows types after an assertion function whose
 * type it can see without inferring it (an arrow function in a `const` doesn't
 * count), so `check(note, …)` tells the code below that the note exists.
 */
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Problem(message);
}

const COVER_TYPES = [".jpg", ".jpeg", ".png", ".webp", ".avif"];
const NOTE_IMAGE_TYPES = [...COVER_TYPES, ".gif", ".svg"];
const MAX_ICON_BYTES = 100 * 1024;
const MAX_COVER_BYTES = 15 * 1024 * 1024;

const folders = (root: string) => ({
  semesters: path.join(root, "content", "semesters"),
  subjects: path.join(root, "content", "subjects"),
  resources: path.join(root, "content", "resources"),
  documents: path.join(root, "assets", "documents"),
  covers: path.join(root, "assets", "images", "covers"),
  icons: path.join(root, "apps", "web", "src", "icons"),
  trash: path.join(root, ".notex", "trash"),
});

/** Whether a folder is a NoteX library, and if not, why not. */
export function inspectWorkspace(root: string) {
  if (!root || !existsSync(root)) return { valid: false, reason: "That folder doesn't exist." };

  if (!existsSync(path.join(root, "content", "semesters"))) {
    return {
      valid: false,
      reason: "This isn't a NoteX library: it has no content/semesters folder.",
    };
  }

  return { valid: true, reason: "" };
}

/* ---------- Writing, safely ---------- */

/** Writes a file whole or not at all: to a temporary name, then renamed. */
function writeAtomic(file: string, content: string | Buffer) {
  mkdirSync(path.dirname(file), { recursive: true });

  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, content);
  renameSync(temporary, file);
}

const writeJson = (file: string, data: unknown) =>
  writeAtomic(file, JSON.stringify(data, null, 2) + "\n");

const readJson = (file: string) => JSON.parse(readFileSync(file, "utf8"));

/** Moves something to the library's private trash and says where it went. */
function trash(root: string, target: string) {
  if (!existsSync(target)) return null;

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const destination = path.join(folders(root).trash, stamp, path.relative(root, target));

  mkdirSync(path.dirname(destination), { recursive: true });

  try {
    renameSync(target, destination);
  } catch (error) {
    // Windows won't rename a folder another program is watching (the site's
    // dev server does), and nothing renames across drives: copy, then remove.
    if (!["EPERM", "EBUSY", "EACCES", "EXDEV"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;

    cpSync(target, destination, { recursive: true });
    rmSync(target, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
  }

  // A folder left with nothing in it goes too. One that still holds
  // something refuses, and stays.
  try {
    rmdirSync(path.dirname(target));
  } catch {
    // Not empty: leave it.
  }

  return path.relative(root, destination).replace(/\\/g, "/");
}

/** A file name with no folders and nothing odd in it. */
function safeName(name: string, allowed: string[]) {
  const base = path.basename(String(name).replace(/\\/g, "/")).trim();
  const extension = path.extname(base).toLowerCase();
  const stem = slugify(base.slice(0, base.length - extension.length));

  check(stem, "That file needs a name.");
  check(allowed.includes(extension), `That kind of file isn't accepted here (${allowed.join(", ")}).`);

  return stem + extension;
}

const describe = (error: { issues: { path: PropertyKey[]; message: string }[] }) =>
  error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");

/* =========================================================
   Reading: everything the screens show
   ========================================================= */

export function overview(root: string) {
  const library = loadLibrary(root);
  const dirs = folders(root);

  const notesIn = (subjectId: string) =>
    library.resources.filter((resource) => resource.data.subjectId === subjectId).length;

  const customIcons = existsSync(dirs.icons)
    ? readdirSync(dirs.icons)
        .filter((name) => name.endsWith(".svg"))
        .map((name) => ({
          name: name.slice(0, -4),
          svg: readFileSync(path.join(dirs.icons, name), "utf8"),
        }))
        // One that isn't safe to draw is left out rather than shown.
        .filter((icon) => unsafeSvg(icon.svg) === null)
    : [];

  const covers = existsSync(dirs.covers)
    ? readdirSync(dirs.covers).filter((name) => COVER_TYPES.includes(path.extname(name).toLowerCase()))
    : [];

  return {
    root,
    name: path.basename(root),
    semesters: library.semesters.map((semester) => semester.data),
    subjects: library.subjects.map((subject) => ({
      ...subject.data,
      coverName: path.basename(subject.data.cover),
      notes: notesIn(subject.data.id),
    })),
    resources: library.resources.map((resource) => ({
      id: resource.data.id,
      subjectId: resource.data.subjectId,
      title: resource.data.title,
      lectureLabel: resource.data.lectureLabel,
      lectureDate: resource.data.lectureDate,
      order: resource.data.order,
      status: resource.data.status,
      language: resource.data.language,
    })),
    notes: library.resources.length,
    drafts: library.resources.filter((resource) => resource.data.status === "draft").length,
    problems: library.problems,
    missing: missingFiles(root, library),
    storage: storageUsed(root),
    covers,
    customIcons,
  };
}

export type Overview = ReturnType<typeof overview>;

/** The file a cover image is in, for showing it. Null if there's no such cover. */
export function coverFile(root: string, name: string) {
  const file = path.join(folders(root).covers, path.basename(name));
  return existsSync(file) ? file : null;
}

/* =========================================================
   Semesters
   ========================================================= */

interface SemesterInput {
  id?: string;
  name: string;
  number: number;
  status: string;
  credits: number;
  totalFee?: number | null;
  publishFee?: boolean;
  description?: string;
}

export function saveSemester(root: string, input: SemesterInput) {
  const dirs = folders(root);
  const creating = !input.id;
  const slug = creating ? slugify(input.name ?? "") : input.id!;

  check(isSlug(slug), "The name needs at least one letter or number.");

  const file = path.join(dirs.semesters, `${slug}.json`);

  if (creating) check(!existsSync(file), "A semester with that name already exists.");
  else check(existsSync(file), "That semester no longer exists.");

  const existing = creating ? null : readJson(file);
  const others = loadLibrary(root).semesters;

  const result = schemas.semester.safeParse({
    // Anything Studio doesn't edit yet is kept as it was.
    ...existing,
    id: slug,
    slug,
    name: String(input.name ?? "").trim(),
    number: Number(input.number),
    status: input.status,
    credits: Number(input.credits),
    totalFee: input.totalFee == null || input.totalFee === ("" as never) ? undefined : Number(input.totalFee),
    publishFee: Boolean(input.publishFee),
    description: input.description?.trim() || undefined,
    order: existing?.order ?? Math.max(0, ...others.map((semester) => semester.data.order)) + 1,
    visible: existing?.visible ?? true,
  });

  check(result.success, result.success ? "" : describe(result.error));
  writeJson(file, result.data);

  return { id: slug };
}

export function deleteSemester(root: string, id: string) {
  check(isSlug(id), "That semester isn't valid.");

  const library = loadLibrary(root);

  check(
    !library.subjects.some((subject) => subject.data.semesterId === id),
    "Delete or move this semester's subjects first.",
  );

  return { trashed: trash(root, path.join(folders(root).semesters, `${id}.json`)) };
}

/* =========================================================
   Subjects
   ========================================================= */

interface SubjectInput {
  id?: string;
  semesterId: string;
  name: string;
  teacher?: string;
  room?: string;
  day?: string;
  icon: string;
  accentColor?: string | null;
  coverName: string;
  description?: string;
}

export function saveSubject(root: string, input: SubjectInput) {
  const dirs = folders(root);
  const creating = !input.id;

  check(isSlug(input.semesterId ?? ""), "Choose a semester.");
  check(existsSync(path.join(dirs.semesters, `${input.semesterId}.json`)), "That semester no longer exists.");

  const slug = creating ? slugify(input.name ?? "") : input.id!.split("/")[1];

  check(isSlug(slug ?? ""), "The name needs at least one letter or number.");

  const id = `${input.semesterId}/${slug}`;
  const file = path.join(dirs.subjects, input.semesterId, `${slug}.json`);

  if (creating) check(!existsSync(file), "This semester already has a subject with that name.");
  else check(input.id === id && existsSync(file), "That subject no longer exists.");

  check(input.coverName && coverFile(root, input.coverName), "Choose a cover image.");
  check(iconExists(root, input.icon), "Choose an icon.");

  const existing = creating ? null : readJson(file);
  const siblings = loadLibrary(root).subjects.filter(
    (subject) => subject.data.semesterId === input.semesterId,
  );

  const result = schemas.subject.safeParse({
    ...existing,
    id,
    semesterId: input.semesterId,
    slug,
    name: String(input.name ?? "").trim(),
    teacher: input.teacher?.trim() ?? "",
    room: input.room?.trim() ?? "",
    day: input.day?.trim() ?? "",
    description: input.description?.trim() || undefined,
    icon: input.icon,
    accentColor: input.accentColor || undefined,
    cover: path
      .relative(path.dirname(file), path.join(dirs.covers, path.basename(input.coverName)))
      .replace(/\\/g, "/"),
    order: existing?.order ?? Math.max(0, ...siblings.map((subject) => subject.data.order)) + 1,
    visible: existing?.visible ?? true,
    files: existing?.files ?? [],
    videos: existing?.videos ?? [],
  });

  check(result.success, result.success ? "" : describe(result.error));
  writeJson(file, result.data);

  return { id };
}

/** What deleting a subject would take with it: shown before it's confirmed. */
export function subjectContents(root: string, id: string) {
  const library = loadLibrary(root);
  const subject = library.subjects.find((item) => item.data.id === id);

  check(subject, "That subject no longer exists.");

  return {
    notes: library.resources.filter((resource) => resource.data.subjectId === id).length,
    files: subject.data.files.length,
    videos: subject.data.videos.length,
  };
}

export function deleteSubject(root: string, id: string) {
  const [semester, slug] = String(id).split("/");

  check(isSlug(semester ?? "") && isSlug(slug ?? ""), "That subject isn't valid.");

  const dirs = folders(root);
  const file = path.join(dirs.subjects, semester, `${slug}.json`);

  check(existsSync(file), "That subject no longer exists.");

  // The subject, its notes and its documents all go to the trash together.
  const trashed = [
    trash(root, file),
    trash(root, path.join(dirs.resources, semester, slug)),
    trash(root, path.join(dirs.documents, semester, slug)),
  ].filter(Boolean);

  return { trashed };
}

/** Moves a semester or a subject one place earlier or later among its kind. */
export function move(root: string, kind: "semester" | "subject", id: string, direction: "up" | "down") {
  const library = loadLibrary(root);
  const dirs = folders(root);

  const list =
    kind === "semester"
      ? library.semesters.map((item) => ({ id: item.data.id, file: path.join(root, item.file) }))
      : library.subjects
          .filter((item) => item.data.semesterId === id.split("/")[0])
          .map((item) => ({ id: item.data.id, file: path.join(root, item.file) }));

  const at = list.findIndex((item) => item.id === id);
  const to = at + (direction === "up" ? -1 : 1);

  check(at >= 0, `That ${kind} no longer exists.`);
  if (to < 0 || to >= list.length) return {};

  [list[at], list[to]] = [list[to], list[at]];

  // Everything is renumbered, so the order is whole numbers again.
  list.forEach((item, index) => {
    const data = readJson(item.file);

    if (data.order !== index + 1) writeJson(item.file, { ...data, order: index + 1 });
  });

  void dirs;
  return {};
}

/* =========================================================
   Icons and covers
   ========================================================= */

/** Why an SVG can't be used as an icon, or null if it can. */
export function unsafeSvg(svg: string): string | null {
  if (!/<svg[\s>]/i.test(svg)) return "That file isn't an SVG image.";
  if (/<script|<foreignObject|<iframe|<object|<embed/i.test(svg)) return "That SVG contains code, which icons can't have.";
  if (/\son\w+\s*=/i.test(svg)) return "That SVG contains code, which icons can't have.";
  if (/javascript:/i.test(svg)) return "That SVG contains code, which icons can't have.";
  if (/(?:href|src)\s*=\s*["']\s*(?:https?:)?\/\//i.test(svg)) return "That SVG loads something from the internet, which icons can't do.";

  return null;
}

/** Whether an icon name can be drawn: a Lucide name, or one of the library's own. */
function iconExists(root: string, icon: string) {
  if (/^lucide:[a-z0-9-]+$/.test(icon ?? "")) return true;
  return isSlug(icon ?? "") && existsSync(path.join(folders(root).icons, `${icon}.svg`));
}

/** Adds an SVG to the library's own icons. `svg` is the file's text. */
export function importIcon(root: string, fileName: string, svg: string) {
  check(typeof svg === "string" && svg.length > 0, "That file is empty.");
  check(Buffer.byteLength(svg) <= MAX_ICON_BYTES, "That icon is too large (the limit is 100 KB).");

  const reason = unsafeSvg(svg);
  check(reason === null, reason ?? "");

  const dirs = folders(root);
  const base = safeName(fileName, [".svg"]).slice(0, -4);
  let name = base;

  for (let count = 2; existsSync(path.join(dirs.icons, `${name}.svg`)); count++) {
    name = `${base}-${count}`;
  }

  writeAtomic(path.join(dirs.icons, `${name}.svg`), svg);
  return { name };
}

/** Adds an image to the library's covers. `base64` is the file's bytes. */
export function importCover(root: string, fileName: string, base64: string) {
  const bytes = Buffer.from(String(base64), "base64");

  check(bytes.length > 0, "That file is empty.");
  check(bytes.length <= MAX_COVER_BYTES, "That image is too large (the limit is 15 MB).");

  const dirs = folders(root);
  const wanted = safeName(fileName, COVER_TYPES);
  const hash = (content: Buffer) => createHash("sha256").update(content).digest("hex");

  // The very same picture, already here, is used rather than added twice.
  for (const existing of existsSync(dirs.covers) ? readdirSync(dirs.covers) : []) {
    const file = path.join(dirs.covers, existing);

    if (statSync(file).size === bytes.length && hash(readFileSync(file)) === hash(bytes)) {
      return { name: existing, duplicate: true };
    }
  }

  const { name: stem, ext } = path.parse(wanted);
  let name = wanted;

  for (let count = 2; existsSync(path.join(dirs.covers, name)); count++) name = `${stem}-${count}${ext}`;

  writeAtomic(path.join(dirs.covers, name), bytes);
  return { name, duplicate: false };
}

/* =========================================================
   Notes
   ========================================================= */

/** Finds a note by its ID: the file it is in, and what's in it. */
function locateNote(root: string, id: string) {
  const note = loadLibrary(root).resources.find((resource) => resource.data.id === id);

  check(note, "That note no longer exists.");
  return { ...note, path: path.join(root, note.file) };
}

/** One note, whole: its fields, its Markdown, and when its file last changed. */
export function readNote(root: string, id: string) {
  const note = locateNote(root, id);

  return {
    data: note.data,
    body: note.body.replace(/\r\n/g, "\n"),
    file: note.file,
    modified: statSync(note.path).mtimeMs,
  };
}

interface NoteInput {
  /** Left out for a new note. */
  id?: string;
  subjectId: string;
  title: string;
  description?: string;
  lectureLabel: string;
  lectureDate: string;
  order?: number | null;
  language?: string;
  status?: string;
  body: string;
  /** When the file was last read. If it has changed since, saving is refused. */
  modified?: number;
  /** Save even though the file changed outside Studio. */
  overwrite?: boolean;
}

export function saveNote(root: string, input: NoteInput) {
  const [semesterId, subjectSlug] = String(input.subjectId ?? "").split("/");

  check(isSlug(semesterId ?? "") && isSlug(subjectSlug ?? ""), "Choose a subject.");
  check(typeof input.body === "string", "The note has no content.");

  const library = loadLibrary(root);

  check(
    library.subjects.some((subject) => subject.data.id === input.subjectId),
    "That subject no longer exists.",
  );

  const siblings = library.resources.filter((resource) => resource.data.subjectId === input.subjectId);
  const existing = input.id ? locateNote(root, input.id) : null;
  const label = String(input.lectureLabel ?? "").trim();

  check(label, "Give the lecture a label, like “Lecture 5”.");

  let file: string;
  let slug: string;

  if (existing) {
    // Never write over changes made somewhere else without saying so.
    const changed = input.modified != null && statSync(existing.path).mtimeMs > input.modified + 1;

    check(
      !changed || input.overwrite,
      "CONFLICT: this note's file was changed outside Studio since you opened it.",
    );

    file = existing.path;
    // Its address stays what it was, whatever the lecture is called now.
    slug = existing.data.slug;
  } else {
    slug = lectureSlug(label).replace(/[^a-z0-9.-]+/g, "-").replace(/^-+|-+$/g, "");

    check(slug, "The lecture's label needs a letter or a number.");
    check(
      !siblings.some((resource) => resource.data.slug === slug),
      `This subject already has a note for “${label}”.`,
    );

    const folder = path.join(folders(root).resources, semesterId, subjectSlug);
    const stem = label.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");

    file = path.join(folder, `${stem}.md`);
    check(!existsSync(file), `A file named ${stem}.md is already in this subject's folder.`);
  }

  const result = schemas.resource.safeParse({
    // Fields Studio doesn't edit yet (tags, week, …) are kept as they were.
    ...existing?.data,
    id: existing?.data.id ?? randomUUID(),
    title: String(input.title ?? "").trim(),
    slug,
    semesterId,
    subjectId: input.subjectId,
    description: String(input.description ?? "").replace(/\s*\n\s*/g, " ").trim(),
    lectureLabel: label,
    lectureNumber: Number(/\d+/.exec(label)?.[0]) || existing?.data.lectureNumber,
    lectureDate: input.lectureDate,
    order:
      input.order != null && Number.isFinite(Number(input.order))
        ? Number(input.order)
        : (existing?.data.order ?? Math.max(0, ...siblings.map((resource) => resource.data.order)) + 1),
    language: input.language ?? existing?.data.language ?? "en",
    status: input.status ?? existing?.data.status ?? "published",
    type: existing?.data.type ?? "lecture-notes",
    tags: existing?.data.tags ?? [],
  });

  check(result.success, result.success ? "" : describe(result.error));

  // Fields that are only their default are left out, to keep files short.
  const { featured, ...fields } = result.data;

  writeAtomic(file, formatResource(featured ? result.data : fields, input.body));

  return { id: result.data.id, modified: statSync(file).mtimeMs };
}

export function deleteNote(root: string, id: string) {
  return { trashed: trash(root, locateNote(root, id).path) };
}

/** The folder a subject's note pictures are in, checked. */
function noteImages(root: string, subjectId: string) {
  const [semesterId, subjectSlug] = String(subjectId ?? "").split("/");

  check(isSlug(semesterId ?? "") && isSlug(subjectSlug ?? ""), "That subject isn't valid.");
  return path.join(folders(root).resources, semesterId, subjectSlug, "images");
}

/** The file one of a subject's note pictures is in, for showing it. */
export function noteImageFile(root: string, subjectId: string, relative: string) {
  const base = noteImages(root, subjectId);
  const file = path.resolve(base, relative);

  // Pictures may be in folders under images/, but never outside it.
  if (file !== base && !file.startsWith(base + path.sep)) return null;
  return existsSync(file) && statSync(file).isFile() ? file : null;
}

/** Adds a picture for a subject's notes. Returns how to write it in Markdown. */
export function importNoteImage(root: string, subjectId: string, fileName: string, base64: string) {
  const bytes = Buffer.from(String(base64), "base64");

  check(bytes.length > 0, "That file is empty.");
  check(bytes.length <= MAX_COVER_BYTES, "That image is too large (the limit is 15 MB).");

  const folder = noteImages(root, subjectId);
  const wanted = safeName(fileName, NOTE_IMAGE_TYPES);

  if (wanted.endsWith(".svg")) {
    const reason = unsafeSvg(bytes.toString("utf8"));
    check(reason === null, reason ?? "");
  }

  const { name: stem, ext } = path.parse(wanted);
  let name = wanted;

  for (let count = 2; existsSync(path.join(folder, name)); count++) name = `${stem}-${count}${ext}`;

  writeAtomic(path.join(folder, name), bytes);
  return { markdownPath: `./images/${name}` };
}

/* =========================================================
   A subject's slides, files and videos
   ========================================================= */

const MAX_DOCUMENT_BYTES = 80 * 1024 * 1024;
/** GitHub warns about files over 50 MB and refuses them over 100 MB. */
const LARGE_DOCUMENT_BYTES = 50 * 1024 * 1024;

/** A subject's own file, checked, with what is in it. */
function locateSubject(root: string, subjectId: string) {
  const [semesterId, slug] = String(subjectId ?? "").split("/");

  check(isSlug(semesterId ?? "") && isSlug(slug ?? ""), "That subject isn't valid.");

  const file = path.join(folders(root).subjects, semesterId, `${slug}.json`);

  check(existsSync(file), "That subject no longer exists.");
  return { file, data: readJson(file), semesterId, slug };
}

/** "lecture-12.pdf" → "Lecture 12". */
const titleFromFile = (name: string) =>
  name
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, (letter) => letter.toUpperCase());

/** Finds the video's ID in whatever was pasted: an ID, or any YouTube link. */
function youtubeId(value: unknown) {
  const input = String(value ?? "").trim();
  const found =
    /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/.exec(input)?.[1] ??
    (/^[\w-]{11}$/.test(input) ? input : null);

  check(found, "That doesn't look like a YouTube link or video ID.");
  return found;
}

/**
 * Adds a slide deck, PDF or other file to a subject: copies it into the
 * library and lists it. `base64` is the file's bytes.
 */
export function importDocument(root: string, subjectId: string, fileName: string, base64: string) {
  const subject = locateSubject(root, subjectId);
  const bytes = Buffer.from(String(base64), "base64");

  check(bytes.length > 0, "That file is empty.");
  check(bytes.length <= MAX_DOCUMENT_BYTES, "That file is too large for the library (the limit is 80 MB). Put large videos on YouTube instead.");

  const original = path.basename(String(fileName).replace(/\\/g, "/")).trim();
  const extension = path.extname(original).toLowerCase();
  const stem = slugify(original.slice(0, original.length - extension.length));

  check(stem && /^\.[a-z0-9]{1,8}$/.test(extension), "That file needs a name and an extension, like slides.pdf.");
  check(![".exe", ".bat", ".cmd", ".msi", ".sh", ".js", ".html", ".htm"].includes(extension), "That kind of file can't be added to the library.");

  const folder = path.join(folders(root).documents, subject.semesterId, subject.slug);
  let name = stem + extension;

  for (let count = 2; existsSync(path.join(folder, name)); count++) name = `${stem}-${count}${extension}`;

  writeAtomic(path.join(folder, name), bytes);

  const entry = {
    id: randomUUID(),
    title: titleFromFile(original),
    path: `documents/${subject.semesterId}/${subject.slug}/${name}`,
    date: new Date().toISOString().slice(0, 10),
  };

  writeJson(subject.file, { ...subject.data, files: [...(subject.data.files ?? []), entry] });

  return { file: entry, large: bytes.length > LARGE_DOCUMENT_BYTES };
}

interface ListsInput {
  files?: { id?: string; title: string; path: string; date?: string | null }[];
  videos?: { id?: string; title: string; youtubeId: string }[];
}

/**
 * Replaces a subject's list of files, of videos, or both: how titles and
 * dates are edited, and how things are reordered and removed. A document
 * that nothing lists any more is moved to the trash.
 */
export function saveSubjectLists(root: string, subjectId: string, input: ListsInput) {
  const subject = locateSubject(root, subjectId);
  const before: { path: string }[] = subject.data.files ?? [];

  const next = {
    ...subject.data,
    ...(input.files
      ? {
          files: input.files.map((file) => ({
            id: file.id || randomUUID(),
            title: String(file.title ?? "").trim(),
            path: file.path,
            ...(file.date ? { date: file.date } : {}),
          })),
        }
      : {}),
    ...(input.videos
      ? {
          videos: input.videos.map((video) => ({
            id: video.id || randomUUID(),
            title: String(video.title ?? "").trim(),
            youtubeId: youtubeId(video.youtubeId),
          })),
        }
      : {}),
  };

  const result = schemas.subject.safeParse(next);

  check(result.success, result.success ? "" : describe(result.error));
  writeJson(subject.file, next);

  // Documents this subject no longer lists, and no other subject does either.
  const listed = new Set(
    loadLibrary(root).subjects.flatMap((item) => item.data.files.map((file) => file.path)),
  );

  const trashed = before
    .filter((file) => !listed.has(file.path))
    .map((file) => {
      const target = path.resolve(root, "assets", file.path);
      const inside = target.startsWith(folders(root).documents + path.sep);

      return inside ? trash(root, target) : null;
    })
    .filter(Boolean);

  return { trashed };
}

/** The file a listed document is in, for opening it. Null if it isn't there. */
export function documentFile(root: string, relative: string) {
  const base = folders(root).documents;
  const file = path.resolve(root, "assets", relative);

  if (!file.startsWith(base + path.sep)) return null;
  return existsSync(file) && statSync(file).isFile() ? file : null;
}

/* =========================================================
   Searching (see search.ts)
   ========================================================= */

let ready: { root: string; at: number; find: ReturnType<typeof makeSearch> } | null = null;

/** Looks through the whole library. It is read again after a change, and once a minute in case a file was changed outside Studio. */
export function search(root: string, query: string) {
  check(typeof query === "string", "Type something to search for.");

  if (!ready || ready.root !== root || Date.now() - ready.at > 60_000) {
    ready = { root, at: Date.now(), find: makeSearch(loadLibrary(root)) };
  }

  return ready.find(query.slice(0, 200));
}

/* =========================================================
   One door in: what the screens are allowed to ask for
   ========================================================= */

const METHODS = {
  overview,
  search,
  saveSemester,
  deleteSemester,
  saveSubject,
  subjectContents,
  deleteSubject,
  move,
  importIcon,
  importCover,
  readNote,
  saveNote,
  deleteNote,
  importNoteImage,
  importDocument,
  saveSubjectLists,
} as const;

export type Method = keyof typeof METHODS;

/** The requests that change the library: after each, there is something to publish. */
export const CHANGING_METHODS = new Set<string>([
  "saveSemester",
  "deleteSemester",
  "saveSubject",
  "deleteSubject",
  "move",
  "importIcon",
  "importCover",
  "saveNote",
  "deleteNote",
  "importNoteImage",
  "importDocument",
  "saveSubjectLists",
] satisfies Method[]);

/**
 * Runs one request from the screens. Only the methods listed above exist,
 * and the library's folder always comes from the app, not from the request.
 */
export function handle(root: string, method: string, args: unknown[]) {
  check(Object.hasOwn(METHODS, method), "That isn't something Studio can do.");
  check(Array.isArray(args), "That request is malformed.");

  if (CHANGING_METHODS.has(method)) ready = null;

  return (METHODS[method as Method] as (root: string, ...rest: never[]) => unknown)(
    root,
    ...(args as never[]),
  );
}

/** For tests and tidying up: removes a file the tests made. */
export const removeForTests = (file: string) => rmSync(file, { force: true });
