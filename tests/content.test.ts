/**
 * The rules content lives by, and the real library held to them.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { formatResource, loadLibrary, parseResource, schemas } from "@notex/content-engine";
import { isIsoDate, isSlug, lectureSlug, slugify, toIsoDate } from "@notex/content-schema";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("slugs are made of lowercase letters, numbers and hyphens", () => {
  assert.equal(slugify("Linear Algebra (II)"), "linear-algebra-ii");
  assert.equal(slugify("  Biography of Prophet (PBUH) "), "biography-of-prophet-pbuh");
  assert.ok(isSlug("web-technologies"));
  assert.ok(!isSlug("Web Technologies"));
  assert.ok(!isSlug("../escape"));
});

test("a lecture's label gives the last part of its address", () => {
  assert.equal(lectureSlug("Lecture 12-13"), "lecture-12-13");
});

test("dates are plain days, with no timezone to shift them", () => {
  assert.equal(toIsoDate("2026-3-12"), "2026-03-12");
  assert.equal(toIsoDate(new Date("2026-12-05T00:00:00Z")), "2026-12-05");
  assert.equal(toIsoDate("next week"), null);
  assert.ok(isIsoDate("2026-12-05"));
  assert.ok(!isIsoDate("2026-13-45"));
});

test("a resource survives being written and read back", () => {
  const data = {
    id: "0f8fad5b-d9cb-469f-a165-70867728950e",
    title: 'Intro: a "quoted" title # with a hash',
    slug: "lecture-1",
    semesterId: "semester-4",
    subjectId: "semester-4/web-technologies",
    lectureDate: "2026-12-05",
    order: 1,
  };
  const body = "# Hello\n\nSome **text** and $x^2$.\n";

  const read = parseResource(formatResource(data, body));

  assert.deepEqual(read.data, data);
  assert.equal(read.body, body);
});

test("a draft is not published", () => {
  const draft = schemas.resource.parse({
    id: "0f8fad5b-d9cb-469f-a165-70867728950e",
    title: "Unfinished",
    slug: "lecture-2",
    semesterId: "semester-4",
    subjectId: "semester-4/web-technologies",
    lectureDate: "2026-12-05",
    order: 2,
    status: "draft",
  });

  assert.notEqual(draft.status, "published");
});

test("paths that would leave the library are refused", () => {
  const file = { id: "x", title: "Slides" };

  assert.ok(!schemas.file.safeParse({ ...file, path: "../secrets.pdf" }).success);
  assert.ok(!schemas.file.safeParse({ ...file, path: "documents\\..\\x.pdf" }).success);
  assert.ok(!schemas.file.safeParse({ ...file, path: "documents/../../x.pdf" }).success);
  assert.ok(schemas.file.safeParse({ ...file, path: "documents/semester-4/x.pdf" }).success);
});

test("the library itself is valid", () => {
  const library = loadLibrary(ROOT);

  assert.deepEqual(library.problems, []);
  assert.ok(library.semesters.length > 0);
  assert.ok(library.resources.length > 0);
});
