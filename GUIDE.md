# NoteX: the guide

Everything you need to use this project: what it does, how to run it, how to
add content, and how to publish. Written for the owner, not for a developer.

- [What is in this folder](#what-is-in-this-folder)
- [Before you start (once)](#before-you-start-once)
- [The website](#the-website)
- [NoteX Studio (the admin app)](#notex-studio-the-admin-app)
- [Adding content, step by step](#adding-content-step-by-step)
- [Publishing](#publishing)
- [All commands](#all-commands)
- [When something goes wrong](#when-something-goes-wrong)
- [What is not built yet](#what-is-not-built-yet)

---

## What is in this folder

Two programs that share one library of content:

| | What it is | Who uses it |
| --- | --- | --- |
| **NoteX** | The public website: your notes, slides and videos | Anyone |
| **NoteX Studio** | A desktop app for managing that content | Only you, on your computer |

The library itself is two folders. Everything published comes from them:

- `content/` — semesters, subjects and notes
- `assets/` — slides, PDFs and cover images

You never need to edit those folders by hand: Studio does it. But they are
plain files, so nothing is locked inside an app.

---

## Before you start (once)

1. Install **Node.js 24 or newer** from https://nodejs.org, and **Git** from
   https://git-scm.com (Studio uses Git to publish).
2. Open a terminal in this folder (`D:\Kardan University\notex-platform`).
3. Install the project's parts:

   ```
   corepack pnpm install
   ```

4. Download the desktop app's engine (about 100 MB, once):

   ```
   node apps/studio/node_modules/electron/install.js
   ```

Every command in this guide starts with `corepack pnpm`. That is deliberate:
`corepack` comes with Node, so there is nothing else to install.

---

## The website

### Run it on your computer

```
corepack pnpm dev:web
```

Then open **http://localhost:4321** in a browser. It updates by itself as
content changes. Stop it with `Ctrl+C` in the terminal.

### What it has

**Finding things**

- A header with three links: **Semesters**, **Subjects**, **About**.
- **Search** (the box in the header, or press `Ctrl+K` or `/` anywhere). On the
  published site it searches the full text of every note and highlights the
  matching words. It remembers your recent searches on your device.
- A **Back** button and a trail (Semesters / Semester 4 / Subject) on every
  inner page.

**Pages**

- **First page:** the tagline, search, the semester you are studying now with
  its subjects, the five latest notes, and every semester with a progress bar.
- **Semesters:** each semester with its status (Completed, Current, Upcoming).
- **A semester:** its subjects as cards with cover images.
- **Subjects:** every subject on one page, newest semester first.
- **A subject:** tabs for **Notes**, **Slides & files** and **Videos**. A tab
  only appears if the subject has something for it.
- **A note:** a clean reading page with the date and reading time, an
  "On this page" outline that follows your reading, previous/next lecture
  links, **Download PDF**, **Copy link**, and a copy button on code blocks.
  - **Download PDF** downloads a real PDF of the note (A4, with the subject
    and lecture at the top of each page and page numbers), named like
    "Web Technologies - Lecture 3 - Closures.pdf". The PDFs are made when the
    site is built, so a note's PDF is ready a few minutes after you publish it.
  - **Copy link** copies the note's address (without the section you last
    jumped to).
- **About:** what the site is, with counts taken from the real content.

**Reading**

- Formulas (LaTeX), tables, code with colours, pictures.
- Dari and Pashto notes are laid out right to left in a suitable font; code
  inside them stays left to right.
- Light and dark themes. The site follows your system, and the sun/moon button
  switches and remembers.
- Works on phones: the header links move under the bar, tables become stacked
  cards, nothing scrolls sideways.

**On slow or no internet**

- Pages and notes you've opened before open at once next time, and keep
  working with no connection at all. When the connection is good you always
  get the newest version; when it's slow (over about 3 seconds), the saved copy
  is shown instead of a blank screen.
- Pictures come in the size your screen needs: a phone downloads a small one.
- A page starts loading when you hover over (or touch) its link, so it's
  usually there by the time you open it.
- Slides and PDFs you've opened are kept by the browser for a day, so opening
  one again doesn't download it again.

**Movement**

- When you open a semester, subject or note, its title grows from where you
  clicked into the heading of the next page, and shrinks back when you return.
- Going deeper, the page you leave drifts up and the next one rises into
  place; going back (the browser's Back, the **Back** button or the trail),
  the movement runs the other way.
- Going back to a list from an item far down it, the list opens at that item,
  so you can see the title land and carry on where you were.
- Scrolling with the mouse wheel or a trackpad glides smoothly (phones keep
  their own touch scrolling). Pressing a section in "On this page" glides
  there the same way; the marker beside the list slides along as you read.
- Lists (subjects, notes, semesters) come up one after another when a page
  opens. Going back, the page returns as it was, without replaying that.
- Cards lift a little under the mouse and give when pressed; buttons give too.
- The tab underline on a subject's page slides to the tab you choose, and the
  section rises in.
- Switching between light and dark opens the new theme as a circle from the
  sun/moon button.
- A page that takes a moment to load shows a thin line along the top.
- If your computer is set to reduce motion, all of this is switched off.

**Other**

- Videos load from YouTube only when you press play.
- A file that is listed but missing shows "Not uploaded yet" instead of a
  broken link.
- All the old addresses still work (`/semesters/semester-4/web-technologies/lecture-3`,
  `/materials/...`).

### See it exactly as it will be published

```
corepack pnpm build:web
corepack pnpm preview:web
```

The first command checks the content, builds the site and its search index.
The second serves that built site at http://localhost:4321. Full-text search
only works here and on the published site, not in `dev:web`.

---

## NoteX Studio (the admin app)

### Install it

```
npm run dist
```

Run this from the project root after installing dependencies on the target computer.
Find the result in `apps/studio/release/`.

**Mac** — Open `NoteX-Studio-<version>-<arch>.dmg` and drag Studio into Applications.
Use native Node.js and install dependencies on that Mac to build for Apple Silicon
(`arm64`) or Intel (`x64`). The app is signed locally with an ad hoc signature.
It lacks Apple Developer ID signing and notarization, so macOS may block copies
downloaded from another computer.

**Windows** — Double-click `NoteX-Studio-Setup-<version>.exe` and choose where to install.
The unsigned installer may trigger a SmartScreen warning.

When Studio asks for a library, choose the project folder containing both
`content` and `assets`. It remembers your choice.

To update Studio later, run `npm run dist` again and install the new setup
over the old one.

### Run it without installing (while changing Studio itself)

```
corepack pnpm dev:studio
```

A desktop window opens on this folder's library. Quit with ⌘Q on Mac or close the window on Windows.

You can also run `npm start` from `apps/studio`. This rebuilds the interface before opening Electron.

### What it has

**Dashboard**

- Counts of semesters, subjects, notes, files and videos, and space used.
- **Needs attention:** anything that would stop publishing, and files that are
  listed but missing.
- Buttons to create a semester or a subject.

**Semesters**

- Create, edit and delete (delete only when it has no subjects).
- Name, number, status, credits, total fee, and a tick box for whether the fee
  is shown on the public site.
- Arrows to change the order.

**Subjects**

- Tabs across the top to pick the semester.
- Create, edit, reorder and delete.
- Name, teacher, room, day.
- **Icon:** choose from a library of 2,271 icons (type to search: "book",
  "atom", "code"…), or open **My icons** and press **Add an SVG** to use your
  own. Unsafe SVG files are refused.
- **Colour:** ten presets, **Any colour** for a custom one, or **Site colour**
  for the default purple.
- **Cover image:** pick an existing one or **Add an image**.
- A preview at the top of the form shows how the subject will look on the site.

**Content** (notes, slides and videos of one subject)

Pick a subject from the list, then a tab:

- **Notes**
  - **New note** opens the editor with the next lecture number and today's
    date already filled in.
  - The editor shows the note as it will look on the site, and you edit it in
    place. Type `/` for a menu of everything you can add (headings, lists,
    tables, formulas, callouts, pictures); select text to make it bold,
    italic, a link or a formula. **Markdown** shows the plain text instead.
  - **Details** (click to open): lecture label, date, position in the list,
    language, status and description.
  - Status **Draft** or **Archived** keeps a note off the site.
  - `Ctrl+S` saves. `Ctrl+B` and `Ctrl+I` make bold and italic.
  - If the app closes before you save, what you typed is offered back next
    time.
  - If the note's file was changed somewhere else while you had it open,
    Studio asks before replacing it.
- **Slides & files**
  - Drag files onto the box, or press **Choose files**. They are copied into
    the library, so the originals can be moved or deleted.
  - Edit a title or date in place; it saves when you leave the field.
  - Arrows reorder; the bin removes.
  - Files over 80 MB are refused; over 50 MB you get a warning.
- **Videos**
  - Paste a YouTube link and a title, press **Add video**.
  - Rename, reorder and remove the same way.

**Search** (`Ctrl+K`, or the box under the logo)

- Type any word. It looks through every note's text and title, subjects
  (teacher, room and day too), semesters, slides and files by their titles,
  and videos. Half a word is enough, and a small spelling mistake still finds
  it.
- Add words to narrow it down: `course policy web`.
- The arrow keys and `Enter` open a result, or press it. A note opens at the
  place that was found, marked.
- What is written inside PDF and PowerPoint files is not searched.

**Safety**

- Nothing is erased. Whatever you delete is moved to `.notex/trash` inside this
  folder, under the date and time. To get something back, move it from there
  to where it was.
- Studio works without the internet. Only YouTube thumbnails and publishing
  need a connection. Changes made offline are saved on this computer and wait
  there until you press **Publish now**.

**Publishing** (bottom of the sidebar)

- Every change you make (a note saved, a file added, a subject edited) is sent
  to GitHub a few seconds later, and Netlify updates the website a few minutes
  after that. See [Publishing](#publishing).
- The sidebar says where that stands: **Publishing in a moment…**,
  **Publishing…**, **Published 2 min ago**, or what went wrong.
- **Publish now** sends straight away. Untick **Publish changes
  automatically** to collect many edits and send them together with
  **Publish now**.

---

## Adding content, step by step

**A new semester:** Studio → Semesters → New semester → fill in → Create.
Set its status to **Current** when you start it, and the old one to
**Completed**. The website's first page follows that.

**A new subject:** Studio → Subjects → pick the semester tab → New subject →
name, teacher, icon, colour, cover → Create subject.

**A new note:** Studio → Content → pick the subject → New note → write →
`Ctrl+S`. A few minutes later it is on the website.

**Slides:** Studio → Content → pick the subject → Slides & files → drag the
files in.

**A video:** Studio → Content → pick the subject → Videos → paste the link.

To check your work, run `corepack pnpm dev:web` in a second terminal and look
at the site while you edit.

---

## Publishing

Once set up, **publishing is automatic**: save a note in Studio and it is on
the website a few minutes later.

```
Studio saves → a few seconds later it sends the change to GitHub
             → Netlify sees it and rebuilds the site (2–4 minutes)
```

Studio only sends the library (`content/`, `assets/` and subject icons). If
you change the website's code, commit and push that yourself.

### Setting it up (once)

1. Check everything is valid and builds:

   ```
   corepack pnpm validate:content
   corepack pnpm build:web
   ```

2. **Done on 12 December 2026:** this folder is on GitHub at
   https://github.com/khalidrahmanhanify/notex-platform. (For reference, it
   was: create a new **empty** repository on github.com, then link this
   folder to it and send everything.)

   ```
   git remote add origin https://github.com/<you>/<repository>.git
   git push -u origin main
   ```

   A GitHub sign-in window opens the first time: sign in once. The folder
   holds about 200 MB of slides, so this first push takes a while.

3. **Done on 12 December 2026:** Netlify builds this folder as the site
   `notex-kardan` (https://notex-kardan.netlify.app). (For reference: Add new
   project → Import an existing project → GitHub → `notex-platform`, and for
   "Project to deploy" choose **Other (configure manually)**: the file
   `netlify.toml` in this folder tells Netlify the rest.)

4. Wait for the deploy to finish, then check the live site: the first page, a
   note, a PDF, and search.

If a deploy is ever wrong: Netlify → Deploys → choose the previous one →
**Publish deploy**. The old site is back at once.

### After that

Nothing to do. Watch the bottom of Studio's sidebar if you want to know where
an update is. Without internet, your changes stay on this computer: press
**Publish now** when you're connected. If something else went wrong, it says
what (the GitHub sign-in, a dropped connection, or changes made on github.com
that clash with yours) and tries again by itself every two minutes.

Each publish is one Netlify build. For a long editing session, untick
**Publish changes automatically** and press **Publish now** when you're done.

Drafts stay off the site (they are sent to GitHub, but the site never shows
them). The trash and anything in `.notex/` are never sent.

More detail: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## All commands

Run these in `D:\Kardan University\notex-platform`.

| Command | What it does |
| --- | --- |
| `corepack pnpm install` | Installs the project's parts (once, and after updates) |
| `corepack pnpm dev:web` | The website on your computer, at http://localhost:4321 |
| `corepack pnpm dev:studio` | Opens NoteX Studio |
| `corepack pnpm build:web` | Checks the content and builds the site into `apps/web/dist` |
| `corepack pnpm preview:web` | Serves the built site, with full-text search |
| `corepack pnpm validate:content` | Checks every semester, subject and note, and lists missing files |
| `corepack pnpm test` | Runs the automatic tests |
| `corepack pnpm build:studio` | Builds Studio without making an installer |
| `npm run dist` | Builds Studio and makes its macOS disk image or Windows installer in `apps/studio/release/` |

---

## When something goes wrong

| What you see | What to do |
| --- | --- |
| `pnpm is not recognized` | Put `corepack` in front: `corepack pnpm …` |
| Studio's window doesn't open, or "Electron failed to install" | Run `node apps/studio/node_modules/electron/install.js` once |
| `validate:content` lists problems | Each line names the file and what is wrong. Open that item in Studio and fix it |
| "Not uploaded yet" on the site | The file is listed but isn't in the library. Add it in Studio → Content → Slides & files, or remove the entry |
| Search finds nothing in `dev:web` beyond titles | Expected. Full-text search needs `build:web` then `preview:web` |
| Port 4321 is in use | Another copy is running. Close that terminal, or stop it with `Ctrl+C` |
| Deleted something by mistake | Look in `.notex/trash/<date and time>/` and move it back |
| Studio says "Not linked to GitHub" | Do [Setting it up](#setting-it-up-once) above |
| Studio says GitHub didn't accept the sign-in | In a terminal in this folder run `git push` once and sign in in the window that opens |
| Studio says "No internet" or "Couldn't reach GitHub" | Your changes are safe on this computer. Press **Publish now** when you're connected |
| The website didn't change after publishing | Netlify takes a few minutes. If a deploy failed, Netlify → Deploys shows why (usually a problem `validate:content` also reports) |
| "Windows protected your PC" when installing Studio | The installer isn't signed. **More info → Run anyway** |
| A note looks wrong on the site but right in Studio | Run `corepack pnpm build:web`; if it fails, the message says which note |

---

## What is not built yet

So nothing here surprises you:

- **In Studio:** a media library, calendar, backups screen and settings
  screen. Publishing has no history view (GitHub's history is the record), and
  Studio does not update itself: run `npm run dist` and reinstall.
- **On the website:** a built-in PDF viewer (PDFs open in the browser's own),
  bookmarks and reading progress, filters and timeline views, and a translated
  interface.
- **Publishing:** tested on this computer against a test repository; the
  GitHub repository and the Netlify link have to be made once (see
  [Setting it up](#setting-it-up-once)).

Two things in the content need your decision:

- **Semester 1** lists a single subject whose files belong to another subject.
  Tell whoever works on this next what Semester 1 really contained.
- **Six listed files are missing.** The dashboard's "Needs attention" names
  them.

For anyone continuing the work: `CLAUDE.md` explains how the project is put
together, and `docs/ROADMAP.md` lists what is done and what is left.
