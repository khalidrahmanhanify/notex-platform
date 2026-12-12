/**
 * Reads and checks the content library on disk.
 *
 * Used by the validation script (and so by CI and every build), and meant
 * for NoteX Studio too: one reader and one set of checks, so nothing is
 * valid in one place and broken in another.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { z } from "zod";
import {
  createSchemas,
  type Resource,
  type Semester,
  type Subject,
} from "@notex/content-schema";

export const schemas = createSchemas(z);

export interface Located<T> {
  /** The file it was read from, relative to the project's root. */
  file: string;
  data: T;
}

export interface LocatedResource extends Located<Resource> {
  /** The Markdown under the fields. */
  body: string;
}

export interface Problem {
  file: string;
  message: string;
}

export interface Library {
  semesters: Located<Semester>[];
  subjects: Located<Subject>[];
  resources: LocatedResource[];
  /** Everything wrong with the content. Empty means it can be published. */
  problems: Problem[];
}

/* ---------- Markdown files with fields on top ---------- */

/** Splits a resource into its fields and its Markdown. */
export function parseResource(source: string): { data: unknown; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?([\s\S]*)$/.exec(source);
  if (!match) return { data: {}, body: source };

  return {
    data: parseYaml(match[1]) ?? {},
    body: match[2].replace(/^(?:\r?\n)+/, ""),
  };
}

/** Puts fields and Markdown back together as a file. */
export function formatResource(data: Record<string, unknown>, body: string) {
  const fields = stringifyYaml(data, { lineWidth: 0 }).trimEnd();
  const markdown = body.replace(/\r\n/g, "\n").replace(/^\n+/, "").replace(/\n*$/, "\n");

  return `---\n${fields}\n---\n\n${markdown}`;
}

/* ---------- Reading ---------- */

function walk(folder: string, extension: string): string[] {
  if (!existsSync(folder)) return [];

  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);

    if (entry.isDirectory()) return walk(full, extension);
    return entry.name.toLowerCase().endsWith(extension) ? [full] : [];
  });
}

const describe = (error: z.ZodError) =>
  error.issues
    .map((issue) => `${issue.path.join(".") || "(file)"}: ${issue.message}`)
    .join("; ");

/**
 * Reads the whole library under `root` (the project's folder) and checks it:
 * every file against its schema, then everything that crosses files (a
 * subject's semester exists, addresses are unique, attachments are there).
 */
export function loadLibrary(root: string): Library {
  const problems: Problem[] = [];
  const relative = (file: string) => path.relative(root, file).replace(/\\/g, "/");

  const readJson = <T>(file: string, schema: z.ZodType<T>): Located<T> | null => {
    let raw: unknown;

    try {
      raw = JSON.parse(readFileSync(file, "utf8"));
    } catch (error) {
      problems.push({ file: relative(file), message: `isn't valid JSON: ${(error as Error).message}` });
      return null;
    }

    const result = schema.safeParse(raw);

    if (!result.success) {
      problems.push({ file: relative(file), message: describe(result.error) });
      return null;
    }

    return { file: relative(file), data: result.data };
  };

  const present = <T>(items: (T | null)[]) => items.filter((item): item is T => item !== null);

  const semesters = present(
    walk(path.join(root, "content", "semesters"), ".json").map((file) =>
      readJson(file, schemas.semester),
    ),
  ).sort((a, b) => a.data.order - b.data.order);

  const subjects = present(
    walk(path.join(root, "content", "subjects"), ".json").map((file) =>
      readJson(file, schemas.subject),
    ),
  ).sort((a, b) => a.data.order - b.data.order);

  const resources = present(
    walk(path.join(root, "content", "resources"), ".md").map((file) => {
      const { data, body } = parseResource(readFileSync(file, "utf8"));
      const result = schemas.resource.safeParse(data);

      if (!result.success) {
        problems.push({ file: relative(file), message: describe(result.error) });
        return null;
      }

      return { file: relative(file), data: result.data, body };
    }),
  ).sort((a, b) => a.data.order - b.data.order);

  /* ---------- What crosses files ---------- */

  const semesterIds = new Set(semesters.map((semester) => semester.data.id));
  const subjectIds = new Set(subjects.map((subject) => subject.data.id));

  const unique = <T extends Located<unknown>>(items: T[], key: (item: T) => string, what: string) => {
    const seen = new Map<string, string>();

    for (const item of items) {
      const value = key(item);
      const first = seen.get(value);

      if (first) problems.push({ file: item.file, message: `${what} "${value}" is already used by ${first}` });
      else seen.set(value, item.file);
    }
  };

  unique(semesters, (item) => item.data.id, "the semester ID");
  unique(subjects, (item) => item.data.id, "the subject ID");
  unique(resources, (item) => item.data.id, "the resource ID");
  unique(resources, (item) => `${item.data.subjectId}/${item.data.slug}`, "the address");

  for (const subject of subjects) {
    const { data, file } = subject;

    if (!semesterIds.has(data.semesterId)) {
      problems.push({ file, message: `its semester "${data.semesterId}" doesn't exist` });
    }

    if (data.id !== `${data.semesterId}/${data.slug}`) {
      problems.push({ file, message: `its ID should be "${data.semesterId}/${data.slug}"` });
    }

    if (!existsSync(path.resolve(root, path.dirname(file), data.cover))) {
      problems.push({ file, message: `its cover image "${data.cover}" is missing` });
    }

    // A listed file that hasn't been added yet is shown as such on the site,
    // so it's something to know about rather than something that stops a build.
  }

  for (const resource of resources) {
    const { data, file } = resource;

    if (!semesterIds.has(data.semesterId)) {
      problems.push({ file, message: `its semester "${data.semesterId}" doesn't exist` });
    }

    if (!subjectIds.has(data.subjectId)) {
      problems.push({ file, message: `its subject "${data.subjectId}" doesn't exist` });
    }
  }

  return { semesters, subjects, resources, problems };
}

/** The files subjects list that aren't in assets/ (yet). */
export function missingFiles(root: string, library: Library) {
  return library.subjects.flatMap((subject) =>
    subject.data.files
      .filter((file) => !existsSync(path.join(root, "assets", file.path)))
      .map((file) => ({ subject: subject.data.id, title: file.title, path: file.path })),
  );
}

/** How much room the library's attachments take, in bytes. */
export function storageUsed(root: string) {
  const size = (folder: string): number =>
    !existsSync(folder)
      ? 0
      : readdirSync(folder, { withFileTypes: true }).reduce((sum, entry) => {
          const full = path.join(folder, entry.name);
          return sum + (entry.isDirectory() ? size(full) : statSync(full).size);
        }, 0);

  return {
    documents: size(path.join(root, "assets", "documents")),
    images: size(path.join(root, "assets", "images")),
  };
}
