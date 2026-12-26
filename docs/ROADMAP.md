# Roadmap: the brief, and where each part stands

The owner's brief (2026-12-05) asks for two applications: **NoteX**, the
public website, and **NoteX Studio**, an offline desktop app for managing its
content. This page follows the brief's sections and says honestly what is
done. Update it whenever something lands.

The owner chose the order: **website first, then Studio**; and, where the
brief's long lists of sections conflict with keeping pages simple,
**simplicity wins**.

Legend: ✅ done · 🟡 partly · ⬜ not started

## Foundations

| Brief § | What | State | Notes |
| --- | --- | --- | --- |
| 2 | Audit the old project, preserve content and addresses | ✅ | [MIGRATION.md](MIGRATION.md). Every old address still resolves. |
| 6 | Technology stack | 🟡 | Astro, TypeScript, Tailwind, Zod, Pagefind, Shiki, KaTeX in place. React, shadcn/ui, PDF.js, Mermaid, Electron, Vitest, Playwright not yet: see CLAUDE.md for why React is deferred. Tests use Node's built-in runner. |
| 7 | Monorepo | ✅ | pnpm workspaces. `packages/ui`, `markdown`, `design-tokens`, `utilities` not split out yet: the tokens live in the site's `global.css` until Studio needs to share them. |
| 8 | Content model | 🟡 | Semesters, subjects and resources with stable IDs and shared validation. A subject's files and videos are lists inside the subject, **not yet resources of their own**; teachers are a name on the subject, not an entity. |

## The public website (brief §9–13, 22–24, 28–30)

| What | State | Notes |
| --- | --- | --- |
| Brand: palette, logo, icons, self-hosted Inter / JetBrains Mono / Vazirmatn | ✅ | 2026-12-13: the owner's NoteX Violet brand kit (`assets/branding`): logo and symbol drawn inline so they follow the theme, favicons, web app manifest, share picture, Studio's wordmark and installer icon. Obsidian-based palette: violet `#7852EE` / light violet `#A882FF`, charcoal `#222222`, white; both violets pass AA for text. |
| Light / dark / system theme, remembered | ✅ | |
| Navigation: logo, Semesters, Subjects, About, search, theme, breadcrumbs + Back | ✅ | "Home" is the logo. "All resources" page ⬜. |
| Homepage | 🟡 | Tagline, search, current semester, latest notes, semester journey with real progress. Kept deliberately short. Statistics are on About. Featured subjects / categories ⬜ (simplicity). |
| Semester page | 🟡 | Heading, facts, subject cards. Timeline, filters, previous/next semester ⬜. |
| Subject page | 🟡 | Notes, slides & files, videos as tabs. (2026-12-07: the tabs did nothing when pressed, a script error; fixed, and opening a `#files` link no longer scrolls past the title.) Timeline/grid views, filters by type/tag, week navigation ⬜. |
| Design pass ("unslop", 2026-12-07) | ✅ | Site and Studio together: grey surfaces, purple only for what is chosen or pressed, one type scale, lecture numbers as quiet labels instead of purple pills, plainer copy. Rules in CLAUDE.md under "The look". |
| Note reading page | 🟡 | (2026-12-07: "On this page" marked the section above the one pressed; fixed, with a glide to the heading, a reading-progress rail and a moving marker. 2026-12-12: the rail's ink left a gap going up; now moves in step with the marker.) Title, date, reading time, table of contents with active section, previous/next, copy link (2026-12-12: without the #section), copy code, **Download PDF: a real PDF per note, made at build time (2026-12-12); 2026-12-21: a dialog with A4/A5 and normal/large text, a Notion-like layout with only the page number, right-to-left headings**, RTL, maths, code, tables. Callouts ✅ (2026-12-07: nine kinds with their own icon and tint, both ways of writing them, fold with a slide, open when printed). Left sidebar, progress bar, font size control, distraction-free mode, tags, related resources, Mermaid ⬜. |
| Search (§10) | 🟡 | 2026-12-13: on the live site a first search on a slow connection showed nothing while the engine downloaded; now it starts loading when the search button is pointed at, says "Searching…" at once, shows the first results before the rest, and says when the connection is the problem. Command palette, Ctrl/Cmd+K, `/`, arrows, Enter, Esc, full-text with highlighted matches (Pagefind), recent searches on the device. Filters and grouped results ⬜. |
| Title transitions (owner's request) | ✅ | A semester's, subject's or note's title grows into the next page's heading. 2026-12-11: only the pressed title travels (before, every title on the page was its own layer). |
| Motion (owner's request, 2026-12-11) | ✅ | Direction-aware page transitions, lists that cascade in, card lift and press, sliding tab underline, theme switch as a circle, a loading line for slow pages. All off under reduced motion. 2026-12-26: the animated logo (Rive) in the header and in Studio (Welcome, sidebar; busy while publishing). The file still carries Rive's free-plan splash screen, which shows in Studio. |
| PDF viewer (§11) | 🟡 | 2026-12-21: slides and files open in NoteX's own viewer (PDF.js): full screen, page count, zoom, Download, offline too. Search, thumbnails, jumping to a page ⬜. |
| Videos (§12) | 🟡 | YouTube, click-to-load, no autoplay. Playlists, local video, metadata ⬜. |
| Visitor features (§13): bookmarks, progress, continue reading, export/import | ⬜ | |
| PWA / offline | ✅ | 2026-12-26: opens at once with the saved page, and swaps in a newer one by itself. 2026-12-21: an Install app button (the browser's prompt on Android and computers, the steps on iPhone). The app opens with no connection: every page and note opened, with all its pictures, and every slide, file or note PDF opened (PDFs in the phone's database, IndexedDB). In the installed app the current semester is saved whole: by itself on Wi-Fi, through "Download for offline" where Wi-Fi can't be told (iPhones) or on mobile data. Saved copies are renewed when the site changes and deleted when things leave it. **Not yet tried on a real iPhone or Android phone.** Offline search only covers searches made before. |
| Responsive, keyboard, reduced motion | 🟡 | Built in and spot-checked; no formal accessibility audit. |
| Localised interface strings (§24) | ⬜ | Content can be English, Dari or Pashto with correct direction; the interface is English only. |
| SEO (§30) | 🟡 | Titles, descriptions, canonical URLs, Open Graph. Sitemap, robots.txt, structured data, social images ⬜. |
| Performance (§28) | 🟡 | Static, almost no client JavaScript, self-hosted fonts. 2026-12-12, for slow networks: responsive pictures in several widths (notes too), prefetch on hover/touch, offline cache, a day of HTTP caching for slides and PDFs, smaller video posters. **Lighthouse not measured.** |

## NoteX Studio (brief §14–21, 25–27) — 🟡 usable

Steps 1–3 below are done (2026-12-05) and were tested in a browser and as a
real Electron window. The rest is not started. In build order:

1. ✅ Electron shell with a locked-down preload API; choose and validate a workspace folder (remembered between launches). Creating a new empty workspace ⬜.
2. ✅ Dashboard with real counts, storage used, and what needs attention.
3. ✅ Semesters and subjects: create, edit, reorder, delete to trash. **Icon
   picker over the Lucide library (2,271 icons, searchable), custom SVG upload,
   colour picker, cover picker with image import.** Also a subject's **slides
   and files** (drag-and-drop import copied into `assets/documents`, titles,
   dates, order, removal to trash, a warning over 50 MB) and **videos** (paste a
   YouTube link). Archiving ⬜.
4. 🟡 Note editor. Done: create, edit and delete notes; **a rich editor
   (TipTap, 2026-12-07) that shows the note as the site will, with a `/` menu
   for every block, a menu over selected text, table controls, formulas edited
   in place, callouts with a kind picker, Markdown shortcuts, pasting Markdown
   and pictures**; a plain Markdown view with a toolbar as the fallback; Markdown
   stays what is stored, and every note in the library is round-trip tested
   (`tests/editor.test.ts`); picture import; word count and reading time;
   unsaved text kept and offered back after a crash; refusal to overwrite a file
   changed outside Studio. **Not done: Mermaid, find and replace, block drag
   handles, tags and related resources in the form.**
5. Media library with hashing and safe import.
6. 🟡 Git. **Done (2026-12-11): automatic publishing** (the owner chose automatic over separate explicit actions): every change is committed and pushed a few seconds later, only the library's folders, with a status line, Publish now, and an on/off switch. Not done: a diff or history view.
7. Calendar, drafts lifecycle, backups, settings.
8. ✅ Windows installer: `npm run dist` → `apps/studio/release/NoteX-Studio-Setup-<version>.exe` (NSIS, per-user, unsigned). 1.1.0 (2026-12-26): own dropdowns, calendar, number fields, switches, questions and hints instead of the system's; floating scrollbars; says so when the folder isn't on the website's branch; asks before closing on an unsaved note; one window at a time. 1.1.1 (2026-12-26): the logo builds itself from the first moment (no black box), and the window opens in the theme last used. 1.1.2 (2026-12-26): an icon of its own (dark tile, violet edge); changes made without internet stay on the computer until Publish is pressed. 1.1.3 (2026-12-26): search everything (Ctrl+K): the text of every note, titles, teachers, rooms, files, videos.

## Quality and operations

| Brief § | What | State |
| --- | --- | --- |
| 27 | Security headers on the site (`netlify.toml`); no raw HTML scripts in content | 🟡 |
| 31 | `netlify.toml` for the monorepo | ✅ written; its install command verified locally (it was failing under pnpm 12 until `allowBuilds`); **not yet deployed** |
| 33 | Tests | 🟡 Unit tests of the schema, the real library, the editor round trip, and publishing (against local test repositories). No end-to-end tests. |
| 34 | GitHub Actions | ⬜ |
| 35 | Docs | 🟡 README, CLAUDE, ROADMAP, ARCHITECTURE, CONTENT_FORMAT, MIGRATION, DEPLOYMENT. Studio guide, SECURITY, TROUBLESHOOTING, CHANGELOG ⬜ |
| 37 | Acceptance scenario | ⬜ Needs Studio. |

## Suggested next steps

1. Decide the fate of the old folder: this project does not replace it until it is deployed.
2. Studio steps 1–3 (they give back a graphical way to add content, with the icon and colour pickers).
3. Sitemap + robots.txt, then a Lighthouse run.
4. PDF viewer and visitor bookmarks.
