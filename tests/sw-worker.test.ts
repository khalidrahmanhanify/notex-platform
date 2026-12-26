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

/* ---------- Opening the app ---------- */

const opening = { mode: "navigate", destination: "document" };
const newer = async (phone: ReturnType<typeof startWorker>, page: string) => JSON.parse((await phone.get(`/__notex/newer?page=${page}`))!.text).newer;
const timesAsked = (phone: ReturnType<typeof startWorker>, address: string) => phone.asked.filter((asked) => asked === address).length;

test("the app opens with the saved page at once, while the site is still being asked", async () => {
  const phone = startWorker(site());
  await phone.install();
  phone.site["/"] = { body: "<h1>New home</h1>", delay: 100 };

  const { given, finished } = await phone.dispatch("fetch", { request: phone.request("/", opening) });
  assert.equal(await given!.text(), "<h1>Home</h1>");
  assert.equal(phone.active, 1, "the site hasn't answered yet");

  await finished;
  phone.online = false;
  assert.deepEqual(await phone.open("/"), { at: "/", text: "<h1>New home</h1>" });
});

test("the page is told when the site has a newer one, and gets it without asking the site again", async () => {
  const phone = startWorker(site());
  await phone.install();
  phone.site["/"] = { body: "<h1>New home</h1>", delay: 50 };

  const { finished } = await phone.dispatch("fetch", { request: phone.request("/", opening) });
  assert.equal(await newer(phone, "/"), true);
  await finished;

  const before = timesAsked(phone, "/");
  assert.equal((await phone.get("/"))?.text, "<h1>New home</h1>");
  assert.equal(timesAsked(phone, "/"), before);

  // Once: after that, a page the site's router fetches is asked of the site as always.
  await phone.get("/");
  assert.equal(timesAsked(phone, "/"), before + 1);
  assert.equal(await newer(phone, "/"), false);
});

test("nothing newer is reported when the page is the same, or there is no connection", async () => {
  const phone = startWorker(site());
  await phone.install();

  await phone.open("/");
  assert.equal(await newer(phone, "/"), false);

  phone.online = false;
  await phone.open("/");
  assert.equal(await newer(phone, "/"), false);
});

test("a page that is broken on the site isn't reported as newer", async () => {
  const phone = startWorker(site());
  await phone.install();
  phone.site["/"] = { body: "broken", status: 500 };

  assert.deepEqual(await phone.open("/"), { at: "/", text: "<h1>Home</h1>" });
  assert.equal(await newer(phone, "/"), false);
});

test("reloading a page asks the site first", async () => {
  const phone = startWorker(site());
  await phone.install();
  phone.site["/"] = "<h1>New home</h1>";

  assert.deepEqual(await phone.open("/", { cache: "no-cache" }), { at: "/", text: "<h1>New home</h1>" });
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
  phone.site[`${NOTE}/`] = { body: "<h1>Lecture 1, corrected</h1>", delay: 450 };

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

/* ---------- Files that changed ---------- */

const withPdf = (body: string) => site({ "/offline.json": list({ files: { [PDF]: fileEntry(body) } }), [PDF]: { body } });

test("a file that changed on the site is fetched anew, not taken from the browser's own cache", async () => {
  const phone = startWorker(withPdf("old slides"));
  await phone.install();
  await phone.get(PDF);
  phone.site = withPdf("new slides");

  assert.deepEqual((await phone.ask("sync")).stale, [PDF]);
  assert.equal((await phone.get(PDF))?.text, "new slides");
  phone.online = false;
  assert.equal((await phone.get(PDF))?.text, "new slides");
});

test("a file is recorded as what was really saved, so an outdated one is found at the next check", async () => {
  const phone = startWorker(withPdf("new slides"));
  await phone.install();
  // The site still answers with yesterday's file.
  phone.site[PDF] = { body: "old slides" };
  await phone.get(PDF);
  phone.site[PDF] = { body: "new slides" };

  assert.deepEqual((await phone.ask("sync")).stale, [PDF]);
});

test("part of a file is never saved as the whole", async () => {
  const phone = startWorker(site({ [PDF]: { body: "sli", status: 206 } }));
  await phone.install();

  assert.equal((await phone.get(PDF))?.text, "sli");
  assert.deepEqual((await phone.ask("saved")).files, []);
});

test("offline, a file only the browser's own cache still has is given from there", async () => {
  const phone = startWorker(site());
  await phone.install();
  phone.browserCache.set(PDF, new TextEncoder().encode("slides"));
  phone.online = false;

  assert.equal((await phone.get(PDF))?.text, "slides");
});

/* ---------- What it says is saved ---------- */

test("after a new version drops the saved pages, they no longer count as saved, and are fetched again", async () => {
  const pages = { "/": pageEntry("1"), "/offline/": pageEntry("2"), [`${NOTE}/`]: pageEntry("3") };
  const phone = startWorker(site({ "/offline.json": list({ pages }) }));
  await phone.install();
  await phone.get(`${NOTE}/`);
  assert.ok((await phone.ask("saved")).pages.includes(`${NOTE}/`));

  phone.cache("pages").delete(`https://notex.test${NOTE}/`);

  assert.ok(!(await phone.ask("saved")).pages.includes(`${NOTE}/`));
  assert.deepEqual((await phone.ask("semester")).todo, [`${NOTE}/`]);
  assert.deepEqual((await phone.ask("sync")).refresh, [`${NOTE}/`]);
});

test("a database that never answers doesn't keep a file from opening", { timeout: 10_000 }, async () => {
  const phone = startWorker(withPdf("slides"));
  phone.databaseHangs = true;

  const { given } = await phone.dispatch("fetch", { request: phone.request(PDF) });

  assert.equal(await given?.text(), "slides");
});
