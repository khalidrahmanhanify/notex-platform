/**
 * The current semester's download in the installed app
 * (apps/web/src/lib/offline/downloader.ts), with a pretend worker answering:
 * it never runs twice at once, and Stop stops it.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

/* ---------- A pretend page: installed, on Wi-Fi, with a worker ---------- */

const page = new EventTarget();
const windowEvents = new EventTarget();
const storage = new Map([
  ["notex-net", "wifi"],
  ["notex-installed", "1"],
]);

const define = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
define("document", page);
define("addEventListener", windowEvents.addEventListener.bind(windowEvents));
define("navigator", { onLine: true, serviceWorker: { controller: {} } });
define("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) });

const FILES = ["/materials/semester-4/a.pdf", "/materials/semester-4/b.pdf", "/materials/semester-4/c.pdf"];
let saved = new Set<string>();
let asked: string[] = [];
let active = 0;
let most = 0;

define("fetch", async (address: string) => {
  if (address === "/__notex/semester") {
    await new Promise((resolve) => setTimeout(resolve, 5));
    const todo = FILES.filter((file) => !saved.has(file));
    return Response.json({ semester: "semester-4", todo, todoBytes: todo.length, total: FILES.length, saved: FILES.length - todo.length });
  }

  asked.push(address);
  most = Math.max(most, ++active);
  await new Promise((resolve) => setTimeout(resolve, 5));
  active--;
  saved.add(address);
  return new Response(null, { status: 204 });
});

const { progress, startSemesterDownload, stopSemesterDownload } = await import("../apps/web/src/lib/offline/downloader.ts");
const moment = () => new Promise((resolve) => setTimeout(resolve, 60));

/** Once the download going on has said it is over. */
const over = () =>
  new Promise<void>((resolve) => {
    page.addEventListener("notex:offline-progress", function heard() {
      if (progress().state === "saving") return;
      page.removeEventListener("notex:offline-progress", heard);
      setTimeout(resolve);
    });
  });

beforeEach(() => {
  saved = new Set();
  asked = [];
  most = 0;
  storage.delete("notex-semester-stopped");
});

test("a change of connection doesn't start it while saved pages are still being renewed", async () => {
  windowEvents.dispatchEvent(new Event("online"));
  await moment();
  assert.deepEqual(asked, []);

  const download = over();
  page.dispatchEvent(new Event("notex:renewed"));
  await download;
  assert.deepEqual(asked, FILES);
});

test("started twice at once, it runs once", async () => {
  await Promise.all([startSemesterDownload("auto"), startSemesterDownload("button"), startSemesterDownload("auto")]);

  assert.deepEqual(asked, FILES);
  assert.equal(most, 1);
  assert.equal(progress().state, "done");
});

test("Stop stops it, even before it knows what to save", async () => {
  const download = startSemesterDownload("button");
  stopSemesterDownload();
  await download;
  assert.deepEqual(asked, []);

  // Pressed again, it carries on.
  await startSemesterDownload("button");
  assert.deepEqual(asked, FILES);
});
