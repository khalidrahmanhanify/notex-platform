/*
 * NoteX's service worker: the offline app. Everything NoteX keeps on the
 * device goes through here (docs/superpowers/specs/2026-12-21-offline-app-design.md).
 *
 * - Opening NoteX (or any full page load that isn't a reload) at a saved
 *   page shows the saved copy at once, without waiting for the network; the
 *   fresh one is saved behind it, and the page asks whether it differs
 *   (/__notex/newer) and swaps itself for it.
 * - Pages after that: asked of the network first, so they are up to date
 *   whenever it answers. If it hasn't answered within a few seconds and the
 *   page was saved before, the saved copy is shown (and the fresh one saved
 *   when it arrives). Offline, saved pages open; others get the offline page.
 * - The site's own files (/_astro/…: styles, scripts, fonts, pictures) have
 *   their contents in their names: saved on first use, never asked for
 *   again. Offline, a picture saved at one width stands in for another.
 * - Slides, files and note PDFs (/materials/…, /pdf/…): saved in the
 *   device's database (IndexedDB) once opened, and given from there after.
 * - The search index: shown from here, refreshed in the background.
 * - The first visit saves what the site needs to open at all (the main
 *   pages, styles, scripts, fonts): the list's `shell`.
 *
 * The list of everything (/offline.json, made by scripts/build/offline-list.ts)
 * says what each thing's fingerprint is. Each saved thing is recorded with
 * the fingerprint it had (a file's is worked out from the bytes saved), why it
 * was saved ("opened", or "semester": saved with the current semester) and
 * its semester, so /__notex/sync can delete what left the site, and report
 * what changed.
 *
 * The page asks things of the worker at four addresses that never reach
 * the network: /__notex/saved, /__notex/sync, /__notex/semester and
 * /__notex/newer?page=…
 * (apps/web/src/lib/offline/bridge.ts). A request carrying the header
 * `X-NoteX-Save` (its value is the reason) is a save the page asks for in the
 * background: it waits for the site, however slow, never settles for the copy
 * already there, and is answered once it is saved, or with an error.
 *
 * The rules themselves are in sw-core.js (tested: tests/sw-core.test.ts).
 * Registered by Base.astro, on the published site only.
 */

importScripts("/sw-core.js");

const { pagePath, pageKey, isPage, pictureFamily, planSync, stillSaved, fingerprintOf, assetsToDelete, missingShell, semesterTodo, withoutRedirect, saveSafely } =
  self.NotexCore;

const VERSION = "v2";
const PAGES = `notex-pages-${VERSION}`;
const FILES = `notex-files-${VERSION}`;
const SEARCH = `notex-search-${VERSION}`;
const LIST = `notex-list-${VERSION}`;
const KEEP = [PAGES, FILES, SEARCH, LIST];

/** How long a page may take before a saved copy is shown instead. */
const PATIENCE = 3500;
/** Saved on the first visit even if the list can't be read. */
const MAIN_PAGES = ["/", "/semesters/", "/subjects/", "/about/", "/offline/"];

/* ---------- The database: saved files, and a record of everything saved ---------- */

let opening = null;

function database() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("notex", 1);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("items")) db.createObjectStore("items", { keyPath: "url" });
      if (!db.objectStoreNames.contains("blobs")) db.createObjectStore("blobs", { keyPath: "url" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    opening = null;
    throw error;
  });

  return opening;
}

/** How long the database may take to read or write before it counts as not answering (Safari's sometimes never does). */
const READING = 5000;
const WRITING = 60000;

function store(name, mode, work) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("The database doesn't answer")), mode === "readonly" ? READING : WRITING);
  });

  return Promise.race([reach(name, mode, work), late]).finally(() => clearTimeout(timer));
}

async function reach(name, mode, work) {
  const db = await database();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(name, mode);
    const request = work(transaction.objectStore(name));

    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

const getItem = (url) => store("items", "readonly", (items) => items.get(url)).catch(() => undefined);
const allItems = () => store("items", "readonly", (items) => items.getAll()).catch(() => []);
const putItem = (item) => store("items", "readwrite", (items) => items.put(item));
const deleteItem = (url) => store("items", "readwrite", (items) => items.delete(url));
const getBlob = (url) => store("blobs", "readonly", (blobs) => blobs.get(url)).catch(() => undefined);
const putBlob = (record) => store("blobs", "readwrite", (blobs) => blobs.put(record));
const deleteBlob = (url) => store("blobs", "readwrite", (blobs) => blobs.delete(url));

/* ---------- The list of everything ---------- */

async function storedList() {
  const kept = await (await caches.open(LIST)).match("/offline.json");
  return kept ? kept.json() : null;
}

/** The latest list from the site (a quick "not changed" when it hasn't), kept for offline. */
async function freshList() {
  const response = await fetch("/offline.json", { cache: "no-cache" });
  if (!response.ok) throw new Error(`offline.json: ${response.status}`);

  const copy = response.clone();
  await saveSafely(async () => (await caches.open(LIST)).put("/offline.json", copy));
  return response.json();
}

const semesterOf = (path) => path.match(/^\/(?:semesters|materials|pdf)\/([^/]+)\//)?.[1] ?? null;

/** Why a request is being saved: with the current semester, renewed (keeping its reason), or because the person opened it. */
function reasonOf(request) {
  const reason = request.headers.get("X-NoteX-Save");
  return reason === "semester" || reason === "renew" ? reason : "opened";
}

/** A save the page asks for in the background, not something shown to the person. */
const isSaving = (request) => request.headers.has("X-NoteX-Save");
const notSaved = (status) => new Response("Not saved", { status, headers: { "Content-Type": "text/plain" } });

/** A prefetch (a link pointed at) is not an opening: it isn't saved. */
const isPrefetch = (request) => /prefetch/i.test(request.headers.get("Sec-Purpose") ?? request.headers.get("Purpose") ?? "");

/**
 * Records a saved page with its fingerprint from the list, or a saved file
 * with the fingerprint of its bytes (`hash`; without one, the file is as it
 * was). "opened" is never undone by "semester"; "renew" keeps what it was.
 */
async function remember(url, kind, reason, { list, hash } = {}) {
  const known = list ?? (await storedList().catch(() => null));
  const entry = known ? (kind === "page" ? known.pages[url] : known.files[url]) : null;
  const before = await getItem(url);

  return saveSafely(() =>
    putItem({
      url,
      kind,
      hash: (kind === "page" ? entry?.hash : (hash ?? before?.hash)) ?? null,
      reason: reason === "renew" ? (before?.reason ?? "opened") : before?.reason === "opened" || reason === "opened" ? "opened" : "semester",
      semester: entry?.semester ?? semesterOf(url),
      savedAt: Date.now(),
    }),
  );
}

/* ---------- Pages ---------- */

const isWholePage = (response) => response.status === 200 && response.type === "basic" && (response.headers.get("content-type") ?? "").includes("text/html");

async function keepPage(request, response) {
  const cache = await caches.open(PAGES);
  const saved = await saveSafely(async () => cache.put(pageKey(request.url), await withoutRedirect(response)));

  return saved && remember(pagePath(request.url), "page", reasonOf(request));
}

async function savePage(request) {
  try {
    const response = await fetch(request);
    if (!isWholePage(response)) return notSaved(502);

    const copy = response.clone();
    return (await keepPage(request, copy)) ? response : notSaved(507);
  } catch {
    return notSaved(504);
  }
}

/** Pages opened with their saved copy: whether the site turned out to have a newer one (known once that is saved). */
const openedWithCopy = new Map();
/** Pages whose newer copy was just saved, and when: the page asks for it right away, and gets it from here, once. */
const justRenewed = new Map();
const RIGHT_AWAY = 5000;

/** The person opening NoteX at a page, not reloading it. (Without its last slash an address is a redirect, for the site to answer.) */
const isOpening = (request) =>
  request.mode === "navigate" && request.cache !== "no-cache" && request.cache !== "reload" && new URL(request.url).pathname.endsWith("/");

async function page(request, event) {
  if (isSaving(request)) return savePage(request);

  const cache = await caches.open(PAGES);
  const key = pageKey(request.url);
  const path = pagePath(request.url);

  if (request.mode !== "navigate" && !isPrefetch(request) && justRenewed.has(path)) {
    const renewed = Date.now() - justRenewed.get(path) < RIGHT_AWAY && (await cache.match(key));
    justRenewed.delete(path);
    if (renewed) return renewed;
  }

  let saving = null;
  const fromNetwork = fetch(request).then((response) => {
    if (!isPrefetch(request) && isWholePage(response)) event.waitUntil((saving = keepPage(request, response.clone())));
    return response;
  });

  // Keep the fresh copy coming even if a saved one is shown first.
  event.waitUntil(fromNetwork.catch(() => {}));

  // (Copies saved before 2026-12-26 may still be marked redirected.)
  const kept = await withoutRedirect(await cache.match(key));

  if (kept && isOpening(request)) {
    const shown = kept.clone();
    const differs = async () => {
      const response = await fromNetwork;
      if (!isWholePage(response)) return false;
      const [before, now] = await Promise.all([shown.text(), response.text()]);
      return before !== now && Boolean(await saving);
    };

    openedWithCopy.set(path, differs().catch(() => false));
    return kept;
  }

  if (!kept) {
    try {
      return await fromNetwork;
    } catch {
      return (await cache.match(pageKey(new URL("/offline/", request.url).href))) ?? Response.error();
    }
  }

  const slow = new Promise((resolve) => setTimeout(() => resolve(kept), PATIENCE));

  try {
    const first = await Promise.race([fromNetwork, slow]);
    // A server error is worse than yesterday's page; a redirect is an answer (the browser follows it, and asks here again).
    return first.ok || first.type === "opaqueredirect" || first === kept ? first : kept;
  } catch {
    return kept;
  }
}

/* ---------- The site's own files ---------- */

const pathsIn = async (cache) => (await cache.keys()).map((key) => new URL(key.url).pathname);

/** Saves what the site needs to open at all: its main pages, styles, scripts, fonts and icons. */
async function saveShell(paths, list) {
  const pages = await caches.open(PAGES);
  const files = await caches.open(FILES);

  await Promise.all(
    paths.map(async (path) => {
      try {
        const response = await withoutRedirect(await fetch(path));
        if (!response.ok) return;

        if (isPage(path)) {
          if (await saveSafely(() => pages.put(pageKey(new URL(path, self.location.origin).href), response))) {
            await remember(path, "page", "opened", { list });
          }
        } else {
          await saveSafely(() => files.put(path, response));
        }
      } catch {
        // Saved at the next check, or the next time it is used, instead.
      }
    }),
  );
}

async function forever(request, event) {
  const cache = await caches.open(FILES);
  // Their names say what they hold, so a saved copy always answers (whatever the server said it varies by).
  const kept = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
  if (kept) return kept;

  try {
    const response = await fetch(request);
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(saveSafely(() => cache.put(request, copy)));
    }
    return response;
  } catch (error) {
    // Offline, and this width of a picture was never saved: any saved width of it will do.
    const family = pictureFamily(new URL(request.url).pathname);

    if (family) {
      const sibling = (await cache.keys()).find((key) => new URL(key.url).pathname.startsWith(family));
      if (sibling) return cache.match(sibling, { ignoreVary: true });
    }

    throw error;
  }
}

/** The icons and the manifest: the network, or the copy saved on the first visit. */
async function shellFile(request) {
  try {
    return await fetch(request);
  } catch (error) {
    const kept = await (await caches.open(FILES)).match(request, { ignoreSearch: true, ignoreVary: true });
    if (kept) return kept;
    throw error;
  }
}

/* ---------- Slides, files and note PDFs ---------- */

const fileResponse = (data, type) =>
  new Response(data, { headers: { "Content-Type": type, "Content-Length": String(data.byteLength) } });

/** Saves a file once it has arrived whole. */
async function keepFile(path, response, reason) {
  const data = await response.arrayBuffer();
  const type = response.headers.get("content-type") ?? "application/octet-stream";
  const hash = await fingerprintOf(data);

  return (await saveSafely(() => putBlob({ url: path, data, type }))) && remember(path, "file", reason, { hash });
}

async function file(request, event) {
  const path = new URL(request.url).pathname;
  const reason = reasonOf(request);
  const [record, item] = await Promise.all([getBlob(path), getItem(path)]);

  if (record && !item?.stale) {
    if (reason === "opened" && item?.reason !== "opened") event.waitUntil(remember(path, "file", "opened"));
    return isSaving(request) ? new Response(null, { status: 204 }) : fileResponse(record.data, record.type);
  }

  try {
    // Checked with the site: the browser's own cache keeps files for a day (netlify.toml), changed or not.
    const response = await fetch(request, { cache: "no-cache" });
    // Only a whole file is saved: never a part of one (206).
    if (response.status !== 200) return isSaving(request) ? notSaved(502) : response;

    if (isSaving(request)) return (await keepFile(path, response, reason)) ? new Response(null, { status: 204 }) : notSaved(507);

    // The page gets the file as it arrives; a copy is saved once it is whole.
    event.waitUntil(keepFile(path, response.clone(), reason).catch(() => {}));
    return response;
  } catch {
    if (isSaving(request)) return notSaved(504);
    // Offline: an outdated copy is better than none, and the browser's own cache may still have one.
    if (record) return fileResponse(record.data, record.type);
    return fetch(request, { cache: "force-cache" }).catch(() => new Response("Needs a connection", { status: 504, headers: { "Content-Type": "text/plain" } }));
  }
}

/* ---------- The search index ---------- */

async function refreshLater(request, event) {
  const cache = await caches.open(SEARCH);
  const kept = await cache.match(request);

  const fresh = fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(saveSafely(() => cache.put(request, copy)));
    }
    return response;
  });

  if (kept) {
    event.waitUntil(fresh.catch(() => {}));
    return kept;
  }

  return fresh;
}

/* ---------- What the page can ask ---------- */

const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function saved() {
  const items = stillSaved(await allItems(), await pathsIn(await caches.open(PAGES)));
  return {
    pages: items.filter((item) => item.kind === "page").map((item) => item.url),
    files: items.filter((item) => item.kind === "file").map((item) => item.url),
  };
}

/**
 * Reads the latest list; deletes what left the site (and pictures and old
 * files nothing uses); saves the styles and scripts a change of the site gave
 * new names, before any page that needs them; reports what changed.
 */
async function sync() {
  const list = await freshList();
  const items = await allItems();
  const pages = await caches.open(PAGES);
  const plan = planSync(list, items, await pathsIn(pages));
  const files = await caches.open(FILES);
  const removed = new Set(plan.remove);

  for (const item of items) {
    if (removed.has(item.url)) {
      if (item.kind === "page") await pages.delete(new URL(item.url, self.location.origin).href);
      else await deleteBlob(item.url).catch(() => {});
      await deleteItem(item.url).catch(() => {});
    } else if (plan.stale.includes(item.url) && !item.stale) {
      await saveSafely(() => putItem({ ...item, stale: true }));
    }
  }

  const keptPages = items.filter((item) => item.kind === "page" && !removed.has(item.url));
  const html = await Promise.all(
    keptPages.map(async (item) => (await (await pages.match(new URL(item.url, self.location.origin).href))?.text()) ?? ""),
  );
  const keys = await files.keys();
  const pathOf = (key) => new URL(key.url).pathname;
  const code = Object.fromEntries(
    await Promise.all(
      keys.filter((key) => /\.(m?js|css)$/.test(pathOf(key))).map(async (key) => [pathOf(key), (await (await files.match(key, { ignoreVary: true }))?.text()) ?? ""]),
    ),
  );
  const doomed = new Set(assetsToDelete(keys.map(pathOf), list, html, code));

  for (const key of keys) {
    if (doomed.has(pathOf(key))) await files.delete(key, { ignoreVary: true });
  }

  await saveShell(missingShell(list, [...(await pathsIn(pages)), ...(await pathsIn(files))]), list);

  return { current: list.current, refresh: plan.refresh, stale: plan.stale };
}

/** What the current semester still needs; changed files count as needed. */
async function semester() {
  const list = (await storedList().catch(() => null)) ?? (await freshList().catch(() => null));
  if (!list) return { semester: null, todo: [], todoBytes: 0, total: 0, saved: 0 };

  const items = stillSaved(await allItems(), await pathsIn(await caches.open(PAGES)));
  const have = [...items.filter((item) => !item.stale).map((item) => item.url), ...(await pathsIn(await caches.open(FILES)))];

  return { semester: list.current, ...semesterTodo(list, have) };
}

/** Whether the site has a newer copy than the one a page was opened with. Waits for the site's answer. */
async function newer(path) {
  const differs = (await openedWithCopy.get(path)) ?? false;
  openedWithCopy.delete(path);
  if (differs) justRenewed.set(path, Date.now());
  return { newer: differs };
}

async function internal(path, asked) {
  try {
    if (path === "/__notex/newer") return json(await newer(asked.get("page")));
    if (path === "/__notex/saved") return json(await saved());
    if (path === "/__notex/sync") return json(await sync());
    if (path === "/__notex/semester") return json(await semester());
    return json(null, 404);
  } catch {
    // Offline (no list to read), or storage refused: the page carries on without.
    return json(null, 503);
  }
}

/* ---------- Installing and starting ---------- */

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      let list = null;
      try {
        list = await freshList();
      } catch {
        // No list yet: the main pages alone.
      }

      await saveShell(list?.shell ?? MAIN_PAGES, list);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith("notex-") && !KEEP.includes(name)).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

const SHELL_FILES = new Set(["/site.webmanifest", "/favicon.svg", "/icon-192.png", "/apple-touch-icon.png"]);

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const path = url.pathname;

  if (path.startsWith("/__notex/")) return event.respondWith(internal(path, url.searchParams));
  // Netlify's own files (its badge script lives at /.netlify/scripts/…), the worker itself and the list are none of ours.
  if (path.startsWith("/.netlify/") || path === "/sw.js" || path === "/sw-core.js" || path === "/offline.json") return;
  if (path.startsWith("/_astro/")) return event.respondWith(forever(request, event));
  if (path.startsWith("/pagefind/")) return event.respondWith(refreshLater(request, event));
  if (path.startsWith("/materials/") || path.startsWith("/pdf/")) return event.respondWith(file(request, event));
  if (SHELL_FILES.has(path)) return event.respondWith(shellFile(request));

  // A page: the browser opening it, or the site's router fetching it. Never a
  // script, style or picture that happens to have no extension (answering
  // one of those with a page is what the browser then refuses to run).
  const fetchedPage = request.destination === "" && isPage(path);
  if (request.mode === "navigate" || fetchedPage) event.respondWith(page(request, event));
});
