/**
 * The first page someone ever opens (apps/web/src/lib/offline/page.ts): the
 * offline app's worker starts only after it has loaded, so it, and what it
 * loaded, have to be saved once the worker is there.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";

const NOTE = "/semesters/semester-4/os/lecture-1/";
const define = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

const page = Object.assign(new EventTarget(), { querySelector: () => null, querySelectorAll: () => [] });
const worker = Object.assign(new EventTarget(), { controller: null as object | null });
const session = new Map<string, string>();
const asked: string[] = [];

define("document", page);
define("window", {});
define("addEventListener", () => {});
define("location", new URL(`https://notex.test${NOTE}`));
define("navigator", { onLine: true, serviceWorker: worker });
define("localStorage", { getItem: (key: string) => (key === "notex-installed" ? "1" : null) });
define("sessionStorage", { getItem: (key: string) => session.get(key) ?? null, setItem: (key: string, value: string) => session.set(key, value) });
define("performance", {
  getEntriesByType: () => ["https://notex.test/_astro/a.X_1.webp", "https://notex.test/_astro/a.X_1.webp", "https://notex.test/offline.json", "https://elsewhere.test/_astro/x.js"].map((name) => ({ name })),
});
define("fetch", async (address: string, init?: { headers?: Record<string, string> }) => {
  asked.push(`${new URL(address, "https://notex.test").pathname} ${init?.headers?.["X-NoteX-Save"] ?? ""}`.trim());
  return address === "/__notex/sync" ? Response.json({ current: "semester-4", refresh: [], stale: [] }) : new Response("");
});

await import("../apps/web/src/lib/offline/page.ts");
const moment = () => new Promise((resolve) => setTimeout(resolve, 20));

test("once the worker starts, the page already open is saved with what it loaded, and the rest carries on", async () => {
  let renewed = 0;
  page.addEventListener("notex:renewed", () => renewed++);

  page.dispatchEvent(new Event("astro:page-load"));
  await moment();
  assert.deepEqual(asked, []);
  // The semester's download waits for this: nothing can be saved yet.
  assert.equal(renewed, 0);

  worker.controller = {};
  worker.dispatchEvent(new Event("controllerchange"));
  await moment();

  assert.deepEqual(asked, [`${NOTE} opened`, "/_astro/a.X_1.webp", "/__notex/sync"]);
  assert.equal(renewed, 1);
});

test("a newer worker taking over later saves nothing again", async () => {
  asked.length = 0;

  worker.dispatchEvent(new Event("controllerchange"));
  await moment();

  assert.deepEqual(asked, []);
});
