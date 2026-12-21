# NoteX as an installable app that works offline

Date: 2026-12-21. Owner's request, in their words: "I want the images to be
cached once seen and also the notes as well … even if it changes it should
renew the cache data … there should be an install app option … both on
iphone and android and the app must load offline … it should show the images
and the other things as well like the notes and the pdfs … for the pdfs and
other things use db on the phone."

## Why

NoteX is read by students on slow or missing connections (CLAUDE.md, "Slow
networks"). They need their notes, the notes' pictures and the PDFs whether
or not the network answers, and they want NoteX on their phone's home screen
like any other app.

## What the owner decided

1. **Install button** on the site, for iPhone and Android.
2. **The current semester is saved whole, in the installed app, on Wi‑Fi.**
   "Current" is the semester marked current (`status: "active"`,
   `library.current` in `apps/web/src/lib/library.ts`; today Semester 4). When
   another semester is marked current, it becomes the one saved whole, with no
   code change. "Whole" means: its notes, every picture in them, its slides
   and files (`/materials/…`), and every note's PDF (`/pdf/…`). About 60 MB
   of slides and PDFs plus ~25 MB of note PDFs today.
3. **Other semesters: only what is opened is saved.** A note opened is saved
   with all its pictures. A slide or file opened is saved.
4. **On mobile data, nothing is downloaded in the background, not even the
   current semester.** Only what the person opens is saved. (The owner wrote
   "if it is wifi not cellular"; read, and confirmed by the plan the owner
   accepted, as "on mobile data, only what is viewed".)
5. **Where the app can't tell Wi‑Fi from mobile data (iPhones, Firefox,
   desktop browsers), it acts as if on mobile data,** and the current
   semester's page offers a button, "Download for offline · <size>", that
   saves the whole semester when pressed.
6. **Note PDFs matter and are not skipped:** they are part of "the current
   semester whole", and a note's PDF is saved along with its note (see
   "My calls" for mobile data).
7. **PDFs are stored in the phone's database** (IndexedDB), as asked.
8. **Saved copies are renewed when the site changes**, and removed when the
   thing is removed from the site.

## Goals

- Installable from the site: Android (Chrome, Edge, Samsung Internet) and
  computers through the browser's own install prompt; iPhone through a short
  card explaining Share → Add to Home Screen (Apple gives websites no prompt).
- The installed app opens with no connection at all, styled, with its fonts,
  and shows every saved page, note, picture and PDF.
- What someone sees is kept: a note opened is saved with **all** its pictures,
  including ones lower down that were never scrolled to (today pictures are
  `loading="lazy"`, so they are only fetched when scrolled to).
- Pictures work offline at any screen size: a picture saved at one width is
  shown when the page asks for another width of the same picture.
- The site's look (styles, scripts, fonts for Latin text, icons) and the
  main pages (home, semesters, subjects, about, the offline page) are saved
  on the first visit, not from the second page on as today. On iPhone the
  installed app has storage of its own, apart from Safari, so this is what
  makes its first offline opening work.
- Saved copies follow the site: whatever changed is fetched again, whatever
  was removed is deleted, and nothing outdated is left filling the phone.
- Offline, a note or file that is not saved says "Needs a connection" instead
  of failing; a saved PDF opens from the phone's copy.

## Non-goals

- YouTube videos offline (they stream from YouTube).
- Offline search beyond what works today (searches made before). The search
  index is not downloaded in the background.
- An in-app PDF viewer (on the roadmap, separate work). PDFs open the way the
  phone normally opens them.
- App-store apps (no native wrapper).
- Any background download in an ordinary browser tab: only the installed app
  downloads in the background. Ordinary visitors keep what they open.

## Anti-goals (would make this a failure even if it works)

- Using someone's mobile data for things they didn't open.
- Filling a phone with things that are no longer on the site.
- Breaking the site for people online: pages must still come fresh from the
  network whenever it answers (today's network-first rule with the 3.5 s
  patience stays).
- Extra visual noise. The owner's rule: simplicity wins; no new sections
  unless they remove a need elsewhere; violet only for what is chosen or
  pressed; no looping or pulsing motion.

## Constraints

- **Wi‑Fi detection:** only Chrome on Android exposes it
  (`navigator.connection.type`: `"wifi"`, `"ethernet"`, `"cellular"`, …).
  Everywhere else the type is unknown, which counts as mobile data (decision
  5). `navigator.connection.saveData` (Data Saver on) also counts as mobile
  data.
- **iPhone:** no install prompt; the installed app's storage is separate
  from Safari's and starts empty; Apple deletes website storage after 7 days
  without use, but not for apps added to the home screen.
- **Android PDFs:** Chrome on Android tends to hand a PDF link to the phone's
  downloader, which fetches the address itself and goes around the service
  worker, so it fails offline. Opening or downloading a saved PDF must
  therefore hand the phone the saved bytes (for example a `blob:` address
  with a file name), not the web address.
- **Service workers are stopped when idle** (about 30 s without events in
  Chrome): a long background download can't live in a loop inside the
  service worker alone.
- **The build:** `scripts/build/pdfs.ts` rewrites note pages after Astro
  (`data-pdf="pending"` → `"ready"`), so anything that fingerprints the built
  pages must run after it. `NOTEX_SKIP_PDF=1` builds have no `/pdf/` files
  and the list must then not mention them.
- **Today's page limit:** the service worker keeps at most 120 pages
  (`MAX_PAGES` in `public/sw.js`), fewer than the site's ~160. It has to go
  or rise, since the current semester alone is 60 notes plus its subject
  pages.
- **Netlify:** `netlify.toml` gives `/materials` and `/pdf` a day of HTTP
  caching and `/pdf` `Content-Disposition: attachment`; `/sw.js` is
  `no-cache`. The new list of everything must also be `no-cache` (so a cheap
  304 when unchanged).
- Everything stays plain scripts (no React on the site, CLAUDE.md), with no
  new runtime dependency unless it earns its place.
- Public addresses never change.

## Approaches considered

- **A. Extend the site's own service worker, with a list of everything made
  at build time and a small script in the page (chosen, my call: the owner
  left the how to me).** The service worker already exists and is small and
  well understood; the rules here (current semester only, Wi‑Fi only,
  PDFs in IndexedDB, renew by fingerprint) are specific to NoteX.
- B. Workbox or `@vite-pwa/astro`: generates a precache list for us, but
  precaching means "download everything listed at install", which is the
  opposite of most of these rules; the custom parts would fight the tool,
  and it adds a dependency.
- C. A native wrapper (Capacitor) published to the app stores: iPhone needs a
  paid Apple developer account and a Mac, and updates go through store
  review. Far beyond what was asked.

## The design

### The list of everything (`/offline.json`, made at build time)

A build step, run after the PDFs, writes one file listing every page,
picture, file and note PDF of the built site with a fingerprint (a hash of
its bytes) and its size, and says which belong to the current semester:

- pages: their address and fingerprint, and for each page the pictures it
  shows (the `/_astro/…` images in its HTML, every width);
- files: `/materials/…` address, fingerprint, size, semester;
- note PDFs: `/pdf/…` address, fingerprint, size, and the note they belong to;
- the site's own files to save on the first visit (styles, scripts, Latin
  fonts, icons, the main pages);
- which semester is current, and the total size of saving it whole.

### Saving

- **Pages and pictures** go in the browser's page store (Cache Storage),
  as today. **PDFs (slides, files and note PDFs)** go in IndexedDB, with
  their fingerprint, size and when they were saved.
- **First visit:** the service worker saves the site's own files and main
  pages when it installs.
- **A page opened** is saved (as today), and so is every picture the page
  shows, at the width this phone uses, including pictures not yet scrolled
  to. Offline, a request for one width of a picture is answered with any
  saved width of it.
- **A slide, file or note PDF opened** is saved in IndexedDB, on any
  connection (the person is already downloading it).
- **In the installed app, on Wi‑Fi:** the whole current semester is
  downloaded in the background, one thing at a time, notes and pictures
  first, then files and note PDFs. It stops when the connection drops or
  turns to mobile data and resumes later. It asks the browser to keep the
  storage (`navigator.storage.persist()`).

### Renewing and removing

Whenever the app opens with a connection, it fetches the list (a 304 when
nothing changed) and compares fingerprints with what is saved:

- removed from the site → deleted from the phone (any connection);
- changed, and small (pages, pictures) → fetched again on any connection;
- changed, and a PDF → fetched again on Wi‑Fi in the background, or the next
  time it is opened with a connection, or when the person presses the
  semester's download button.
- Opening anything with a connection always gives its current version and
  updates the saved copy.
- Old style and script files from earlier builds are deleted once nothing
  in the list uses them.

### What the person sees

- **Install button** in the top bar, beside the theme switch, the same size
  as it. Shown only when the browser can install the site and it isn't
  installed (never inside the installed app). Android and computers: opens
  the browser's install prompt. iPhone (Safari, and other iPhone browsers
  that offer Add to Home Screen): opens a small card with the two steps.
  No install button where installing isn't possible (Firefox on computers).
- **The current semester's page, in the installed app only,** shows one quiet
  line under its heading with the saving state:
  - on Wi‑Fi (Android): "Saving for offline… 23 of 186" → "Saved for offline";
  - where Wi‑Fi can't be detected, or on mobile data: a button
    "Download for offline · 85 MB" (the size of what is still missing);
    pressing it saves the whole semester, with the same progress line;
  - when saved: "Saved for offline".
- **Offline,** rows for notes and files that aren't saved are dimmed with
  "Needs a connection" instead of their date or "Download", and pressing one
  doesn't try to load it. Pages that aren't saved still show the existing
  offline page.
- **Opening a saved PDF offline:** on iPhone and computers it opens in the
  browser's viewer; on Android it is handed to the phone (saved to
  Downloads and opened in its PDF app). Online, opening a PDF works as it
  does now, and the copy is saved.

## My calls (the owner can change these)

- The how (approach A, above).
- On **mobile data**, a note's PDF is saved when "Download PDF" is pressed,
  not every time a note is opened (it can be ~400 KB per note); on Wi‑Fi,
  opening a note in any semester also saves its PDF.
- Small changes (pages, pictures) are renewed on any connection; changed
  PDFs on mobile data wait for Wi‑Fi, the next opening, or the button.
- Pages and pictures in Cache Storage, PDFs in IndexedDB: both are storage
  on the phone; Cache Storage is the one built for pages and is what the
  site uses today.
- The saving state appears on the current semester's page only, in the
  installed app only. No settings page and no "free up space" control.

## Left to the builder

- The file names, the shape of `/offline.json`, and where the page-side
  script lives.
- How the background download is driven (from the page, from the service
  worker, or both), as long as it survives the service worker being stopped
  and never runs on mobile data or in an ordinary browser tab.
- How a picture's width is chosen for saving, and how offline requests find
  another width of the same picture.
- How Android is handed a saved PDF.
- A way to pretend to be on Wi‑Fi or mobile data when testing on a computer.
- Tests: the list made at build time is unit-testable with `node --test`
  (every current-semester note, its pictures, files and PDF listed; a
  fingerprint changes when a file changes; no `/pdf/` entries in a
  `NOTEX_SKIP_PDF=1` build). The service worker is checked by hand in a
  browser against the built site (`build:web`, `preview:web`, opened at
  `http://127.0.0.1:4321`), offline included, at phone width, light and
  dark. Real iPhones and Android phones can't be tested here: the owner tries
  them after publishing.
- Updating CLAUDE.md ("Slow networks") and docs/ROADMAP.md ("PWA / offline").
