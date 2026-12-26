/**
 * The list of everything the site holds (dist/offline.json), which the
 * offline app reads to know what to save and what changed. Built here from
 * made-up files, without building the site.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { fingerprint, makeOfflineList, type BuiltFile } from "../scripts/build/offline-list.ts";

const encoder = new TextEncoder();

const file = (path: string, text = path): BuiltFile => {
  const bytes = encoder.encode(text);
  return { path, size: bytes.length, hash: fingerprint(bytes) };
};

const page = (path: string, body = ""): BuiltFile => {
  const html = `<!doctype html><html><body>${body}</body></html>`;
  return { ...file(path, html), html };
};

test("pages and files are fingerprinted and a change of bytes changes the fingerprint", () => {
  const before = makeOfflineList([page("/about/", "one"), file("/materials/semester-4/os/week-1.pdf", "a")], "semester-4");
  const again = makeOfflineList([page("/about/", "one"), file("/materials/semester-4/os/week-1.pdf", "a")], "semester-4");
  const after = makeOfflineList([page("/about/", "two"), file("/materials/semester-4/os/week-1.pdf", "b")], "semester-4");

  assert.match(before.pages["/about/"].hash, /^[0-9a-f]{16}$/);
  assert.equal(before.pages["/about/"].hash, again.pages["/about/"].hash);
  assert.notEqual(before.pages["/about/"].hash, after.pages["/about/"].hash);
  assert.notEqual(before.files["/materials/semester-4/os/week-1.pdf"].hash, after.files["/materials/semester-4/os/week-1.pdf"].hash);
  assert.equal(before.version, again.version);
  assert.notEqual(before.version, after.version);
  assert.equal(before.current, "semester-4");
});

test("a page's semester comes from its address", () => {
  const list = makeOfflineList(
    [
      page("/semesters/semester-4/web-technologies/lecture-1/"),
      page("/semesters/semester-4/"),
      page("/semesters/"),
      page("/about/"),
      file("/materials/semester-3/linear-algebra/week-1.pdf"),
    ],
    "semester-4",
  );

  assert.equal(list.pages["/semesters/semester-4/web-technologies/lecture-1/"].semester, "semester-4");
  assert.equal(list.pages["/semesters/semester-4/"].semester, "semester-4");
  assert.equal(list.pages["/semesters/"].semester, null);
  assert.equal(list.pages["/about/"].semester, null);
  assert.equal(list.files["/materials/semester-3/linear-algebra/week-1.pdf"].semester, "semester-3");
});

test("a note's pictures are grouped by picture, smallest width first", () => {
  const small = file("/_astro/Week%201.BKQ_10W19D.webp", "x".repeat(10));
  const medium = file("/_astro/Week%201.BKQ_Z6hmPf.webp", "x".repeat(20));
  const large = file("/_astro/Week%201.BKQ_ZX1uDk.webp", "x".repeat(40));
  const img = `<img src="/_astro/Week%201.BKQ_ZX1uDk.webp" srcset="/_astro/Week%201.BKQ_ZX1uDk.webp 1080w, /_astro/Week%201.BKQ_10W19D.webp 480w, /_astro/Week%201.BKQ_Z6hmPf.webp 768w">`;
  const note = page("/semesters/semester-4/os/lecture-1/", img);

  const list = makeOfflineList([note, small, medium, large], "semester-4");
  const entry = list.pages["/semesters/semester-4/os/lecture-1/"];

  assert.deepEqual(entry.pictures, [[small.path, medium.path, large.path]]);
  // Its size counts the page and, of each picture, the width nearest 1080.
  assert.equal(entry.bytes, note.size + large.size);
});

test("pictures made in one size only are each a picture of their own", () => {
  const one = file("/_astro/diagram.BKQabc12.svg");
  const two = file("/_astro/schema.CZnvNsCZ.svg");
  const note = page("/semesters/semester-4/os/lecture-1/", `<img src="${one.path}"><img src="${two.path}">`);

  const list = makeOfflineList([note, one, two], "semester-4");

  assert.deepEqual(list.pages["/semesters/semester-4/os/lecture-1/"].pictures, [[one.path], [two.path]]);
});

test("only the A4, normal-text note PDF counts as the main one", () => {
  const base = "/pdf/semester-4/os/lecture-1";
  const list = makeOfflineList(
    [
      page("/semesters/semester-4/os/lecture-1/"),
      file(`${base}.pdf`),
      file(`${base}.a4-large.pdf`),
      file(`${base}.a5.pdf`),
      file(`${base}.a5-large.pdf`),
      file("/materials/semester-4/os/week-1.pdf"),
    ],
    "semester-4",
  );

  assert.equal(list.files[`${base}.pdf`].main, true);
  assert.equal(list.files[`${base}.a4-large.pdf`].main, false);
  assert.equal(list.files[`${base}.a5.pdf`].main, false);
  assert.equal(list.files[`${base}.a5-large.pdf`].main, false);
  assert.equal(list.files[`${base}.pdf`].kind, "pdf");
  assert.equal(list.files["/materials/semester-4/os/week-1.pdf"].kind, "material");
  assert.equal(list.files["/materials/semester-4/os/week-1.pdf"].main, true);
  assert.equal(list.pages["/semesters/semester-4/os/lecture-1/"].pdf, `${base}.pdf`);
});

test("with no PDFs built, nothing mentions /pdf/", () => {
  const list = makeOfflineList([page("/semesters/semester-4/os/lecture-1/")], "semester-4");

  assert.equal(list.pages["/semesters/semester-4/os/lecture-1/"].pdf, null);
  assert.equal(Object.keys(list.files).filter((path) => path.startsWith("/pdf/")).length, 0);
  assert.ok(!JSON.stringify(list).includes("/pdf/"));
});

test("the shell has the main pages, the styles and the Latin and Arabic fonts, not PDF.js or KaTeX", () => {
  const list = makeOfflineList(
    [
      page("/"),
      page("/semesters/"),
      page("/subjects/"),
      page("/about/"),
      page("/offline/"),
      page("/semesters/semester-4/"),
      file("/site.webmanifest"),
      file("/favicon.svg"),
      file("/icon-192.png"),
      file("/apple-touch-icon.png"),
      file("/_astro/Base.Cat68Y9s.css"),
      file("/_astro/client.CH5tHUvM.js"),
      file("/_astro/inter-latin-wght-normal.Dx4kXJAl.woff2"),
      file("/_astro/vazirmatn-arabic-wght-normal.B1aRZ9eG.woff2"),
      file("/_astro/inter-cyrillic-wght-normal.Abc123.woff2"),
      file("/_astro/pdf.Bq3XK2mN.js"),
      file("/_astro/pdf.worker.min.C7d9Ef01.mjs"),
      file("/_astro/KaTeX_Main-Regular.B22Nviop.woff2"),
    ],
    "semester-4",
  );

  for (const path of ["/", "/semesters/", "/subjects/", "/about/", "/offline/", "/site.webmanifest", "/favicon.svg", "/icon-192.png", "/apple-touch-icon.png", "/_astro/Base.Cat68Y9s.css", "/_astro/client.CH5tHUvM.js", "/_astro/inter-latin-wght-normal.Dx4kXJAl.woff2", "/_astro/vazirmatn-arabic-wght-normal.B1aRZ9eG.woff2"]) {
    assert.ok(list.shell.includes(path), `the shell should have ${path}`);
  }

  for (const path of ["/semesters/semester-4/", "/_astro/inter-cyrillic-wght-normal.Abc123.woff2", "/_astro/pdf.Bq3XK2mN.js", "/_astro/pdf.worker.min.C7d9Ef01.mjs", "/_astro/KaTeX_Main-Regular.B22Nviop.woff2"]) {
    assert.ok(!list.shell.includes(path), `the shell shouldn't have ${path}`);
  }

  assert.deepEqual([...list.extras].sort(), ["/_astro/KaTeX_Main-Regular.B22Nviop.woff2", "/_astro/pdf.Bq3XK2mN.js", "/_astro/pdf.worker.min.C7d9Ef01.mjs"]);
  assert.equal(list.assets.length, 8);
});

test("the animated logo's player is saved when first used, never on the first visit or with the semester", () => {
  // The still logo is in every page; the site opens without the animation.
  const list = makeOfflineList(
    [
      page("/"),
      file("/_astro/Logo.astro_astro_type_script_index_0_lang.zOKJ9BNU.js"),
      file("/_astro/rive.MKys_Ehu.js"),
      file("/_astro/rive.BZhauQVA.wasm"),
      file("/_astro/notex-logo.94AQ-XT5.riv"),
    ],
    "semester-4",
  );

  assert.deepEqual(list.shell.filter((path) => path.startsWith("/_astro/")), ["/_astro/Logo.astro_astro_type_script_index_0_lang.zOKJ9BNU.js"]);
  assert.deepEqual(list.extras, []);
  assert.ok(list.assets.includes("/_astro/rive.MKys_Ehu.js"));
});
