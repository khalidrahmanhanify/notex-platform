/**
 * The shape of everything NoteX publishes: semesters, subjects and resources.
 *
 * This is the one definition. The website (Astro content collections), the
 * validation script that CI runs, and NoteX Studio all build their schemas
 * from `createSchemas`, so content that is valid in one is valid in all.
 *
 * The schemas are made from a Zod instance that is passed in, because Astro
 * ships its own (`astro/zod`) and schemas from two instances don't mix.
 *
 * The file format itself is described in docs/CONTENT_FORMAT.md.
 */

import type { z as Zod } from "zod";

/** Every kind of resource a subject can hold. */
export const RESOURCE_TYPES = [
  "lecture-notes",
  "pdf-document",
  "lecture-slides",
  "video",
  "assignment",
  "lab",
  "code-example",
  "exam-preparation",
  "past-paper",
  "reference-book",
  "external-resource",
  "announcement",
  "study-material",
] as const;

export type ResourceType = (typeof RESOURCE_TYPES)[number];

export const SEMESTER_STATUSES = ["upcoming", "active", "completed"] as const;
export const PUBLICATION_STATUSES = ["draft", "published", "archived"] as const;

/** Languages a resource may be written in. Dari and Pashto read right to left. */
export const LANGUAGES = ["en", "fa", "ps"] as const;
export const RTL_LANGUAGES: readonly string[] = ["fa", "ps"];

/** "Linear Algebra (II)" → "linear-algebra-ii". */
export const slugify = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const isSlug = (text: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(text);

/** A calendar date with no time and no timezone: "2026-12-05". */
export const isIsoDate = (text: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`));

/** "2026-3-12" (it happens in old notes) → "2026-03-12". Anything else → null. */
export const toIsoDate = (value: unknown): string | null => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  const parts = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(value ?? "").trim());
  if (!parts) return null;

  const date = `${parts[1]}-${parts[2].padStart(2, "0")}-${parts[3].padStart(2, "0")}`;
  return isIsoDate(date) ? date : null;
};

/** "Lecture 12-13" → "lecture-12-13": the last part of a note's address. */
export const lectureSlug = (lecture: string) =>
  lecture.trim().toLowerCase().split(/\s+/).join("-");

export function createSchemas(z: typeof Zod) {
  const slug = z.string().refine(isSlug, "must be lowercase letters, numbers and hyphens");
  // Some YAML readers hand an unquoted 2026-12-05 over as a Date: take it
  // back to the plain day it was written as.
  const isoDate = z.preprocess(
    (value) => (value instanceof Date ? toIsoDate(value) : value),
    z.string().refine(isIsoDate, "must be a date written as YYYY-MM-DD"),
  );
  const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/, "must be a colour written as #RRGGBB");

  /** content/semesters/<slug>.json */
  const semester = z.object({
    id: slug,
    number: z.number().int().positive(),
    name: z.string().min(1),
    slug,
    status: z.enum(SEMESTER_STATUSES),
    credits: z.number().nonnegative(),
    /** Shown on the site only while `publishFee` is true. */
    totalFee: z.number().nonnegative().optional(),
    publishFee: z.boolean().default(false),
    gpa: z.number().optional(),
    publishGpa: z.boolean().default(false),
    academicYear: z.string().optional(),
    term: z.string().optional(),
    startDate: isoDate.optional(),
    endDate: isoDate.optional(),
    description: z.string().optional(),
    order: z.number(),
    visible: z.boolean().default(true),
  });

  /** A slide deck, PDF or other file a subject offers for download. */
  const file = z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    /** Relative to assets/: "documents/semester-4/web-technologies/lecture-1.pdf". */
    path: z
      .string()
      .regex(/^documents\/[^\\]+$/, "must be a path under documents/")
      .refine((value) => !value.split("/").includes(".."), "must not climb out of documents/"),
    date: isoDate.optional(),
  });

  const video = z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    youtubeId: z.string().regex(/^[\w-]{11}$/, "must be an 11-character YouTube video ID"),
  });

  /** content/subjects/<semester>/<slug>.json */
  const subject = z.object({
    /** "<semester slug>/<subject slug>": also where its file and its page are. */
    id: z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/),
    semesterId: slug,
    name: z.string().min(1),
    slug,
    code: z.string().optional(),
    teacher: z.string().default(""),
    room: z.string().default(""),
    day: z.string().default(""),
    credits: z.number().nonnegative().optional(),
    description: z.string().optional(),
    /**
     * An icon from the Lucide library ("lucide:database"), or the name of one
     * of the project's own in apps/web/src/icons ("javascript").
     */
    icon: z.string().min(1),
    /** The colour its icon is drawn in. Left out, the site's accent is used. */
    accentColor: colour.optional(),
    /** Relative to the subject's own file. */
    cover: z.string().min(1),
    order: z.number(),
    visible: z.boolean().default(true),
    files: z.array(file).default([]),
    videos: z.array(video).default([]),
  });

  /** The fields on top of content/resources/<semester>/<subject>/<file>.md */
  const resource = z.object({
    /** Never changes, whatever happens to the title or the file's name. */
    id: z.string().min(8),
    title: z.string().min(1),
    /** The last part of its address. Kept when the title changes. */
    slug: z.string().regex(/^[a-z0-9]+(?:[-.][a-z0-9]+)*$/),
    semesterId: slug,
    /** "<semester slug>/<subject slug>". */
    subjectId: z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/),
    type: z.enum(RESOURCE_TYPES).default("lecture-notes"),
    description: z.string().default(""),
    /** What the lecture is called on the page: "Lecture 12-13". */
    lectureLabel: z.string().default(""),
    lectureNumber: z.number().optional(),
    week: z.number().int().positive().optional(),
    lectureDate: isoDate,
    updatedDate: isoDate.optional(),
    /** Where it comes in its subject's list. Lower is earlier. */
    order: z.number(),
    language: z.enum(LANGUAGES).default("en"),
    tags: z.array(z.string()).default([]),
    featured: z.boolean().default(false),
    status: z.enum(PUBLICATION_STATUSES).default("published"),
  });

  return { semester, subject, resource, file, video };
}

export type Schemas = ReturnType<typeof createSchemas>;
export type Semester = Zod.infer<Schemas["semester"]>;
export type Subject = Zod.infer<Schemas["subject"]>;
export type Resource = Zod.infer<Schemas["resource"]>;
