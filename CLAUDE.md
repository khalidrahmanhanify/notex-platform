# NoteX: read this first

This file is for whoever picks the project up next, human or AI. It says what
exists, what does not, and the decisions that are not obvious from the code.

## What this is

NoteX is one student's university library, published as a website: lecture
notes (Markdown), slides and PDFs, and videos, organised by semester and
subject. This folder is live at https://notex-kardan.netlify.app/; the old
site, https://the-notex.netlify.app/, still runs too.

This folder (`notex-platform`) is a **rebuild** of that site as a monorepo,
started on 2026-12-05 from the owner's brief. The brief is summarised,
section by section with what is done, in [docs/ROADMAP.md](docs/ROADMAP.md). The older project lives beside this one in
`D:\Kardan University\NoteX - Copy` and is still what `the-notex` deploys.
**This folder is on GitHub** at https://github.com/khalidrahmanhanify/notex-platform
(public, branch `main`, since 2026-12-12). **Netlify builds it as a new site,
`notex-kardan`** (https://notex-kardan.netlify.app, created 2026-12-12): every
push to `main` deploys there. The old `the-notex` site was left alone and is
still built from the old repository. The code's own address
(`site` in `apps/web/astro.config.mjs`, `url` in `content/settings/site.json`)
still says `the-notex.netlify.app`, so canonical links point there until one of
the two is changed (docs/DEPLOYMENT.md, step 2).

## What is built, and what is not

| Part | State |
| --- | --- |
| Monorepo (pnpm workspaces) | Done |
| Shared content schema (`packages/content-schema`) | Done |
| Content engine: read, validate (`packages/content-engine`) | Done |
| Migration of all old content (`scripts/migration`) | Done, verified: 4 semesters, 19 subjects, 130 notes, 244 documents |
| Public website (`apps/web`) | Done: see "The website" below |
| Tests (`tests/`) | Schema, engine, the editor round trip of every note, and publishing (local test repositories) |
| Note PDFs (`scripts/build/pdfs.ts`) | **Done (2026-12-12):** every note's "Download PDF" downloads a real A4 PDF made at build time; see "PDFs" below |
| Slow networks / offline | **Done (2026-12-12):** offline cache (service worker), responsive pictures, prefetch; see "Slow networks" below. Not an installable app (no manifest). |
| **NoteX Studio** (`apps/studio`, the Electron desktop app) | **Usable, not complete.** Opens a library; dashboard; semesters and subjects (create, edit, reorder, delete to trash) with the icon library, custom icons, colours and covers; **notes: a rich editor with a `/` menu (TipTap, Markdown stored, every note round-trip tested) plus a plain Markdown view, pictures, recovery of unsaved text and conflict detection.** **slides, files and videos per subject** (import by drag and drop, rename, date, reorder, remove). **Publishes by itself: every change goes to GitHub a few seconds later (2026-12-11).** **Windows installer: `npm run dist`.** No media library or calendar yet. |
| CI (GitHub Actions) | Not started |
| PDF viewer for slides, visitor bookmarks/progress, installable app, Mermaid, i18n of interface strings | Not started |

[docs/ROADMAP.md](docs/ROADMAP.md) goes through the brief section by section.
Keep it up to date: it is the checklist the brief asks for.

Studio manages semesters, subjects, notes, slides and videos. Editing files by
hand still works (see [docs/CONTENT_FORMAT.md](docs/CONTENT_FORMAT.md)). The old project has a
browser-based admin (`npm run admin` there), but it writes the **old** format
and does not work on this folder.

## Commands

`pnpm` is usually not on the PATH on the owner's machine. `corepack pnpm`
always works, and the scripts never call `pnpm` themselves.

```
corepack pnpm install            # once
corepack pnpm dev:web            # the site, live, at http://localhost:4321
corepack pnpm build:web          # validate → copy documents → build → search index → note PDFs
                                 # (NOTEX_SKIP_PDF=1 skips the PDFs, for a quick build)
corepack pnpm preview:web        # serve the built site (search is full-text only here)
corepack pnpm validate:content   # check content/ against the schema
corepack pnpm test               # node --test, no extra test runner
corepack pnpm dev:studio         # NoteX Studio, as a desktop window, on this library
corepack pnpm build:studio       # build it into apps/studio/dist + dist-electron
npm run dist                     # build Studio + its Windows installer → apps/studio/release/
corepack pnpm migrate "<old project folder>"   # re-run the migration (safe to repeat)
```

Scripts are TypeScript run directly by Node 24 (it strips types). No build
step for `packages/*` or `scripts/*`.

## Where things are

```
content/                 THE source of truth for what is published
  semesters/<slug>.json
  subjects/<semester>/<slug>.json      (also lists the subject's files and videos)
  resources/<semester>/<subject>/*.md  (notes: fields on top, Markdown below)
  settings/site.json
assets/
  documents/             slides and PDFs (195 MB), served at /materials/…
  images/covers/         subject cover images
  branding/              the logo
packages/
  content-schema/        Zod schemas + slug/date helpers. One definition for everything.
  content-engine/        loadLibrary(root): reads and validates content/. For scripts and Studio.
  design-tokens/         ui.css: colours, fonts and the shared pieces (.btn, .card, .rows …).
                         The site and Studio both import it, so they look the same.
apps/
  web/                   the public site (Astro 7, Tailwind 4)
  studio/                the desktop app (Electron + React + Tailwind): see "NoteX Studio" below
scripts/
  migration/migrate.ts   old project → this format
  validation/validate.ts
  build/sync-assets.ts   copies assets/documents → apps/web/public/materials (git-ignored)
  build/astro.ts         runs astro and pagefind without needing pnpm on the PATH
```

## The website

- **Stack:** Astro 7 static site, Tailwind 4 for layout, a small set of
  component classes and all design tokens in `apps/web/src/styles/global.css`.
  Icons through `astro-icon`: a subject's `icon` is either a Lucide name
  (`lucide:database`, from `@iconify-json/lucide`) or one of the project's own
  SVGs in `apps/web/src/icons` (`javascript`).
- **No React, on purpose (so far).** The brief lists React and shadcn/ui. The
  old project's React islands failed to hydrate under this Astro version
  (`react-dom/client does not provide an export named 'createRoot'`), which
  broke its header. Nothing on the site needs React yet, and the brief also
  asks for minimal client JavaScript, so the site's few interactions (theme,
  search palette, tabs, copy buttons) are plain scripts. Add React when
  something needs it (the PDF viewer, or sharing UI with Studio), and test
  hydration when you do.
- **Addresses are the old ones.** `/semesters/<semester>/`,
  `/semesters/<semester>/<subject>/`, `/semesters/<semester>/<subject>/<lecture-n>`
  and `/materials/...`. Do not change them: they are public links. All of them
  are put together in one place, `apps/web/src/lib/library.ts`.
- **Motion (owner's request, 2026-12-11: "bring back the animations… improve
  everything").** All of it is in `global.css` ("From one page to the next"
  onwards) and `ui.css`, and all of it is off under reduced motion:
  - **Title transitions.** The title pressed in a list grows into the next
    page's heading. Both ends carry `data-morph="<name>"` (helpers
    `semesterMorph`, `subjectMorph`, `noteMorph` in `library.ts`) and the class
    `morph`. **Do not use `transition:name` for them:** with every title in
    every list named, each one became its own layer and faded on its own while
    the page moved. The script in `Base.astro` names only the pair: the title
    pressed (or, going back up, the page's own `h1`) and the element with the
    same `data-morph` on the page being opened, and only if it is on screen.
  - **Direction.** Going forward the old page drifts up and the new one rises;
    going back (`data-astro-transition="back"`) the reverse. The Back button
    and the breadcrumb trail count as going back (`Base.astro` sets
    `event.direction = "back"` for links inside `nav[aria-label=Breadcrumb]`).
  - **Landing in a list off screen** (2026-12-12, owner: on phones the title
    going back "is very fast that it is not even recognized"): going back up
    from a note far down a list, the list opened at its top and the title flew
    off the bottom of the screen. In `astro:after-swap`, if the element the
    title lands on isn't clear of the bar and on screen, it is scrolled to the
    middle first (Astro has already set the scroll by then).
  - **Lists cascade in** (`.stagger` on a list; children get `--i` from
    `:nth-child`). Only when `<html data-enter="rise">`; `Base.astro` sets
    `still` on back navigation so the title can shrink home into an unmoving
    list.
  - Cards lift on hover and give when pressed; `.btn`/`.icon-btn` give
    (`ui.css`, so Studio has it too). The subject page's tab underline is
    one `.tab-ink` that slides; a panel opened by its tab rises in. The theme
    switch opens the new theme as a circle from the button
    (`document.startViewTransition`, class `theme-reveal`). A page that takes
    over 150 ms to load shows `.page-progress` along the top.
- **"On this page" rail** (2026-12-12 fix): the inked part of the rail and the
  marker are animated by **one** set of keyframes with the same timing in
  `drawMarker` (`[note].astro`); the ink ends exactly at the marker's top at
  every moment. Before, the ink had its own CSS transition, and going back up
  it pulled away ahead of the marker, leaving a gap. Don't give
  `.toc-progress` a CSS transition again. (2026-12-13, owner: "it has visual
  bugs") Positions are measured with `getBoundingClientRect` (offsetTop
  rounds), and the marker is inset 4px so it hugs the link's words. Three
  motions (`Motion`): `"jump"` for a press (the stretch), `"follow"` while
  scrolling (a 220ms slide: stretching on every section scrolled past made
  the marker wobble as a long bar), `"none"` to place it. On phones the list
  folds away after a choice. No library is used for the outline itself: the
  ones that exist (tocbot, gumshoe) rebuild the list in the browser (empty
  until the script arrives, bad on slow connections) or are unmaintained.
- **Smooth scrolling** (2026-12-13, owner asked for a library): **Lenis**,
  set up once in `Base.astro` (`window.__notexLenis`), with `lenis.css`.
  Wheel and trackpad only (`syncTouch: false`: phones keep native touch);
  nested scrolling lists scroll natively (`allowNestedScroll`); dialogs are
  left alone; off under reduced motion. After every swap it is told
  `scrollTo(scrollY, { immediate: true })`, or a glide still under way would
  drag the new page back to the old position. "On this page" glides through
  `lenis.scrollTo` when Lenis is on (frame-by-frame fallback otherwise). Any
  code that scrolls the window while Lenis is on should go through it too.
- **Copy link** copies `origin + pathname`: never the `#section` last gone to.
- **PDFs** (2026-12-12; owner: "we should have our own pdf thing instead of
  using print"). `scripts/build/pdfs.ts` runs at the end of `build:web`: it
  serves `apps/web/dist`, opens every note page in headless Chromium in its
  **print layout** (the print section at the end of `global.css` is the PDF's
  look), opens every callout, waits for pictures and fonts, and writes
  `dist/pdf/<semester>/<subject>/<lecture>.pdf` (A4, "NoteX · subject ·
  lecture" at the top, "n / total" at the bottom; those two lines are drawn
  with the browser's fonts, so keep them Latin). The note's button is
  rendered `data-pdf="pending"` (it prints); the script rewrites it to
  `"ready"` only in pages whose PDF exists, so a missing browser never breaks
  anything. PDFs are cached in `node_modules/.cache/notex-pdf` by a hash of
  the page's HTML (which names its CSS by content hash, so a look change
  redraws all); bump `LAYOUT_VERSION` to force a redraw. On Netlify, Chromium
  is installed by the script into `node_modules/.cache/ms-playwright` and both
  folders are kept between builds by `netlify/plugins/notex-cache`. Locally
  it uses Edge (or Chrome) through `playwright-core`'s `channel`.
- **Slow networks** (2026-12-12; owner: "mostly it will be used on slow
  networks"):
  - `public/sw.js`, a service worker registered from `Base.astro` on the
    built site only (not on `localhost`): pages network-first, but a kept copy
    is shown if the network hasn't answered in 3.5 s (and when offline);
    `/_astro/*` cache-first forever (content-hashed); Pagefind
    stale-while-revalidate; `/materials` and `/pdf` left to the HTTP cache
    (`netlify.toml` gives them a day). `/offline/` is shown for pages never
    opened. Bump `VERSION` in `sw.js` to drop every kept copy. It answers only
    real page requests (`mode: "navigate"`, or a fetch with no destination and
    no file extension) and never `/.netlify/*`: answering Netlify's injected
    badge script with a page broke it offline.
  - Pictures, including those in notes, are made in several widths
    (`image.layout: "constrained"` and `breakpoints` in `astro.config.mjs`);
    a phone downloads a 480 px one, not the original.
  - Pages are prefetched when a link is hovered or touched; YouTube posters
    use the small thumbnail where it is enough.
- **A note's own first `# heading` is not rendered** (a rehype plugin in
  `astro.config.mjs`), because the page already shows the title from the
  note's fields as the heading the transition lands on. The file is untouched.
- **Search** (`components/Search.astro`): Pagefind full-text on the built
  site; in `dev`, where no index exists, it falls back to titles and
  descriptions from `/search.json`. Built for slow connections (2026-12-13:
  on the live site a first search showed nothing for seconds): the engine
  loads once, starting when a search button is pointed at or touched; the
  box says "Searching…" at once and "Still searching…" after 3.5s; the first
  6 results are shown before the other 14; a failure says so. Only the title
  and the note are indexed: the date line, buttons and print-only line carry
  `data-pagefind-ignore`, and a page's kind is `data-pagefind-meta="kind:Note"`
  on the header (no hidden text), so excerpts read cleanly.
- **Simplicity is a requirement, not a preference.** The owner said the
  earlier design had "too much happening at once" and chose "simplicity wins"
  when it conflicts with the brief's long lists of sections. Each page answers
  one question. Do not add a section to a page without removing the need for it
  elsewhere. No gradients or glass effects. Motion is welcome where it explains
  something (where you came from, what you pressed, what is loading), not as
  decoration: no looping or pulsing effects.
- **The look (design pass of 2026-12-07, approved by the owner).** All of it is
  in `packages/design-tokens/ui.css`, shared with Studio:
  - **Brand (2026-12-13):** the owner's *NoteX Violet* brand kit, unpacked in
    `assets/branding/` (its `guidelines/README.md` is the brand guide). The
    palette follows Obsidian's: light = white page, charcoal `#222222` text,
    violet `#7852EE`; dark = Obsidian's greys around charcoal (`#1e1e1e` page,
    `#222222` cards), white text, light violet `#A882FF`. The logo is drawn
    inline from `packages/design-tokens/brand.js` (made from the kit's SVGs),
    the X in `--brand-mark` and the letters in the text colour, so it follows
    the theme (site: `components/Logo.astro`; Studio: `Logo` and
    `StudioWordmark` in `src/icons.tsx`). Favicons, the web app manifest and
    the share picture are the kit's `web/` files in `apps/web/public`;
    Studio's installer icon is the kit's `desktop/notex.ico`. The brand guide
    asks for at least 100px of logo width; below that use the symbol.
  - Surfaces, borders and text are plain greys (no lavender or navy tint).
    The brand violet marks only what is chosen or pressed: the main button, the
    open tab or page, links, keyboard focus, the "Current" semester and the
    semesters progress bar. Not every badge, hover or count.
  - **Scrollbars** (2026-12-13), in `ui.css`: Chromium/Electron/Safari get
    `::-webkit-scrollbar` styling (rounded thumb in a clear track, no arrow
    buttons, darker on hover); Firefox gets `scrollbar-width/color` inside
    `@supports not selector(::-webkit-scrollbar)`. **Don't set
    `scrollbar-color` outside that block:** in Chromium it switches the
    webkit styling off and brings the arrow buttons back. `.quiet-scroll` is
    a narrower, fainter one for side lists. The thumb is 5px inside a 12px
    track (a transparent border) and widens to 7px under the pointer. The site reserves the page's
    scrollbar room (`scrollbar-gutter: stable` in `global.css`, not in
    `ui.css`: in Studio's non-scrolling window it would leave an empty strip).
  - A subject's icon square takes the subject's own `accentColor`, and is grey
    when it has none (no subject has one yet). Covers are the owner's images.
  - Type: one heading per page uses `.page-title` (600), sections use
    `.section-title`, row and card titles are `text-body font-medium`, second
    lines are `text-meta`. `text-meta` (13px) and `text-body` (15px) are theme
    sizes defined in `ui.css`; do not type sizes like `text-[0.86rem]`.
    No bold (700) headings, no uppercase tracked labels.
  - Which lecture a note is shows as `.lecture`, a quiet monospaced label in its
    own column, on the site and in Studio. Counts beside labels are `.count`
    (plain numbers); status words are `.badge` (hairline box, not a pill);
    "nothing here yet" boxes are `.empty`.
  - Spacing is on a 4px grid.
- **Subject tabs.** The open tab is kept in the address (`#notes`, `#files`,
  `#videos`). The panels' ids are `panel-<name>` on purpose: if a panel were
  called `files`, opening `…#files` would also scroll the page past its title.
- **"On this page" (a note's outline, 2026-12-07).** Where a heading comes to
  rest is set in one place only: `scroll-padding-top` on `html` (`ui.css`, and
  a larger value for phones in `global.css`, whose header is taller). Do not add
  `scroll-margin-top` to headings: the two add up, which is what made the
  outline mark the section above the one pressed. The script in `[note].astro`
  reads that same value. Pressing an outline link glides there (time grows with
  distance, max 0.9s; a timer finishes it if the tab is hidden), moves focus to
  the heading, and briefly underlines it (`.is-arrived`). The side rail shows
  how far through the note you are, and its marker stretches from one section
  to the next. With reduced motion, everything jumps instead.

## NoteX Studio

- **Shape.** `electron/main.ts` is the only code with disk access. The window is
  sandboxed with no Node; `electron/preload.ts` gives it three functions. Every
  library operation is a named function in `electron/services/library.ts`
  (`handle()` is the single door, with an allow-list); the library folder always
  comes from the main process, never from the window.
- **Testing without the window.** `node apps/studio/scripts/dev.mjs --browser`
  serves the same screens at http://localhost:5273, with a dev-only bridge in
  `vite.config.ts` that calls the same service functions on this project. Use it
  to test in a browser. `electron . --workspace=<folder> --smoke=<file.png>`
  opens the real window, saves a picture of it and quits.
- **Electron's binary.** pnpm does not run Electron's install script here. If
  the window won't start after an install, run
  `node apps/studio/node_modules/electron/install.js` once (it downloads ~100 MB).
- **Icons.** The picker offers the whole Lucide set (bundled, works offline) and
  the owner's own SVGs in `apps/web/src/icons`. Imported SVGs are refused if they
  contain scripts, event handlers or remote references (`unsafeSvg`).
- **The note editor** (`src/notes.tsx`, 2026-12-07) has two views. **"As it
  looks"** (the default) is a rich editor (TipTap, in `src/editor/`): the note
  drawn with the site's own `prose.css`, edited in place, so there is no
  preview. Typing `/` opens a menu of every block (headings, lists, to-dos,
  quote, code, table, divider, every kind of callout, formulas, pictures);
  selecting text shows bold / italic / strike / code / link / formula; a table
  shows row and column controls; formulas render with KaTeX and open for
  editing when pressed; Markdown typed as you go (`## `, `- `, `$x$`) still
  works; pasted Markdown arrives formatted; pasted or dropped pictures are
  imported. **"Markdown"** is the plain text, with the old toolbar, for anything
  the editor can't do.
  - **Markdown is still what is stored.** `src/editor/markdown.ts` converts with
    remark (the site's parser) both ways; `schema.ts` is what a document may
    hold. `tests/editor.test.ts` reads **every note in the library** into the
    editor, writes it back, and fails if any note's meaning changes (text,
    marks, maths, tables, list numbering and spacing, callouts) or if writing
    twice differs. Run it after touching either file. Writing normalises the
    Markdown's *style* (`-` bullets, padded tables), so a note edited in the
    rich view is reformatted once when saved; a note only opened is never
    rewritten (the editor compares with how it would write the untouched note).
  - Unsaved text is kept in the app's own storage (never in the library) and
    offered back; saving refuses to overwrite a file changed elsewhere unless told to.
  - `electron . --at=note/<semester>/<subject>/<note id>` opens straight into a note.
- **Callouts** (`packages/content-schema/src/callouts.ts`) are written in a
  note as `> [!TIP] Title` (the GitHub/Obsidian form; `[!TIP]-` starts folded)
  or the older `> **Note:** …` (a known bold label at the start of a quote,
  English or Dari: see `LABELS`). The one module reads and writes both: the
  site renders them with its `remarkCallouts` plugin (as `<details>` that fold,
  with a slide where the browser supports it), and the editor edits them.
  The look is in `prose.css`, shared, so they match.
- **Publishing** (`electron/services/publish.ts`, 2026-12-11; the owner asked
  for "whenever I add a new note the system pushes the new changes to
  github"). After any request in `CHANGING_METHODS` (`library.ts`) the
  publisher waits 8 s (a burst of edits becomes one push), then
  `git add` + `git commit -- <paths>` of **only** `content`, `assets` and
  `apps/web/src/icons` (other staged or changed files are never included),
  with a message describing the change, then `git push` (on "rejected" it
  pulls with rebase and pushes again; on a conflict it aborts and says so).
  Fails softly: offline or sign-in problems are shown in the sidebar and
  retried every 2 minutes, and at the next start. Closing Studio sends what is
  waiting first (up to 20 s). "Publish changes automatically" is remembered in
  the app's `settings.json`. In the browser dev mode it is **off** unless
  `NOTEX_AUTO_PUBLISH=1`. `--no-publish` disables it in the window (tests).
  `tests/publish.test.ts` runs it against throwaway local repositories.
  **On slow connections** (2026-12-12): pushes run with
  `-c http.postBuffer=524288000` (one-piece upload; chunked uploads of big
  files were cut off by GitHub with HTTP 408), `http.lowSpeedLimit/Time`
  (only give up below 1 KB/s for 5 min), a 20-minute wait, and one retry
  when the connection drops part-way.
- **Installer** (`scripts/dist.mjs`, `npm run dist` from the root):
  electron-builder, NSIS, x64, per-user, not code-signed, icon from
  `apps/studio/build/icon.png` (the logo). Everything is bundled by Vite and
  esbuild, so **all of Studio's packages are devDependencies** on purpose: the
  installer then carries no `node_modules`. Electron comes from the installed
  `node_modules/electron/dist`, not a download.
- **Deleting** moves things to `.notex/trash/<time>/` inside the library
  (git-ignored). Nothing is erased.
- React works fine here (plain Vite); the hydration problem noted above is
  specific to Astro islands.

## Rules that are easy to break

1. **Dates are plain days**, `"YYYY-MM-DD"` strings, never `Date` objects or
   timestamps. `formatDate` in `library.ts` formats them in UTC.
2. **A resource's `id` never changes.** Its `slug` is its address and should
   not change either; the title can.
3. **`order` on a resource: lower is earlier.** (The old site was the reverse.)
4. **Private things stay out of `content/` and `assets/`:** drafts, backups
   and local settings go in `.notex/`, which git ignores.
5. **Studio pushes library changes by itself** (the owner asked for it). Code
   is different: never push code or deploy without the owner saying so.
6. **The "Powered by Netlify" badge** (bottom right of the live site) is
   injected by Netlify on free accounts (`/.netlify/scripts/hud`); its own
   code says it can't be hidden on the free plan. Don't hide it with code:
   that goes against the plan. It goes away with a paid Netlify plan, or by
   hosting the built site elsewhere (asked the owner, 2026-12-13).
7. **pnpm 12 only runs install scripts listed under `allowBuilds`** in
   `pnpm-workspace.yaml`, and fails the install (so Netlify's build) for an
   unlisted one. The old `onlyBuiltDependencies` key is ignored.
8. `publishFee` / `publishGpa` on a semester decide whether those numbers are
   shown. Respect them in any new page.

## Known oddities in the content (found during migration)

- **Semester 1** lists one subject, "Biography of Prophet (PBUH)", whose notes
  really belong to Semester 2's subject of the same name, and whose two files
  point at Object Oriented Programming's PDFs. It was kept as it was (the old
  site has a page for it) with no notes. The owner should say what Semester 1
  really contained.
- **6 listed files are not in `assets/`** (the old data listed them before
  they were uploaded; one path is literally `#`). The site shows them as "Not
  uploaded yet". `corepack pnpm validate:content` lists them.
- One note had the date `2026-3-12`; it was normalised to `2026-03-12`.

## How to work on this

- Run `corepack pnpm validate:content && corepack pnpm test` before saying
  anything works, and `corepack pnpm build:web` before saying the site builds.
- Look at the result in a browser, in light and dark, at phone width.
- The owner is not a professional developer and uses this through an AI
  assistant: explain what changed in plain words, and say plainly what was
  not done or not tested.
