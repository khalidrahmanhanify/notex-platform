# Offline app, PDF viewer and Notion-style note PDFs: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** NoteX installs as an app on iPhone and Android, opens and shows saved notes, pictures and PDFs with no connection, keeps saved copies in step with the site, opens PDFs in its own viewer, and offers Notion-quality note PDFs in A4/A5 × Normal/Large.

**Architecture:** The build writes `/offline.json` (every page, picture and file with a fingerprint and a semester). The service worker owns all storage: Cache Storage for pages and `/_astro/` files, IndexedDB for PDFs (blobs) and for every saved item's metadata (fingerprint, why it was saved, semester); it answers three internal addresses (`/__notex/saved`, `/__notex/sync`, `/__notex/semester`). Page-side modules drive everything that needs a living page: the semester download queue, saving a note's pictures, marking unsaved rows offline, the install button, the PDF viewer (PDF.js) and the PDF export dialog. Note PDFs stay made at build time by Playwright, now in four versions with a new print layout.

**Tech Stack:** Astro 7 (plain `<script>` modules, no React), Tailwind 4, hand-written service worker (classic script), IndexedDB, Cache Storage, `pdfjs-dist`, `playwright-core`, Node 24 `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-21-offline-app-design.md` (read it whole first: "What the owner decided", "After the review", "The note PDFs, redone").

## Global Constraints

- Public addresses never change (`/semesters/…`, `/materials/…`, today's A4 note PDF `/pdf/<semester>/<subject>/<lecture>.pdf`).
- "Current semester" = `status: "active"`, else the last by `order` (same rule as `library.current` in `apps/web/src/lib/library.ts`).
- Background downloads only in the installed app, only when `navigator.connection.type` is `"wifi"` or `"ethernet"` and `saveData` is off; unknown counts as mobile data.
- On mobile data only what is opened is saved; a note's PDF on mobile data only when "Download PDF" is used; on Wi‑Fi opening a note also saves its A4/Normal PDF.
- Saved items carry `reason: "opened" | "semester"`; `opened` wins when both apply.
- Copy, exactly: "Install app" (button label/tooltip), "Download for offline · <size>", "Saving for offline… <n> of <total>", "Stop", "Saved for offline", "Needs a connection", "PDFs are made when the site is built.", "Page size", "Text size", "A4", "A5", "Normal", "Large", "Cancel", "Download".
- Note PDFs: nothing at the top of a page; only the page number (the number alone) at the bottom, right for `ltr` notes, left for `rtl` notes.
- Simplicity rules from CLAUDE.md: violet only for what is chosen or pressed, `.btn`/`.icon-btn`/`.badge` from `ui.css`, `text-meta`/`text-body` sizes, 4px grid, no looping motion, all motion off under reduced motion.
- No new runtime dependency other than `pdfjs-dist`.
- Never push or deploy (CLAUDE.md rule 5). Commit locally per task.
- Before claiming done: `corepack pnpm validate:content && corepack pnpm test`, and `corepack pnpm build:web` for anything touching the build.

## Review Focus

1. **A saved page whose styles left the build** (a deploy renamed `/_astro/*.css`): offline it must still open styled. Old `/_astro/` files are deleted only when no saved page's HTML names them. Test in Task 5.
2. **Phone storage full** (`QuotaExceededError` on any put): the page or file is still answered from the network, nothing throws, and the semester download stops with its line back to the button. Every `cache.put`/IDB write is wrapped. Test in Task 5 (`saveSafely` returns false on a rejecting store).
3. **The site is republished during a semester download** (an address in the queue now 404s): it is skipped and counted, the queue never loops, and the rest continues. Test in Task 8 (`runQueue` with a failing item).
4. **Offline, a row whose page or file isn't saved is pressed:** nothing loads and nothing breaks; the row already says "Needs a connection". Pages reached another way still get `/offline/`. Checked by hand in Task 10.
5. **A Dari note's PDF:** title, meta line and lists run right to left, the page number sits bottom left, formulas stay left to right. Checked by rendering a PDF to PNG in Task 1.

---

### Task 1: Note PDFs in four versions with the new look

**Files:**
- Create: `packages/content-schema/src/pdf.ts`
- Modify: `packages/content-schema/package.json` (export `"./pdf": "./src/pdf.ts"`)
- Modify: `scripts/build/pdfs.ts`
- Modify: `apps/web/src/styles/global.css` (print section), `packages/design-tokens/prose.css` (print block)
- Modify: `apps/web/src/pages/semesters/[semester]/[subject]/[note].astro` (header gets `data-direction={direction}`)
- Test: `tests/pdf-variants.test.ts`

**Interfaces:**
- Produces (`@notex/content-schema/pdf`):
  - `type PageSize = "a4" | "a5"`, `type TextSize = "normal" | "large"`
  - `PDF_VARIANTS: ReadonlyArray<{ size: PageSize; text: TextSize }>` — order: a4/normal, a4/large, a5/normal, a5/large
  - `pdfVariantHref(base: string, size: PageSize, text: TextSize): string` — `base` is `/pdf/<semester>/<subject>/<lecture>`
  - `pdfVariantFileName(baseName: string, size: PageSize, text: TextSize): string` — `baseName` is today's `pdfFileName(...)` without `.pdf`
- `pdfs.ts` marks a page `data-pdf="ready"` only when all four files exist.

- [ ] **Step 1: Write the failing test** `tests/pdf-variants.test.ts`

```ts
test("the A4, normal-text PDF keeps today's address; the others sit beside it", () => {
  const base = "/pdf/semester-4/web-technologies/lecture-1";
  assert.equal(pdfVariantHref(base, "a4", "normal"), `${base}.pdf`);
  assert.equal(pdfVariantHref(base, "a4", "large"), `${base}.a4-large.pdf`);
  assert.equal(pdfVariantHref(base, "a5", "normal"), `${base}.a5.pdf`);
  assert.equal(pdfVariantHref(base, "a5", "large"), `${base}.a5-large.pdf`);
  assert.equal(PDF_VARIANTS.length, 4);
  assert.deepEqual(PDF_VARIANTS[0], { size: "a4", text: "normal" });
});

test("a PDF's file name says which version it is, except the usual one", () => {
  const name = "Web Technologies - Lecture 1 - HTML";
  assert.equal(pdfVariantFileName(name, "a4", "normal"), `${name}.pdf`);
  assert.equal(pdfVariantFileName(name, "a5", "large"), `${name} (A5, large text).pdf`);
  assert.equal(pdfVariantFileName(name, "a4", "large"), `${name} (large text).pdf`);
  assert.equal(pdfVariantFileName(name, "a5", "normal"), `${name} (A5).pdf`);
});
```

- [ ] **Step 2: Run it:** `node --test tests/pdf-variants.test.ts` → FAIL (module not found).
- [ ] **Step 3: Implement `pdf.ts`** and the package export.
- [ ] **Step 4: Run it:** → PASS.
- [ ] **Step 5: Rework `pdfs.ts`.** Bump `LAYOUT_VERSION` to `"2"`. Each note page yields four jobs (one per `PDF_VARIANTS` entry); the cache key adds `size` and `text`. Before `page.pdf`, set `document.documentElement.dataset.pdfSize` / `.pdfText`, and read the note's direction from `article.prose`'s `dir`. `page.pdf` options: `format: "A4" | "A5"`, `printBackground: true`, `displayHeaderFooter: true`, `headerTemplate: "<span></span>"`, footer = the page number only (`<span class="pageNumber"></span>`, 9px, `#9b9a97`, Latin system font, `text-align: right` for ltr / `left` for rtl, horizontal padding equal to the side margin). Margins: A4 `{ top: "20mm", bottom: "18mm", left: "18mm", right: "18mm" }`; A5 `{ top: "14mm", bottom: "14mm", left: "13mm", right: "13mm" }`. Remove `margins()` (no "NoteX", no subject, no address). Outputs go to `dist` + `pdfVariantHref(...)`.
- [ ] **Step 6: The print layout** (global.css "PRINT, AND EACH NOTE'S PDF" + prose.css print block). Notion-like: `--pdf-text` = 11pt (a4/normal), 13pt (a4/large), 9.5pt (a5/normal), 11.5pt (a5/large) via `:root[data-pdf-size][data-pdf-text]` (default 11pt for paper printing); `.prose` uses it with line-height 1.6; `.page-title` `calc(var(--pdf-text) * 2.2)`, weight 600, `width: auto`; the `.print-only` meta line `calc(var(--pdf-text) * 0.82)` grey; no border under the note header or under headings; headings `break-after: avoid`; code blocks `#f7f6f3`, no border; callouts a soft tint of their kind, no border line; tables `#e9e9e7` lines; `hr` lighter with 1.5em margins; pictures `max-height: 45vh; width: auto; max-width: 100%; border: 0`. `[data-direction="rtl"]` (the note header) gets `direction: rtl; text-align: right` in print only. Drop `@page { size: A4 }` (keep a margin for people printing by hand).
- [ ] **Step 7: Build and look.** `corepack pnpm build:web`; then render page 1 of `dist/pdf/semester-4/operating-system-concepts/lecture-1{,.a5-large}.pdf` and `dist/pdf/semester-3/ethical-system-of-islam/lecture-1.pdf` to PNG (`python -I` with `pypdfium2`, into the scratchpad) and check: no text at the top, number alone bottom right (bottom left for the Dari note), Dari title on the right, page 1 of OS lecture 1 no longer half empty, A5/large visibly larger text.
- [ ] **Step 8:** `corepack pnpm test` → PASS. Commit (`pdf.ts`, package.json, pdfs.ts, both CSS files, `[note].astro`, the test).

### Task 2: The "Download PDF" dialog

**Files:**
- Create: `apps/web/src/components/PdfExport.astro`, `apps/web/src/lib/save-file.ts`
- Modify: `apps/web/src/pages/semesters/[semester]/[subject]/[note].astro` (replace the `<a data-pdf>` and its click branch with `<PdfExport …/>`)

**Interfaces:**
- Consumes: `pdfVariantHref`, `pdfVariantFileName` (Task 1); `pdfHref`, `pdfFileName` (library.ts).
- Produces: `saveBlob(blob: Blob, fileName: string): void` and `fetchWithProgress(url: string, onProgress: (fraction: number | null) => void, signal?: AbortSignal): Promise<Blob>` in `save-file.ts` (Task 7 reuses both).
- The button keeps `data-pdf="pending"` (pdfs.ts flips it) and gets `data-pdf-base` (href without `.pdf`) and `data-pdf-name` (file name without `.pdf`).

- [ ] **Step 1:** Build `PdfExport.astro`: the same `.btn` "Download PDF" as today plus a `<dialog>` (site style, `.card`-like, max-width 360px): two radio groups shown as segmented buttons — "Page size" (A4 · A5) and "Text size" (Normal · Large) — then "Cancel" and "Download" (`.btn-primary`). Last choice kept in `localStorage["notex-pdf"]` as `"a4|normal"`.
- [ ] **Step 2:** Behaviour (delegated listener, survives the ClientRouter): Download with `data-pdf="pending"` shows "PDFs are made when the site is built." inside the dialog and downloads nothing. Otherwise `fetchWithProgress` the chosen variant (through the service worker, which saves it), show the percentage on the Download button, then `saveBlob` with `pdfVariantFileName`, then close. A failed fetch shows "Couldn't download. Check the connection and try again." Closing aborts. `window.print()` is no longer called anywhere.
- [ ] **Step 3: Check by hand** at `http://localhost:4321` (dev: the pending message) and on the built site (`preview:web`, `http://127.0.0.1:4321`): all four choices download files with the right names; light and dark; phone width (the dialog fits 375px).
- [ ] **Step 4:** `corepack pnpm test`; commit.

### Task 3: The 11 outside pictures into the library

**Files:**
- Modify: `content/resources/semester-4/database-administration/Lecture-10.md`, `Lecture-11.md`, `content/resources/semester-4/ideological-studies/Lecture-10.md`, `content/resources/semester-4/religions-and-sects/Lecture-10.md`
- Create: the downloaded pictures in each subject's `images/` folder, named `lecture-<n>-<k>.<ext>` (`k` = 1, 2, … in order of appearance; extension from the response's content type).

- [ ] **Step 1:** With a one-off script in the scratchpad (not committed), download each `https://images.openai.com/…` picture and replace its URL in the note with `./images/<file>`, keeping the alt text. Nothing else in the files changes.
- [ ] **Step 2:** `grep -rn "images.openai.com" content` → no matches. `corepack pnpm validate:content && corepack pnpm test` → PASS (the editor round trip covers these notes).
- [ ] **Step 3:** Commit the four notes and the pictures together ("Copy the notes' outside pictures into the library").

### Task 4: The list of everything (`/offline.json`)

**Files:**
- Create: `scripts/build/offline-list.ts`
- Modify: `scripts/build/astro.ts` (run it after the PDFs, also when `NOTEX_SKIP_PDF=1`; a failure is logged, never fatal)
- Modify: `netlify.toml` (`/offline.json` and `/sw-core.js`: `Cache-Control = "no-cache"`)
- Test: `tests/offline-list.test.ts`

**Interfaces:**
- Produces, exported from `offline-list.ts` (the CLI part runs only under `import.meta.main`, reading `apps/web/dist` and `loadLibrary(ROOT)`):

```ts
export interface BuiltFile { path: string; bytes: Uint8Array } // served path: pages as "/a/b/", files as "/x/y.ext"
export interface OfflinePage { hash: string; bytes: number; semester: string | null; pictures: string[][]; pdf: string | null }
export interface OfflineFile { hash: string; bytes: number; semester: string | null; kind: "material" | "pdf"; main: boolean }
export interface OfflineList {
  version: string; current: string | null;
  shell: string[]; extras: string[]; assets: string[];
  pages: Record<string, OfflinePage>; files: Record<string, OfflineFile>;
}
export function makeOfflineList(files: BuiltFile[], current: string | null): OfflineList
```

- Rules: `hash` = first 16 hex of sha256 of the bytes; `version` = the same over the JSON of everything else. Pages = every `index.html` (not `404.html`), keyed with a trailing slash. A page's or file's `semester` is the segment after `/semesters/`, `/materials/` or `/pdf/` (null for others). `pictures` = each `/_astro/` image the page's HTML names (in `src` or `srcset`), grouped by family (path up to and including the last `_`), each group ordered by its `srcset` width. `pdf` = the note's A4/Normal PDF if it exists. `bytes` of a page = its HTML + per picture group the file closest to 1080w. Files: `/materials/**` (`kind: "material"`, `main: true`) and `/pdf/**` (`kind: "pdf"`, `main` only for the A4/Normal name). `shell` = `/`, `/semesters/`, `/subjects/`, `/about/`, `/offline/`, `/site.webmanifest`, `/favicon.svg`, `/icon-192.png`, `/apple-touch-icon.png`, every `/_astro/*.css` and `*.js` not in `extras`, and the woff2 fonts matching `/^\/_astro\/(inter|jetbrains-mono|vazirmatn)-(latin|latin-ext|arabic)-wght-normal\.[\w-]+\.woff2$/`. `extras` = PDF.js files (`/^\/_astro\/pdf(\.worker(\.min)?)?\.[\w-]+\.m?js$/`) and `KaTeX_*.woff2`. `assets` = every `/_astro/` path.

- [ ] **Step 1: Write the failing tests** (synthetic `BuiltFile`s, no real build):
  - `"pages and files are fingerprinted and a change of bytes changes the fingerprint"`
  - `"a page's semester comes from its address"` (`/semesters/semester-4/web-technologies/lecture-1/` → `semester-4`; `/about/` → `null`)
  - `"a note's pictures are grouped by picture, smallest width first"` (one `<img>` with a 480w/768w/1080w `srcset` → one group of three, in that order)
  - `"only the A4, normal-text note PDF counts as the main one"`
  - `"with no PDFs built, nothing mentions /pdf/"` (`pages[x].pdf === null`, no `/pdf/` keys)
  - `"the shell has the main pages, the styles and the Latin and Arabic fonts, not PDF.js or KaTeX"`
- [ ] **Step 2:** `node --test tests/offline-list.test.ts` → FAIL.
- [ ] **Step 3:** Implement `makeOfflineList` and the CLI (writes `apps/web/dist/offline.json`, logs `[offline] <pages> pages, <files> files, current: <semester>`).
- [ ] **Step 4:** Tests → PASS. `NOTEX_SKIP_PDF=1 corepack pnpm build:web` → `dist/offline.json` exists, `current` is `semester-4`.
- [ ] **Step 5:** Commit.

### Task 5: The service worker, rebuilt

**Files:**
- Create: `apps/web/public/sw-core.js` (pure functions on `self.NotexCore`, no browser APIs)
- Modify: `apps/web/public/sw.js` (`importScripts("/sw-core.js")`; `VERSION = "v2"`)
- Test: `tests/sw-core.test.ts` (loads `sw-core.js` with `vm.runInNewContext(code, { self: {} })`)

**Interfaces:**
- `NotexCore`: `pageKey(href: string): string`; `isPage(pathname: string): boolean`; `pictureFamily(path: string): string | null`; `planSync(list, saved: SavedItem[]): { remove: string[]; refresh: string[]; stale: string[] }`; `assetsToDelete(cached: string[], list, savedPageHtml: string[]): string[]`; `semesterTodo(list, savedUrls: string[]): { todo: string[]; todoBytes: number; total: number; saved: number }`; `saveSafely(store: () => Promise<unknown>): Promise<boolean>`.
- `SavedItem = { url: string; kind: "page" | "file"; hash: string | null; reason: "opened" | "semester"; semester: string | null }`
- Storage: caches `notex-pages-v2` (pages by `pageKey`), `notex-files-v2` (`/_astro/` and shell files), `notex-search-v2`, `notex-list-v2` (last `/offline.json`); IndexedDB `notex` v1, stores `items` (keyPath `url`, `SavedItem` + `savedAt`) and `blobs` (keyPath `url`, `{ url, blob, type }`).
- Internal addresses (only answered when the worker controls the page): `GET /__notex/saved` → `{ pages: string[], files: string[] }`; `GET /__notex/sync` → `{ current: string | null, refresh: string[], stale: string[] }` (fetches `/offline.json` with `cache: "no-store"`, stores it, deletes `remove`, deletes `assetsToDelete`, marks `stale` items); `GET /__notex/semester` → `semesterTodo(...)` plus `semester`.
- Request header `X-NoteX-Save: semester` marks a save made by the semester download; anything else saves as `opened` (an `opened` item is never downgraded).

- [ ] **Step 1: Write the failing tests:**
  - `"a page is the same page with or without its trailing slash, hash or query"`
  - `"pictures of one image at different widths share a family"` (`/_astro/a.BKQ_10W19D.webp` and `/_astro/a.BKQ_ipPcp.webp` → `/_astro/a.BKQ_`; `/_astro/Base.Cat68.css` → `null`)
  - `"what left the site is removed, what changed is refreshed or marked stale"` (page with other hash → `refresh`; file with other hash → `stale`; url not in list → `remove`; `hash: null` page → `refresh`)
  - `"what was saved only for a semester that is no longer current is removed, what was opened stays"`
  - `"an asset still named by a saved page is kept even after it leaves the build"` (Review Focus 1)
  - `"old assets nothing names any more are deleted"`
  - `"the semester's todo lists its pages first, then extras, then files, and leaves out what is saved"` (only `main` files; bytes summed)
  - `"a store that fails reports false instead of throwing"` (`saveSafely(() => Promise.reject(new DOMException("", "QuotaExceededError")))` → `false`; Review Focus 2)
- [ ] **Step 2:** `node --test tests/sw-core.test.ts` → FAIL.
- [ ] **Step 3:** Implement `sw-core.js`.
- [ ] **Step 4:** Tests → PASS.
- [ ] **Step 5:** Rewrite `sw.js` on top of it. Keep today's page rule (network first, kept copy after 3.5 s or offline, `/offline/` for unknown pages, never `/.netlify/*`, only real page requests) without `MAX_PAGES`. Install: fetch the list, save `shell` (fallback: the five main pages), `skipWaiting`. Activate: drop other `notex-*` caches, `clients.claim()`. `/_astro/`: cache first; on a miss with no network, answer from any saved file of the same `pictureFamily`. `/materials/` and `/pdf/` (fetches and navigations): from `blobs` if saved and not stale; else network, then save the blob and item; offline and unsaved → 504. Pages save their item with the hash from the stored list (`null` if no list yet). Every write goes through `saveSafely`.
- [ ] **Step 6:** `corepack pnpm test` → PASS. Commit.

### Task 6: Page side: registering, renewing, saving pictures, offline rows

**Files:**
- Create: `apps/web/src/lib/offline/connection.ts`, `apps/web/src/lib/offline/bridge.ts`, `apps/web/src/lib/offline/page.ts`
- Modify: `apps/web/src/layouts/Base.astro` (import `page.ts` in its script; add `apple-mobile-web-app-capable`, `mobile-web-app-capable`, `apple-mobile-web-app-title` "NoteX"), `apps/web/src/components/NoteRow.astro` and the file rows in `[subject]/index.astro` (`data-offline-meta` on the second line), `packages/design-tokens/ui.css` (`[data-offline="missing"]`: `opacity: .5`)

**Interfaces:**
- `connection.ts`: `type Net = "offline" | "wifi" | "cellular" | "unknown"`; `network(): Net`; `isInstalled(): boolean`; `onNetworkChange(callback: () => void): void`. Testing overrides: `localStorage["notex-net"]` (a `Net`), `localStorage["notex-installed"] = "1"`.
- `bridge.ts`: `controlled(): boolean`; `saved(): Promise<{ pages: string[]; files: string[] }>`; `sync(): Promise<{ current: string | null; refresh: string[]; stale: string[] } | null>`; `semester(): Promise<SemesterState | null>` where `SemesterState = { semester: string | null; todo: string[]; todoBytes: number; total: number; saved: number }`; `save(url: string, reason: "opened" | "semester"): Promise<Response | null>`. All return empty/null when the worker doesn't control the page.
- `page.ts` (runs on every page load and `astro:after-swap`): once per app opening (`sessionStorage["notex-synced"]`) calls `sync()`, and in the installed app asks `navigator.storage.persist()`; in the installed app re-saves `refresh` pages (any connection) and, on Wi‑Fi, `stale` files; after the page has loaded and gone idle, switches the page's `img[loading="lazy"]` to eager (so all its pictures are saved); on a note page on Wi‑Fi, `save()`s its A4/Normal PDF; when `network() === "offline"`, marks every same-origin `a.row`/`a.card` whose page or file isn't in `saved()` with `data-offline="missing"`, swaps its `[data-offline-meta]` text to "Needs a connection", and stops presses on it; unmarks when back online.

- [ ] **Step 1:** Implement the three modules and the markup hooks.
- [ ] **Step 2: Check by hand** on the built site (`preview:web`, `http://127.0.0.1:4321`, worker active): open a note without scrolling → its lower pictures are in `notex-files-v2`; `localStorage["notex-net"]="offline"` on a subject page → unopened notes dimmed with "Needs a connection" and can't be pressed; stop the preview server and reload an opened note → it shows styled, with pictures.
- [ ] **Step 3:** `corepack pnpm test`; commit.

### Task 7: The PDF viewer for slides and files

**Files:**
- Create: `apps/web/src/components/PdfViewer.astro`, `apps/web/src/lib/pdf-viewer.ts`
- Modify: `apps/web/package.json` (`corepack pnpm --filter @notex/web add pdfjs-dist`), `apps/web/src/pages/semesters/[semester]/[subject]/index.astro` (PDF rows get `data-pdf-open`, `data-title`, `data-file-name`; include `<PdfViewer />`)

**Interfaces:**
- Consumes: `fetchWithProgress`, `saveBlob` (Task 2).
- Produces: `openPdf(url: string, title: string, fileName: string): Promise<void>` in `pdf-viewer.ts`. PDF.js is imported dynamically on first use; the worker via `new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url)` so its file name matches Task 4's `extras` pattern.

- [ ] **Step 1:** `PdfViewer.astro`: a full-screen `<dialog>`: a top bar with Close (icon button, left), the title (truncated, `dir="auto"`), the page count ("12 pages"), zoom − / +, Download (`.btn`); below, the pages stacked, fitted to the width, each drawn only when near the screen (IntersectionObserver), at `devicePixelRatio`. While loading: "Loading… 42%". On failure: "Couldn't open this file." with Download. Escape and the browser's back gesture close it (`history.pushState` when opened, `popstate` closes).
- [ ] **Step 2:** Pressing a PDF row calls `openPdf` (bytes via `fetchWithProgress`, which goes through the worker: saved copy or network, then saved). PowerPoint rows stay plain download links.
- [ ] **Step 3: Check by hand** on the built site: open a semester-4 PDF, scroll, zoom, Download, Close; reopen with `notex-net=offline` and the server stopped → opens from the saved copy; light, dark, 375px.
- [ ] **Step 4:** Run `corepack pnpm build:web`, confirm the PDF.js file names in `dist/_astro` match the `extras` pattern and appear in `dist/offline.json`'s `extras`. Commit.

### Task 8: The current semester's download

**Files:**
- Create: `apps/web/src/lib/offline/downloader.ts`, `apps/web/src/components/OfflineSemester.astro`
- Modify: `apps/web/src/pages/semesters/[semester]/index.astro` (render `<OfflineSemester semester={semester.id} />` under the facts line when the semester is `library.current`), `apps/web/src/layouts/Base.astro` (import the downloader)
- Test: `tests/downloader.test.ts`

**Interfaces:**
- Consumes: `network`, `isInstalled`, `onNetworkChange` (Task 6); `bridge.semester()`, `bridge.save()` (Task 6).
- Produces:
  - `runQueue(urls: string[], fetchOne: (url: string) => Promise<boolean>, shouldPause: () => boolean, onProgress: (done: number, failed: number) => void): Promise<"done" | "paused">` — pure enough to unit test.
  - `startSemesterDownload(trigger: "auto" | "button"): void`, `stopSemesterDownload(): void`
  - Event `notex:offline-progress` on `document`, detail `{ state: "idle" | "saving" | "done"; saved: number; total: number; todoBytes: number }`.
- Rules: auto start on app opening when installed, `network() === "wifi"` and `localStorage["notex-semester-stopped"]` isn't the current semester; "Stop" sets it; the button clears it and starts. Auto mode pauses when the network stops being Wi‑Fi and resumes when it returns; button mode pauses only offline. A page in the queue is saved, then its pictures (parsed from the saved HTML, each loaded as an off-screen `Image` with the page's `srcset`/`sizes` so the phone's own width is chosen). Order from `semesterTodo`: pages, extras, files.

- [ ] **Step 1: Write the failing tests:**
  - `"the queue goes through every address in order and reports progress"`
  - `"an address that fails is counted and skipped, and the rest still runs"` (Review Focus 3)
  - `"the queue stops when asked to pause and says so"`
- [ ] **Step 2:** `node --test tests/downloader.test.ts` → FAIL.
- [ ] **Step 3:** Implement `downloader.ts`.
- [ ] **Step 4:** Tests → PASS.
- [ ] **Step 5:** `OfflineSemester.astro`: hidden unless installed. States: "Download for offline · 85 MB" (`.btn`, size from `todoBytes`, rounded MB), "Saving for offline… 23 of 186" + "Stop" (text button), "Saved for offline" (with a check icon). A storage-full stop returns to the button.
- [ ] **Step 6: Check by hand** with `notex-installed=1`: `notex-net=cellular` → button only, nothing downloads by itself; press → progress, then "Saved for offline"; `notex-net=wifi` on a fresh profile → starts by itself; Stop → button returns and nothing restarts on reload.
- [ ] **Step 7:** `corepack pnpm test`; commit.

### Task 9: The install button

**Files:**
- Create: `apps/web/src/components/InstallApp.astro`
- Modify: `apps/web/src/layouts/Base.astro` (place it in the header, before the theme switch)

- [ ] **Step 1:** An `.icon-btn` (download-to-device icon, `aria-label` and `title` "Install app"), hidden by default. An inline script in the component keeps the `beforeinstallprompt` event (`preventDefault`) on `window.__notexInstall` as early as possible. Shown when that event is held (Android, computers; pressing calls `prompt()`), or on an iPhone/iPad (`/iPhone|iPad|iPod/` or `MacIntel` with touch points; testing override `localStorage["notex-device"] = "ios"`) where pressing opens a small `<dialog>`: "Install NoteX" / "1. Tap the Share button in Safari's toolbar." / "2. Choose Add to Home Screen." / "3. Tap Add." / "Done". Never shown when installed (`isInstalled()`), and hidden after `appinstalled`. Survives page changes (`astro:after-swap`).
- [ ] **Step 2: Check by hand:** in Edge/Chrome on the built site the button appears and opens the install prompt; with `notex-device=ios` the card opens; light, dark, 375px (the header still fits: search, install, theme).
- [ ] **Step 3:** Commit.

### Task 10: Everything together, and the docs

**Files:**
- Modify: `CLAUDE.md` ("Slow networks" → offline app, the PDF viewer, the note PDFs and their four versions, the testing overrides, the footer), `docs/ROADMAP.md` ("PWA / offline", "PDF viewer (§11)", note page PDFs)

- [ ] **Step 1:** `corepack pnpm validate:content && corepack pnpm test && corepack pnpm build:web` → all pass; `[pdf]` reports four versions per note; `[offline]` reports the list.
- [ ] **Step 2:** On `preview:web` (`http://127.0.0.1:4321`), with overrides: first visit → shell saved; installed + Wi‑Fi → semester saves; stop the server → home, semester 4, any of its notes (pictures, maths), any of its PDFs in the viewer, and the PDF dialog's A4/Normal all work; an unopened semester-3 note row says "Needs a connection"; Review Focus 4 by pressing it. Phone width, light and dark.
- [ ] **Step 3:** Update the docs. Commit. Do not push.
