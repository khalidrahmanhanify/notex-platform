/*
 * NoteX's service worker: the site, kept on the device, for slow and missing
 * connections.
 *
 * - Pages: asked of the network first, so they are up to date whenever it
 *   answers. If it hasn't answered within a few seconds and the page was
 *   opened before, the copy kept here is shown at once (and the fresh one is
 *   kept for next time when it arrives). With no connection at all, kept
 *   pages still open; others get the offline page.
 * - The site's own files (/_astro/…: styles, scripts, fonts, pictures) have
 *   their contents in their names, so they never change: kept on first use
 *   and never asked for again.
 * - The search index: shown from here, refreshed in the background.
 * - Slides and PDFs are left to the browser's own cache (they are large, and
 *   keeping them all would fill a phone).
 *
 * Registered by Base.astro, on the published site only.
 */

const VERSION = "v1";
const PAGES = `notex-pages-${VERSION}`;
const FILES = `notex-files-${VERSION}`;
const SEARCH = `notex-search-${VERSION}`;
const KEEP = [PAGES, FILES, SEARCH];

/** How long a page may take before a kept copy is shown instead. */
const PATIENCE = 3500;
/** How many pages are kept (the oldest go first). */
const MAX_PAGES = 120;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then((cache) => cache.addAll(["/", "/offline/"]))
      .catch(() => {})
      .then(() => self.skipWaiting()),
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

/** A page of the site, not a file: no extension on the last part of its path. */
const isPage = (url) => !/\.[a-z0-9]{1,5}$/i.test(url.pathname);

async function trimPages() {
  const cache = await caches.open(PAGES);
  const keys = await cache.keys();
  const extra = keys.length - MAX_PAGES;

  for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
}

/** The same page whatever the address ends with: "/a/b" and "/a/b/" are one. */
const pageKey = (url) => {
  const clean = new URL(url);
  clean.hash = "";
  clean.search = "";
  if (!clean.pathname.endsWith("/")) clean.pathname += "/";
  return clean.href;
};

async function page(request, event) {
  const cache = await caches.open(PAGES);
  const key = pageKey(request.url);

  const fromNetwork = fetch(request).then((response) => {
    if (response.ok && response.type === "basic" && (response.headers.get("content-type") ?? "").includes("text/html")) {
      const copy = response.clone();
      event.waitUntil(cache.put(key, copy).then(trimPages));
    }
    return response;
  });

  // Keep the fresh copy coming even if a kept one is shown first.
  event.waitUntil(fromNetwork.catch(() => {}));

  const kept = await cache.match(key);

  if (!kept) {
    try {
      return await fromNetwork;
    } catch {
      return (await cache.match(pageKey(new URL("/offline/", request.url)))) ?? Response.error();
    }
  }

  const slow = new Promise((resolve) => setTimeout(() => resolve(kept), PATIENCE));

  try {
    const first = await Promise.race([fromNetwork, slow]);
    // A server error is worse than yesterday's page.
    return first.ok || first === kept ? first : kept;
  } catch {
    return kept;
  }
}

async function forever(request, event) {
  const cache = await caches.open(FILES);
  const kept = await cache.match(request);
  if (kept) return kept;

  const response = await fetch(request);
  if (response.ok) event.waitUntil(cache.put(request, response.clone()));
  return response;
}

async function refreshLater(request, event) {
  const cache = await caches.open(SEARCH);
  const kept = await cache.match(request);

  const fresh = fetch(request).then((response) => {
    if (response.ok) event.waitUntil(cache.put(request, response.clone()));
    return response;
  });

  if (kept) {
    event.waitUntil(fresh.catch(() => {}));
    return kept;
  }

  return fresh;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_astro/")) return event.respondWith(forever(request, event));
  if (url.pathname.startsWith("/pagefind/")) return event.respondWith(refreshLater(request, event));
  if (url.pathname.startsWith("/materials/") || url.pathname.startsWith("/pdf/")) return;
  // Netlify's own files (its badge script lives at /.netlify/scripts/…) are none of ours.
  if (url.pathname.startsWith("/.netlify/") || url.pathname === "/sw.js") return;

  // A page: the browser opening it, or the site's router fetching it. Never a
  // script, style or picture that happens to have no extension (answering
  // one of those with a page is what the browser then refuses to run).
  const fetchedPage = request.destination === "" && isPage(url);
  if (request.mode === "navigate" || fetchedPage) event.respondWith(page(request, event));
});
