/**
 * The library as the pages use it: what is published, in order, with the one
 * place every address is put together.
 */

import { getCollection } from "astro:content";
import type { ImageMetadata } from "astro";
import type { Resource, Semester, Subject } from "@notex/content-schema";
import { RTL_LANGUAGES } from "@notex/content-schema";
import site from "../../../../content/settings/site.json";

export { site };

export interface SubjectData extends Omit<Subject, "cover"> {
  cover: ImageMetadata;
}

export interface Note {
  /** The entry itself, for rendering its Markdown. */
  entry: Awaited<ReturnType<typeof getCollection>>[number];
  data: Resource;
  body: string;
}

const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order;

export async function getLibrary() {
  const semesters = (await getCollection("semesters"))
    .map((entry) => entry.data as unknown as Semester)
    .filter((semester) => semester.visible)
    .sort(byOrder);

  const subjects = (await getCollection("subjects"))
    .map((entry) => entry.data as unknown as SubjectData)
    .filter((subject) => subject.visible)
    .sort(byOrder);

  // Drafts and archived resources never reach a page.
  const notes: Note[] = (await getCollection("resources"))
    .map((entry) => ({
      entry,
      data: entry.data as unknown as Resource,
      body: entry.body ?? "",
    }))
    .filter((note) => note.data.status === "published")
    .sort((a, b) => byOrder(a.data, b.data));

  const subjectsOf = (semester: Semester) =>
    subjects.filter((subject) => subject.semesterId === semester.id);

  const notesOf = (subject: SubjectData) =>
    notes.filter((note) => note.data.subjectId === subject.id);

  return {
    semesters,
    subjects,
    notes,
    subjectsOf,
    notesOf,
    semester: (id: string) => semesters.find((semester) => semester.id === id),
    subject: (id: string) => subjects.find((subject) => subject.id === id),
    /** The semester being studied now: the active one, or else the latest. */
    current: semesters.find((semester) => semester.status === "active") ?? semesters.at(-1),
    latest: [...notes].sort((a, b) => b.data.lectureDate.localeCompare(a.data.lectureDate)),
  };
}

/* ---------- Addresses: the same ones the site has always had ---------- */

export const semesterHref = (semester: Semester) => `/semesters/${semester.slug}`;
export const subjectHref = (subject: { id: string }) => `/semesters/${subject.id}/`;
export const noteHref = (note: Resource) => `/semesters/${note.subjectId}/${note.slug}`;
export const fileHref = (file: { path: string }) => `/materials/${file.path.replace(/^documents\//, "")}`;
/** A note's PDF, made after the build by scripts/build/pdfs.ts. */
export const pdfHref = (note: Resource) => `/pdf/${note.subjectId}/${note.slug}.pdf`;

/** What a downloaded PDF is called: "Web Technologies - Lecture 3 - Closures.pdf". */
export const pdfFileName = (subject: { name: string }, note: Resource) =>
  `${[subject.name, note.lectureLabel, note.title].filter(Boolean).join(" - ")}`
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 150) + ".pdf";

/*
 * Names for the pieces that travel between pages: the title pressed in a
 * list grows into the heading of the page it opens (see global.css).
 */
export const semesterMorph = (semester: Semester) => `semester-${semester.slug}`;
export const subjectMorph = (subject: { id: string }) => `subject-${subject.id.replace("/", "-")}`;
export const noteMorph = (note: Resource) => `note-${note.id}`;

/* ---------- Small things ---------- */

export const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

/** "2026-12-05" → "5 December 2026", with no timezone to get in the way. */
export const formatDate = (date?: string, month: "long" | "short" = "long") =>
  date
    ? new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
        day: "numeric",
        month,
        year: "numeric",
        timeZone: "UTC",
      })
    : undefined;

export const roomLabel = (room: string) =>
  /^\d/.test(room.trim()) ? `Room ${room.trim()}` : room.trim();

export const fileKind = (file: string) =>
  /\.([a-z0-9]+)$/i.exec(file)?.[1].toUpperCase() ?? "FILE";

export const isRtl = (language: string) => RTL_LANGUAGES.includes(language);

/** About how long a note takes to read, at an unhurried 200 words a minute. */
export const readingMinutes = (body: string) =>
  Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 200));

export const fee = (semester: Semester) =>
  semester.publishFee && semester.totalFee
    ? `${semester.totalFee.toLocaleString("en-US")} ${site.currency}`
    : undefined;
