/**
 * The site's content: read from the project's `content/` folder, and held to
 * the shared schema (packages/content-schema) that validation and NoteX
 * Studio use too.
 */

import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { createSchemas } from "@notex/content-schema";

// Astro's own Zod, so the schemas work with its helpers (`image()` below).
const schemas = createSchemas(z as never);

/** "semester-4/Web-Technologies/Lecture-1.md" → "semester-4/web-technologies/lecture-1". */
const byPath = ({ entry }: { entry: string }) =>
  entry.replace(/\.(json|md)$/i, "").toLowerCase();

const semesters = defineCollection({
  loader: glob({ base: "../../content/semesters", pattern: "*.json", generateId: byPath }),
  schema: schemas.semester as never,
});

const subjects = defineCollection({
  loader: glob({ base: "../../content/subjects", pattern: "**/*.json", generateId: byPath }),
  // The cover becomes an image Astro can resize, rather than a path.
  schema: (({ image }: { image: () => unknown }) =>
    (schemas.subject as any).extend({ cover: image() })) as never,
});

const resources = defineCollection({
  loader: glob({ base: "../../content/resources", pattern: "**/*.md", generateId: byPath }),
  schema: schemas.resource as never,
});

export const collections = { semesters, subjects, resources };
