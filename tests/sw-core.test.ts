/**
 * The offline app's rules (apps/web/public/sw-core.js): which saved copies
 * are kept, renewed or deleted, and what the current semester still needs.
 * The service worker loads that file with importScripts; here it is run in
 * a bare context, as the worker would see it.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { fingerprint } from "../scripts/build/offline-list.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const code = readFileSync(path.join(ROOT, "apps", "web", "public", "sw-core.js"), "utf8");
const scope: { NotexCore?: any } = {};
vm.runInNewContext(code, { self: scope, URL, crypto });
const core = scope.NotexCore;

/** Values made inside that context, as ordinary values (for strict comparisons). */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** A list as scripts/build/offline-list.ts writes it, with only what a test needs. */
const list = (parts: Record<string, unknown>) => ({
  version: "v",
  current: "semester-4",
  shell: [],
  extras: [],
  assets: [],
  pages: {},
  files: {},
  ...parts,
});

const pageEntry = (hash: string, semester: string | null = "semester-4", bytes = 100) => ({ hash, bytes, semester, pictures: [], pdf: null });
const fileEntry = (hash: string, semester: string | null = "semester-4", bytes = 1000, main = true) => ({ hash, bytes, semester, kind: "material", main });
const item = (url: string, kind: "page" | "file", hash: string | null, reason: "opened" | "semester" = "opened", semester: string | null = "semester-4") => ({ url, kind, hash, reason, semester });

test("a page is the same page with or without its trailing slash, hash or query", () => {
  assert.equal(core.pageKey("https://notex.test/semesters/semester-4?x=1#top"), "https://notex.test/semesters/semester-4/");
  assert.equal(core.pageKey("https://notex.test/semesters/semester-4/"), "https://notex.test/semesters/semester-4/");
  assert.equal(core.pagePath("https://notex.test/about#team"), "/about/");
  assert.equal(core.pagePath("https://notex.test/"), "/");
  assert.equal(core.isPage("/semesters/semester-4/os/lecture-1"), true);
  assert.equal(core.isPage("/materials/semester-4/os/week-1.pdf"), false);
  assert.equal(core.isPage("/site.webmanifest"), false);
});

test("pictures of one image at different widths share a family", () => {
  assert.equal(core.pictureFamily("/_astro/a.BKQ_10W19D.webp"), "/_astro/a.BKQ_");
  assert.equal(core.pictureFamily("/_astro/a.BKQ_ipPcp.webp"), "/_astro/a.BKQ_");
  assert.equal(core.pictureFamily("/_astro/Base.Cat68Y9s.css"), null);
  assert.equal(core.pictureFamily("/materials/semester-4/x_y.png"), null);
});

test("what left the site is removed, what changed is refreshed or marked stale", () => {
  const current = list({
    pages: { "/a/": pageEntry("1"), "/b/": pageEntry("2"), "/c/": pageEntry("3") },
    files: { "/materials/semester-4/x.pdf": fileEntry("9") },
  });

  const plan = plain(core.planSync(current, [
    item("/a/", "page", "1"),
    item("/b/", "page", "old"),
    item("/c/", "page", null),
    item("/gone/", "page", "4"),
    item("/materials/semester-4/x.pdf", "file", "old"),
  ]));

  assert.deepEqual(plan.remove, ["/gone/"]);
  assert.deepEqual(plan.refresh, ["/b/", "/c/"]);
  assert.deepEqual(plan.stale, ["/materials/semester-4/x.pdf"]);
});

test("a page recorded as saved whose copy is gone is fetched again", () => {
  const current = list({ pages: { "/a/": pageEntry("1"), "/b/": pageEntry("2") }, files: { "/materials/semester-4/x.pdf": fileEntry("9") } });
  const items = [item("/a/", "page", "1"), item("/b/", "page", "2"), item("/gone/", "page", "3"), item("/materials/semester-4/x.pdf", "file", "9")];

  const plan = plain(core.planSync(current, items, ["/b/"]));

  assert.deepEqual(plan, { remove: ["/gone/"], refresh: ["/a/"], stale: [] });
});

test("a page counts as saved only while its copy is there; a file's copy sits beside its record", () => {
  const items = [item("/a/", "page", "1"), item("/b/", "page", "2"), item("/materials/semester-4/x.pdf", "file", "9")];

  assert.deepEqual(plain(core.stillSaved(items, ["/b/"])).map((kept: { url: string }) => kept.url), ["/b/", "/materials/semester-4/x.pdf"]);
});

test("what was saved only for a semester that is no longer current is removed, what was opened stays", () => {
  const next = list({
    current: "semester-5",
    pages: { "/semesters/semester-4/os/lecture-1/": pageEntry("1"), "/semesters/semester-4/os/lecture-2/": pageEntry("2") },
    files: { "/materials/semester-4/x.pdf": fileEntry("9") },
  });

  const plan = plain(core.planSync(next, [
    item("/semesters/semester-4/os/lecture-1/", "page", "1", "semester"),
    item("/semesters/semester-4/os/lecture-2/", "page", "2", "opened"),
    item("/materials/semester-4/x.pdf", "file", "9", "semester"),
  ]));

  assert.deepEqual(plan.remove, ["/semesters/semester-4/os/lecture-1/", "/materials/semester-4/x.pdf"]);
  assert.deepEqual(plan.refresh, []);
  assert.deepEqual(plan.stale, []);
});

test("an asset still named by a saved page is kept even after it leaves the build", () => {
  const current = list({ assets: ["/_astro/Base.NEW.css"] });
  const saved = ['<link rel="stylesheet" href="/_astro/Base.OLD.css">'];

  assert.deepEqual(plain(core.assetsToDelete(["/_astro/Base.OLD.css"], current, saved)), []);
});

test("old assets nothing names any more are deleted", () => {
  const current = list({
    shell: ["/_astro/Base.NEW.css"],
    assets: ["/_astro/Base.NEW.css", "/_astro/pic.X_1.webp", "/_astro/pic.Y_1.webp", "/_astro/client.A.js"],
  });
  const cached = ["/_astro/Base.OLD.css", "/_astro/Base.NEW.css", "/_astro/pic.X_1.webp", "/_astro/pic.Y_1.webp", "/_astro/client.A.js"];
  const saved = ['<img src="/_astro/pic.Y_1.webp">'];

  assert.deepEqual(plain(core.assetsToDelete(cached, current, saved)), ["/_astro/Base.OLD.css", "/_astro/pic.X_1.webp"]);
});

test("what a kept script or style loads is kept with it, however deep", () => {
  const current = list({ assets: ["/_astro/Base.NEW.js"], shell: ["/_astro/Base.NEW.js"] });
  const code = {
    "/_astro/Base.OLD.js": 'import{a}from"./client.OLD.js";const l=()=>import(`./pdf.OLD.js`)',
    "/_astro/client.OLD.js": "import'./deep.OLD.js'",
    "/_astro/Base.OLD.css": "@font-face{src:url(/_astro/inter.OLD.woff2)format('woff2')}",
    "/_astro/unused.OLD.js": 'import"./only-unused.OLD.js"',
  };
  const cached = [...Object.keys(code), "/_astro/pdf.OLD.js", "/_astro/deep.OLD.js", "/_astro/inter.OLD.woff2", "/_astro/only-unused.OLD.js"];
  const saved = ['<link rel="stylesheet" href="/_astro/Base.OLD.css"><script type="module" src="/_astro/Base.OLD.js"></script>'];

  assert.deepEqual(plain(core.assetsToDelete(cached, current, saved, code)), ["/_astro/unused.OLD.js", "/_astro/only-unused.OLD.js"]);
});

test("what the site needs to open and isn't saved is listed", () => {
  const current = list({ shell: ["/", "/about/", "/_astro/Base.NEW.css", "/_astro/client.A.js"] });

  assert.deepEqual(plain(core.missingShell(current, ["/", "/_astro/Base.OLD.css", "/_astro/client.A.js"])), ["/about/", "/_astro/Base.NEW.css"]);
});

test("the semester's todo lists its pages first, then extras, then files, and leaves out what is saved", () => {
  const current = list({
    extras: ["/_astro/pdf.Abc.js"],
    pages: {
      "/semesters/semester-4/os/lecture-1/": pageEntry("1", "semester-4", 100),
      "/semesters/semester-4/os/lecture-2/": pageEntry("2", "semester-4", 200),
      "/semesters/semester-3/la/lecture-1/": pageEntry("3", "semester-3", 300),
    },
    files: {
      "/materials/semester-4/os/week-1.pdf": fileEntry("4", "semester-4", 4000),
      "/pdf/semester-4/os/lecture-2.a5.pdf": fileEntry("5", "semester-4", 5000, false),
      "/materials/semester-3/la/week-1.pdf": fileEntry("6", "semester-3", 6000),
    },
  });

  const todo = plain(core.semesterTodo(current, ["/semesters/semester-4/os/lecture-1/"]));

  assert.deepEqual(todo.todo, ["/semesters/semester-4/os/lecture-2/", "/_astro/pdf.Abc.js", "/materials/semester-4/os/week-1.pdf"]);
  assert.equal(todo.todoBytes, 200 + 4000);
  assert.equal(todo.total, 4);
  assert.equal(todo.saved, 1);
});

test("a page counts as saved only once every picture it shows is, at any width", () => {
  const pictures = [["/_astro/a.X_1.webp", "/_astro/a.X_2.webp"], ["/_astro/b.Y_1.webp", "/_astro/b.Y_2.webp"]];
  const current = list({ pages: { "/semesters/semester-4/os/lecture-1/": { ...pageEntry("1"), pictures } } });
  const page = "/semesters/semester-4/os/lecture-1/";

  assert.deepEqual(plain(core.semesterTodo(current, [page, "/_astro/a.X_2.webp"]).todo), [page]);
  assert.deepEqual(plain(core.semesterTodo(current, [page, "/_astro/a.X_2.webp", "/_astro/b.Y_1.webp"]).todo), []);
});

test("a file's fingerprint is the one the build writes in the list", async () => {
  const bytes = new TextEncoder().encode("week 1 slides");

  assert.equal(await core.fingerprintOf(bytes.buffer), fingerprint(bytes));
});

test("a store that fails reports false instead of throwing", async () => {
  assert.equal(await core.saveSafely(() => Promise.reject(new DOMException("full", "QuotaExceededError"))), false);
  assert.equal(await core.saveSafely(() => Promise.resolve()), true);
});
