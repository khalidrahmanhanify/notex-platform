/*
 * The offline app's rules, kept apart from the service worker (sw.js) so
 * they can be tested on their own (tests/sw-core.test.ts). Plain functions
 * over the list the build writes (scripts/build/offline-list.ts) and the
 * worker's own records of what it saved; no storage, no network.
 *
 * A saved item: { url, kind: "page" | "file", hash, reason: "opened" |
 * "semester", semester }. `url` is the address's path ("/a/b/" for a page).
 */

(function (scope) {
  /** A page's path, the same with or without its trailing slash, hash or query. */
  function pagePath(href) {
    const url = new URL(href);
    return url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`;
  }

  /** The key a page is kept under: its address without hash or query, ending in "/". */
  function pageKey(href) {
    return new URL(pagePath(href), href).href;
  }

  /** A page of the site, not a file: no extension on the last part of its path (".webmanifest" included). */
  function isPage(pathname) {
    return !/\.[a-z0-9]{1,12}$/i.test(pathname);
  }

  /** A picture's widths share everything up to the last "_" (Astro names them name.hash_variant.ext). */
  function pictureFamily(path) {
    if (!path.startsWith("/_astro/") || !/\.(webp|avif|png|jpe?g|gif|svg)$/i.test(path)) return null;
    const cut = path.lastIndexOf("_");
    return cut > "/_astro/".length ? path.slice(0, cut + 1) : null;
  }

  /**
   * After a new list arrives: what to delete (gone from the site, or saved
   * only for a semester that is no longer current), which pages to fetch
   * again (changed, saved before any list was known, or recorded but no
   * longer among `keptPages`, the pages whose copy is there), and which files
   * are stale (changed; fetched again on Wi-Fi or when next opened).
   */
  function planSync(list, saved, keptPages = saved.map((item) => item.url)) {
    const kept = new Set(keptPages);
    const remove = [];
    const refresh = [];
    const stale = [];

    for (const item of saved) {
      const entry = item.kind === "page" ? list.pages[item.url] : list.files[item.url];

      if (!entry || (item.reason === "semester" && entry.semester !== list.current)) {
        remove.push(item.url);
      } else if (entry.hash !== item.hash || (item.kind === "page" && !kept.has(item.url))) {
        (item.kind === "page" ? refresh : stale).push(item.url);
      }
    }

    return { remove, refresh, stale };
  }

  /** The records whose copy is really there: a page's is in the page store, which a new version of the app empties; a file's is beside its record. */
  function stillSaved(items, keptPages) {
    const kept = new Set(keptPages);
    return items.filter((item) => item.kind !== "page" || kept.has(item.url));
  }

  /** The fingerprint the build gives these bytes (scripts/build/offline-list.ts): the first 16 hex digits of their SHA-256. */
  async function fingerprintOf(bytes) {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return [...digest.slice(0, 8)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  /** Every /_astro/ address a page's HTML, or a style, names. */
  function assetsNamedIn(text) {
    return text.match(/\/_astro\/[^"'`\s),]+/g) ?? [];
  }

  /** Every /_astro/ address a script or style loads: named in full, or beside it ("./name.js"). */
  function assetsLoadedBy(code) {
    return [...assetsNamedIn(code), ...[...code.matchAll(/["'`]\.\/([^"'`\s]+)["'`]/g)].map(([, name]) => `/_astro/${name}`)];
  }

  /**
   * Which kept /_astro/ files can go. Never one a saved page still names
   * (a page saved before a change of look still needs its old styles
   * offline), nor one that a kept script or style loads in turn (`code`: the
   * kept scripts' and styles' text, by path). Otherwise: a file no longer in
   * the site, or a picture no saved page shows (and not in the shell).
   */
  function assetsToDelete(cached, list, savedPageHtml, code = {}) {
    const named = new Set(savedPageHtml.flatMap(assetsNamedIn));
    const built = new Set(list.assets);
    const shell = new Set(list.shell);

    const isNeeded = (path) => !path.startsWith("/_astro/") || named.has(path) || shell.has(path) || (built.has(path) && pictureFamily(path) === null);
    const needed = new Set(cached.filter(isNeeded));

    // (A Set's loop also visits what is added on the way.)
    for (const path of needed) for (const loaded of assetsLoadedBy(code[path] ?? "")) needed.add(loaded);

    return cached.filter((path) => !needed.has(path));
  }

  /** What the site needs to open at all and isn't saved (after the site changed, its styles and scripts have new names). */
  function missingShell(list, savedPaths) {
    const saved = new Set(savedPaths);
    return list.shell.filter((path) => !saved.has(path));
  }

  /**
   * What the current semester still needs saved, in the order to fetch it:
   * its pages, then the files PDFs and formulas need, then its slides, files
   * and the usual version of each note's PDF. `savedUrls` holds the saved
   * pages' and files' paths and the kept /_astro/ paths. A page is saved once
   * every picture it shows is too, at any width.
   */
  function semesterTodo(list, savedUrls) {
    const saved = new Set(savedUrls);
    const wanted = [
      ...Object.entries(list.pages).filter(([, page]) => list.current && page.semester === list.current).map(([url, page]) => [url, page.bytes]),
      ...list.extras.map((url) => [url, 0]),
      ...Object.entries(list.files).filter(([, file]) => list.current && file.semester === list.current && file.main).map(([url, file]) => [url, file.bytes]),
    ];
    const isSaved = (url) => saved.has(url) && (list.pages[url]?.pictures ?? []).every((widths) => widths.some((width) => saved.has(width)));
    const todo = wanted.filter(([url]) => !isSaved(url));

    return {
      todo: todo.map(([url]) => url),
      todoBytes: todo.reduce((sum, [, bytes]) => sum + bytes, 0),
      total: wanted.length,
      saved: wanted.length - todo.length,
    };
  }

  /**
   * The same answer without the mark that it came through a redirect. The
   * browser refuses to open a page with a redirected answer, and a note's
   * address without its last "/" is one on Netlify.
   */
  async function withoutRedirect(response) {
    if (!response?.redirected) return response;

    const { status, statusText, headers } = response;
    return new Response(await response.blob(), { status, statusText, headers });
  }

  /** Runs a write; a full phone or a refused write is reported, never thrown. */
  async function saveSafely(store) {
    try {
      await store();
      return true;
    } catch {
      return false;
    }
  }

  scope.NotexCore = { pagePath, pageKey, isPage, pictureFamily, planSync, stillSaved, fingerprintOf, assetsToDelete, missingShell, semesterTodo, withoutRedirect, saveSafely };
})(self);
