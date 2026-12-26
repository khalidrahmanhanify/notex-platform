/**
 * The offline app's service worker (apps/web/public/sw.js) at work, on a
 * pretend phone (tests/helpers/worker.ts): what it saves, what it answers
 * with and without a connection, and what it renews after the site changes.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { fingerprint } from "../scripts/build/offline-list.ts";
import { startWorker, type Answer } from "./helpers/worker.ts";

const NOTE = "/semesters/semester-4/os/lecture-1";
const PDF = "/materials/semester-4/os/week-1.pdf";

/** The site's offline.json, with only what a test needs. */
const list = (parts: Record<string, unknown> = {}): Answer => ({
  body: JSON.stringify({ version: "v", current: "semester-4", shell: ["/", "/offline/"], extras: [], assets: [], pages: {}, files: {}, ...parts }),
});
const pageEntry = (hash: string, pictures: string[][] = []) => ({ hash, bytes: 100, semester: "semester-4", pictures, pdf: null });
const fileEntry = (body: string) => ({ hash: fingerprint(body), bytes: body.length, semester: "semester-4", kind: "material", main: true });

/** A site as Netlify serves it: a note's address without its last slash is a redirect. */
const site = (more: Record<string, Answer> = {}): Record<string, Answer> => ({
  "/": "<h1>Home</h1>",
  "/offline/": "<h1>Offline</h1>",
  "/offline.json": list(),
  [NOTE]: { redirectTo: `${NOTE}/` },
  [`${NOTE}/`]: "<h1>Lecture 1</h1>",
  ...more,
});

/* ---------- Pages reached through a redirect ---------- */

test("a note opened from a link without its last slash opens again offline", async () => {
  const phone = startWorker(site());
  await phone.install();

  // The site's router follows the redirect and hands the worker a redirected page.
  assert.equal((await phone.get(NOTE))?.text, "<h1>Lecture 1</h1>");
  phone.online = false;

  assert.deepEqual(await phone.open(`${NOTE}/`), { at: `${NOTE}/`, text: "<h1>Lecture 1</h1>" });
  assert.deepEqual(await phone.open(NOTE), { at: NOTE, text: "<h1>Lecture 1</h1>" });
});

test("a copy saved as redirected by an earlier version of the app opens too", async () => {
  const phone = startWorker(site());
  await phone.install();
  await phone.get(NOTE);
  for (const kept of phone.cache("pages").values()) kept.redirected = true;
  phone.online = false;

  assert.deepEqual(await phone.open(`${NOTE}/`), { at: `${NOTE}/`, text: "<h1>Lecture 1</h1>" });
});

test("online, a link without its last slash goes where the site sends it, even when a copy is saved", async () => {
  const phone = startWorker(site());
  await phone.install();
  await phone.get(NOTE);

  assert.deepEqual(await phone.open(NOTE), { at: `${NOTE}/`, text: "<h1>Lecture 1</h1>" });
});

test("a server error shows the saved copy instead", async () => {
  const phone = startWorker(site());
  await phone.install();
  await phone.get(`${NOTE}/`);
  phone.site[`${NOTE}/`] = { body: "broken", status: 500 };

  assert.deepEqual(await phone.open(`${NOTE}/`), { at: `${NOTE}/`, text: "<h1>Lecture 1</h1>" });
});

/* ---------- After the site changes ---------- */

const styled = (name: string, text: string) => `<link rel="stylesheet" href="/_astro/${name}.css"><script type="module" src="/_astro/${name}.js"></script><h1>${text}</h1>`;
const shellOf = (name: string) => ["/", "/offline/", `/_astro/${name}.css`, `/_astro/${name}.js`, `/_astro/${name}-part.js`];

const dressed = (name: string, note: string) =>
  site({
    "/offline.json": list({ shell: shellOf(name), assets: shellOf(name).slice(2), pages: { "/": pageEntry(name), "/offline/": pageEntry(name), [`${NOTE}/`]: pageEntry(name) } }),
    "/": styled(name, "Home"),
    [`${NOTE}/`]: styled(name, note),
    [`/_astro/${name}.css`]: `.${name}{}`,
    [`/_astro/${name}.js`]: `import"./${name}-part.js"`,
    [`/_astro/${name}-part.js`]: "1",
  });

test("after the site's look changes, the new styles and scripts are saved with the next check", async () => {
  const phone = startWorker(dressed("old", "Lecture 1"));
  await phone.install();
  phone.site = dressed("new", "Lecture 1");

  await phone.ask("sync");
  phone.online = false;

  assert.equal((await phone.get("/_astro/new.css"))?.text, ".new{}");
  assert.equal((await phone.get("/_astro/new-part.js"))?.text, "1");
});

test("a page saved before the change keeps its own styles and scripts, and what those load", async () => {
  const phone = startWorker(dressed("old", "Lecture 1"));
  await phone.install();
  await phone.get(`${NOTE}/`);
  phone.site = dressed("new", "Lecture 1");

  await phone.ask("sync");
  phone.online = false;

  assert.match((await phone.get(`${NOTE}/`))!.text, /old\.css/);
  assert.equal((await phone.get("/_astro/old.css"))?.text, ".old{}");
  assert.equal((await phone.get("/_astro/old-part.js"))?.text, "1");
});

test("a check with nothing new asks the site for the list alone", async () => {
  const phone = startWorker(dressed("old", "Lecture 1"));
  await phone.install();
  phone.asked.length = 0;

  await phone.ask("sync");

  assert.deepEqual(phone.asked, ["/offline.json"]);
});

/* ---------- Saving in the background ---------- */

test("a page being renewed waits for the site's answer, however slow, and is saved when it is given", async () => {
  const phone = startWorker(site());
  await phone.install();
  await phone.get(`${NOTE}/`);
  phone.site[`${NOTE}/`] = { body: "<h1>Lecture 1, corrected</h1>", delay: 3700 };

  assert.equal((await phone.get(`${NOTE}/`, { save: "renew" }))?.text, "<h1>Lecture 1, corrected</h1>");
  phone.online = false;
  assert.equal((await phone.get(`${NOTE}/`))?.text, "<h1>Lecture 1, corrected</h1>");
});

test("a page that couldn't be renewed says so, and its saved copy stays", async () => {
  const phone = startWorker(site());
  await phone.install();
  await phone.get(`${NOTE}/`);
  phone.online = false;

  assert.equal((await phone.get(`${NOTE}/`, { save: "renew" }))?.ok, false);
  assert.equal((await phone.get(`${NOTE}/`))?.text, "<h1>Lecture 1</h1>");
});

test("a file saved in the background is saved before the worker answers", async () => {
  const phone = startWorker(site({ "/offline.json": list({ files: { [PDF]: fileEntry("slides") } }), [PDF]: { body: "slides", delay: 20 } }));
  await phone.install();

  const { given } = await phone.dispatch("fetch", { request: phone.request(PDF, { save: "semester" }) });

  assert.equal(given?.ok, true);
  assert.deepEqual((await phone.ask("semester")).todo, []);
});

test("a file that can't be stored says so", async () => {
  const phone = startWorker(site({ [PDF]: { body: "slides" } }));
  await phone.install();
  phone.stores.blobs.set = () => {
    throw new DOMException("full", "QuotaExceededError");
  };

  assert.equal((await phone.get(PDF, { save: "semester" }))?.ok, false);
  assert.equal((await phone.get(PDF))?.text, "slides");
});
