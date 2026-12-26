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
| Tests (`tests/`) | Schema, engine, the editor round trip of every note, publishing (local test repositories), and the offline app (the real service worker on a pretend phone) |
| Note PDFs (`scripts/build/pdfs.ts`) | **Done (2026-12-12, redone 2026-12-21):** "Download PDF" opens a dialog (A4 or A5, normal or large text) and downloads that version, made at build time in a Notion-like layout with only the page number; see "PDFs" below |
| Slow networks / offline app | **Done (2026-12-21):** installable (Install button; the steps on iPhone); works with no connection: pages, pictures and PDFs saved once opened, the current semester saved whole on Wi-Fi (a button elsewhere), renewed when the site changes; see "The offline app" below. **Not yet tried on a real phone.** |
| **NoteX Studio** (`apps/studio`, the Electron desktop app) | **Usable, not complete.** Opens a library; dashboard; semesters and subjects (create, edit, reorder, delete to trash) with the icon library, custom icons, colours and covers; **notes: a rich editor with a `/` menu (TipTap, Markdown stored, every note round-trip tested) plus a plain Markdown view, pictures, recovery of unsaved text and conflict detection.** **slides, files and videos per subject** (import by drag and drop, rename, date, reorder, remove). **Publishes by itself: every change goes to GitHub a few seconds later (2026-12-11).** **Windows installer: `npm run dist`.** No media library or calendar yet. |
| CI (GitHub Actions) | Not started |
| PDF viewer for slides and files | **Done, minimal (2026-12-21):** PDF.js, full screen, zoom, Download, offline too |
| Visitor bookmarks/progress, Mermaid, i18n of interface strings | Not started |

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
  build/pdfs.ts          every note's four PDFs, after the site is built
  build/offline-list.ts  dist/offline.json: what the offline app saves and renews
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
  - **Logo motion** (2026-12-26). The logo is a finished Rive animation,
    `packages/design-tokens/notex-logo.riv`, made in a project of its own
    (`D:\Kardan University\notex-platform-logo-animation`; its `prompt.md` is
    the file's contract). Don't redraw or re-time it here: to change it,
    export again there and replace the `.riv`. `logo-motion.js` beside it is
    the one helper both apps use: it lays a canvas over the still SVG, which
    never leaves the markup (first paint, no JavaScript, reduced motion, Data
    Saver, and the fallback).
    - **The splash:** the file was exported from a free Rive workspace, so it
      opens with Rive's splash screen, about 2.3 s of black, then builds the
      logo (0.8 to 1.1 s). Don't cut it out of the file or skip past it; it
      goes when the file is exported from a paid workspace. Neither app shows
      it, because the canvas stays unseen until the file says it is built
      (`introDone`, at about 3.3 s). The timer behind that is 8 s: at 1.6 s it uncovered the
      black box in the header (`tests/logo-motion.test.ts`).
    - **Website:** the header only (`<Logo animated />`, script in
      `Logo.astro`). Loaded when the page is idle; the home link has
      `transition:persist="site-logo"`, so it starts once per full page load.
      Hover and press are the file's own; keyboard focus counts as hover; a
      slow page (`data-page-progress`) makes it `busy`, then one pulse; it
      takes its colours again when the theme changes. The player (Rive's
      `canvas-lite`, about 1.1 MB with its wasm) is never in the offline
      list's `shell` (`LOGO_PLAYER` in `offline-list.ts`): the worker saves it
      when it is first used.
    - **Studio:** Welcome and the sidebar, `motion={{ intro: true }}`. The
      owner wanted no black box and the logo moving from the first moment
      (2026-12-26), so Studio makes the entrance itself, from its own drawing:
      `logo-pieces.ts` takes the brand's paths apart (tested), and
      `controls.css` ("The logo's entrance") moves the pieces with the file's
      own timings. The file is loaded after that (`ENTRANCE` in `icons.tsx`)
      and takes over unseen. With a file from a paid workspace, passing
      `intro` on to `mountLogoMotion` again would show its own build-up.
      `busy` while publishing, one
      pulse when `lastPublished` changes, none on failure (`setLogoWorking`,
      `pulseLogo` in `icons.tsx`). The built app's security policy allows
      `'wasm-unsafe-eval'` for the player; it loads from `file://` as it is.
    - **Idle:** left alone it does something small about every 5 s, by
      itself. `idle: false` (one word, in `Logo.astro` or `icons.tsx`) makes
      it still.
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
- **The footer** is only "Made with ♥ by" and the owner's name, bottom right
  (owner, 2026-12-21: "remove the whole footer just keep this thing only").
- **PDFs** (2026-12-12; redone 2026-12-21, owner: "a perfect pdf like the
  notion ones … only show the page number … the user should choose what page
  type"). `scripts/build/pdfs.ts` runs at the end of `build:web`: it serves
  `apps/web/dist`, opens every note page in headless Chromium in its **print
  layout** (the print section at the end of `global.css` and the print block
  in `prose.css` are the PDFs' look: a plain white page, no rules under
  headings, soft grey code, callouts tinted without a line, pictures at most
  about half a page tall so they can't leave half-empty pages), opens every
  callout, waits for pictures and fonts, and writes **four versions** of each
  note: A4 or A5, normal or large text (`packages/content-schema/src/pdf.ts`
  names them; the script sets `data-pdf-size` / `data-pdf-text` on `<html>`,
  which pick `--pdf-text`). The A4/normal one keeps
  `dist/pdf/<semester>/<subject>/<lecture>.pdf`; the others sit beside it
  (`.a4-large.pdf`, `.a5.pdf`, `.a5-large.pdf`). Nothing at the top of a
  page; at the bottom the page number alone, on the right for left-to-right
  notes and on the left for right-to-left ones (drawn with the browser's
  fonts: digits only). A right-to-left note's heading reads from the right
  (`data-direction` on the note's header). On the note, "Download PDF"
  (`components/PdfExport.astro`) opens a dialog (Page size, Text size; the
  last choice kept in `localStorage["notex-pdf"]`), fetches that file through
  the offline app and saves it (`lib/save-file.ts`): **never the print
  dialog**. The button is rendered `data-pdf="pending"`; the script rewrites
  it to `"ready"` only in pages whose four PDFs exist; where they don't
  (`localhost`) the dialog says "PDFs are made when the site is built."
  PDFs are cached in `node_modules/.cache/notex-pdf` by a hash of the page's
  HTML and the version, so **any change to a note page's markup or CSS
  redraws all of them** (about 524); bump `LAYOUT_VERSION` to force a redraw.
  On Netlify, Chromium is installed by the script into
  `node_modules/.cache/ms-playwright` and both folders are kept between
  builds by `netlify/plugins/notex-cache`. Locally it uses Edge (or Chrome)
  through `playwright-core`'s `channel`.
- **The offline app** (2026-12-21; owner: "the app must load offline … it
  should show the images … the notes and the pdfs … use db on the phone";
  the decisions are in `docs/superpowers/specs/2026-12-21-offline-app-design.md`):
  - **The worker:** `public/sw.js`, its rules in `public/sw-core.js` (tested by
    `tests/sw-core.test.ts`; the worker itself by `tests/sw-worker.test.ts`, run
    in Node by `tests/helpers/worker.ts`), registered from `Base.astro` on the built site
    only (not on `localhost`). **Opening NoteX** (2026-12-26; owner: "it should
    open as fast as it can") at a saved page shows the saved copy at once (0.1 s
    where the site takes 3 s to answer); the fresh one is saved behind it, and
    `lib/offline/newer.ts` asks `/__notex/newer` and swaps the page for it with
    no movement, unless the person has already pressed or scrolled. Reloading
    asks the site first, and so do pages after the opening: the saved copy if
    the network hasn't answered in 3.5 s, and offline; `/offline/` for pages
    never opened. `/_astro/*` saved forever (offline, any saved width of a
    picture stands in for another; matched with `ignoreVary`, since fonts
    come back with `Vary: Origin`). Slides, files and note PDFs (`/materials`,
    `/pdf`) saved in **IndexedDB** (database `notex`: `blobs` and `items`)
    once opened. Pagefind stale-while-revalidate. Never `/.netlify/*`, and
    only real page requests get a page. Bump `VERSION` to drop every saved page
    and `/_astro` file: those pages then don't count as saved, and the installed
    app fetches them again at the next opening. Slides, files and PDFs (in
    IndexedDB) stay; each is replaced when its fingerprint changes.
  - **Redirects** (2026-12-26; the live site had the bug): lists link to notes
    without the last `/`, Netlify answers with a 301, and a browser refuses to
    open a page with an answer marked `redirected` (`ERR_FAILED`). So nothing
    redirected is saved or given as it is (`withoutRedirect` in `sw-core.js`), and
    a redirect from the network (`opaqueredirect`) counts as an answer.
    **`preview:web` does not redirect like Netlify**: it hides this bug.
  - **Background saves** carry the header `X-NoteX-Save` (the reason). The worker
    waits for the site however slow it is, never settles for the saved copy,
    and answers only once the thing is saved (or with an error).
  - **The list:** `scripts/build/offline-list.ts` writes `dist/offline.json`
    after the PDFs: every page and file with a fingerprint, size and semester,
    each page's pictures in all their widths, the `current` semester, the
    `shell` (main pages, styles, scripts, Latin and Arabic fonts: saved on the
    first visit) and `extras` (PDF.js, KaTeX fonts: saved with the semester).
    Every saved thing is recorded with its fingerprint and why it was saved
    (`opened`, `semester`); a file's fingerprint is worked out from the bytes
    saved, and files are fetched with `cache: "no-cache"` (Netlify lets the
    browser keep them for a day). Once per opening the page calls `/__notex/sync`:
    what left the site, or was saved only for a semester no longer current,
    is deleted, and so are old `/_astro` files that no saved page names and no
    kept script or style loads; missing `shell` files are saved (a deploy gives
    styles and scripts new names); the installed app then fetches changed pages
    again with their pictures (changed PDFs on Wi-Fi), one at a time
    (`renew.ts`, `save-page.ts`).
  - **The page side** (`src/lib/offline/`): `page.ts` on every page (renew;
    every picture of the page being read saved, not only those scrolled to;
    the very first page someone opens, which loads before the worker is there,
    saved once it is (`controllerchange`); the note's A4 PDF on Wi-Fi;
    offline, rows and cards not saved are dimmed, say "Needs a connection" and
    can't be pressed). `downloader.ts` (the
    installed app saves the **current semester** whole: by itself on Wi-Fi,
    elsewhere through "Download for offline · N MB" on that semester's page,
    `components/OfflineSemester.astro`; "Stop" stops it for good until the
    button is pressed; only while the app is open; never two at once, and by
    itself only after the renewing is done; a page counts as saved only with
    its pictures). `connection.ts` (only
    Chrome on Android says Wi-Fi; anything it can't tell counts as mobile
    data). `bridge.ts` (the worker's `/__notex/saved`, `/sync`, `/semester`).
  - **Install:** `components/InstallApp.astro` and `lib/install.ts`: an icon
    in the top bar, only where the site can be installed and isn't: the
    browser's own prompt (Android, computers) or, on iPhone and iPad, a card
    with the steps (Apple gives websites no prompt).
  - **PDF viewer:** `components/PdfViewer.astro` and `lib/pdf-viewer.ts`
    (PDF.js 6, `pdfjs-dist`, loaded the first time a PDF is opened; PDF.js 6
    releases a document through its loading task). It uses PDF.js's
    `legacy/build`, which works from about Chrome 119 and iOS 17.4 (the usual
    build needs the newest browsers only); where it can't start, or takes over
    15 s to, a plain "Open the file" link is offered. Pages far from the screen
    are released. Slides and files open in
    it, full screen, never by leaving the page: an app on an iPhone's home
    screen has no Back, and Android's downloader goes around the offline app.
    PowerPoint files still download.
  - **Testing it:** the in-app browser pane refuses service workers (the live
    site's too). Test in Edge through `playwright-core` (`context.setOffline`)
    against `preview:web` at `http://127.0.0.1:4321`, or better a small server
    over `dist` that sends a page address without its last `/` to the one with
    it (301) and sends `netlify.toml`'s cache headers. Pretend with
    `localStorage`: `notex-net` = `offline` | `wifi` | `cellular` |
    `unknown`, `notex-installed` = `"1"`, `notex-device` = `"ios"`. Not yet
    tried on a real phone.
  - Keep a note's pictures in the library: a picture from another website
    can't be saved offline (the 11 that four Semester 4 notes took from
    images.openai.com were copied in on 2026-12-21).
- **Slow networks** (2026-12-12; owner: "mostly it will be used on slow
  networks"); the offline app above, and:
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
    Studio's icon is the kit's `desktop/notex-studio.ico` (2026-12-26: the
    website's app and Studio had the same icon; Studio's is the same X on a
    dark tile with a violet edge, from `icons/svg/notex-studio-app-icon.svg`,
    and `-small.svg` at 24px and under. The owner tried and refused a pencil). The brand guide
    asks for at least 100px of logo width; below that use the symbol.
  - Surfaces, borders and text are plain greys (no lavender or navy tint).
    The brand violet marks only what is chosen or pressed: the main button, the
    open tab or page, links, keyboard focus, the "Current" semester and the
    semesters progress bar. Not every badge, hover or count.
  - **Scrollbars** (2026-12-26, owner: "improve the scrollbars through the
    whole website"): with a mouse or trackpad they float over the page and
    fade when left alone, in both apps (OverlayScrollbars; settings and look
    in `packages/design-tokens/scrollbars.js` and `.css`). On the site
    (`lib/scrollbars.ts`) the page still scrolls the window, so Lenis, the
    outline and the router are untouched; `Base.astro` marks
    `<html data-scrollbars>` before the first paint so the browser's own never
    shows, and they are remade after every page change. Something that scrolls
    inside a page is a `.scroll-host[data-scroll]` whose first child
    (`.scroll-view`) scrolls; in Studio, `<Scroll>` (`ui.tsx`). Phones keep
    their own. What follows is the fallback, for small boxes (code, tables,
    the editor's menus and text areas):
  - **The browser's scrollbars** (2026-12-13), in `ui.css`: Chromium/Electron/Safari get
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
- **Subject cards** (2026-12-26): every cover is cut to 2:1 when the site is
  built (`width`, `height` and `fit="cover"` on `<Image>`). Before, a tall
  picture made its whole row of cards tall: Astro's own styles for pictures
  (`[data-astro-image] { height: auto }`, not in a CSS layer) win over a
  Tailwind class like `h-full`, so don't rely on one there. 2:1 because the
  Semester 4 covers have words on them that a squarer shape cuts off; Studio's
  cover picker shows the same shape.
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
  sandboxed with no Node; `electron/preload.ts` gives it four functions. Every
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
- **Controls** (`src/ui.tsx`, look in `src/controls.css`; 2026-12-26, owner:
  "use third party libraries … date pickers and drop downs … so that they are
  perfect"). Dropdowns, questions, dialogs, hints, numbers, ticks and switches
  are Base UI (`@base-ui/react`); the calendar is React DayPicker, with weeks
  from Saturday; any colour is react-colorful. **Don't use `<select>`,
  `<input type="date|number|color">`, `confirm()` or `title=`** in Studio: the
  operating system draws those. `await ask({ … })` replaces `confirm()`.
  A date can also be typed (`src/dates.ts`, tested): "24/8/2026", "24 aug",
  "today"; days stay plain `"YYYY-MM-DD"` strings.
- **Opening fast** (2026-12-26; owner: "as fast as it can"). Measured on the
  owner's computer: the packaged app draws the library about 2.6 s after it is
  started, and an *empty* Electron app takes 2.35 s: nearly all of it is
  Windows (and the antivirus) starting the window's process, about 1.3 s of
  waiting. So `main.ts` makes the window first and reads the library during
  that wait (`readLibraryAhead`), the window's empty background is the theme
  last used (`settings.json`, sent by `rememberTheme`), and `public/theme.js`
  sets the theme before the first paint (no white flash in dark). Don't look
  for more in the bundle: parsing and running it is under 0.1 s.
- **Search** (2026-12-26; `Ctrl+K`): `electron/services/search.ts` (tested:
  `tests/search.test.ts`) indexes the whole library in memory with MiniSearch
  (read again after a change, and once a minute), and adds what that lacks:
  the exact text with its symbols, the middle of a word, the words around a
  match. Every word must be there; the subject's and semester's names count
  only to narrow a search. `src/fold.ts` is how text is compared (capitals,
  accents, Dari/Arabic letter forms). `src/Search.tsx` is the window;
  `src/found.ts` marks the place in the opened note with the browser's own
  highlights, so the note isn't touched. The inside of PDF and PowerPoint
  files isn't searched.
- **One folder, on `main`.** The owner runs Studio on this folder, and Studio
  sends whatever branch the folder is on. On another branch it now says so and
  sends nothing (phase `elsewhere` in `publish.ts`); before, it said
  "Published" and the website never changed. So **do code work in a git
  worktree** (`git worktree add .claude/worktrees/<name>`), never by switching
  this folder's branch, and don't leave unpushed code commits on `main`:
  Studio's next publish would send them too.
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
  Sign-in problems and dropped connections are shown in the sidebar and
  retried every 2 minutes. **Without internet** (2026-12-26; owner: "only save
  those changes locally and then whenever I click publish"): changes made
  offline, or when GitHub can't be reached, stay on this computer and nothing
  goes by itself, not when the connection returns and not at the next start,
  until "Publish now" is pressed (`held` in `Publisher`); then automatic
  publishing carries on. Turning automatic publishing on also sends them.
  Closing Studio sends what is about to go first (up to 20 s); held changes
  don't delay it. "Publish changes automatically" is remembered in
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
