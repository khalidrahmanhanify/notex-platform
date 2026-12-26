# Publishing: Studio → GitHub → Netlify

```
add or change a note in NoteX Studio
        → Studio saves it, waits a few seconds, records it with Git and pushes it to GitHub
        → Netlify sees the push, builds the site (about 2–4 minutes)
        → https://notex-kardan.netlify.app shows it
```

Nothing has to be done by hand after the one-time setup below. Studio's
sidebar says where things stand ("Publishing in a moment…", "Published 2 min
ago", or what went wrong), has a **Publish now** button, and a **Publish
changes automatically** switch for when you want to make many edits and send
them together.

## What Studio sends, and what it never sends

Studio only ever records and pushes the library's own folders:

- `content/` (semesters, subjects, notes and their pictures)
- `assets/` (slides, PDFs, covers)
- `apps/web/src/icons/` (subject icons you imported)

Code, settings and anything else in the folder are left exactly as they are,
even if they are changed or staged. Changes to code are committed and pushed
by hand, as usual (`git add … && git commit && git push`).

Each update gets a message that says what changed, for example
`Add note: semester-4/web-technologies/lecture-12`, so GitHub's history reads
like a log of the library.

If GitHub has changes this computer doesn't (made on another computer or on
github.com), Studio brings them in first and then sends its own. If the same
file was changed in both places, it stops and says so; nothing is lost.

If there is no internet, the change stays saved on the computer until
**Publish now** is pressed, also after Studio was closed and opened again.
Then changes go out by themselves as before. Closing Studio
right after a change sends it first (it waits up to 20 seconds).

The code is `apps/studio/electron/services/publish.ts`; its tests are
`tests/publish.test.ts` (they use a throwaway local repository, never GitHub).

## One-time setup

### 1. Put this folder on GitHub

**Done (2026-12-12):** https://github.com/khalidrahmanhanify/notex-platform,
public, branch `main`. For a fresh setup elsewhere: create an **empty**
repository on github.com (no README, no licence), then in this folder:

```
git remote add origin https://github.com/<you>/<repository>.git
git push -u origin main
```

The first push uploads everything, including ~200 MB of slides and PDFs, so it
takes a while. GitHub refuses single files over 100 MB; none is close.

The first time Git pushes, **Git Credential Manager** opens a GitHub sign-in
window. Sign in once; Studio uses the same sign-in from then on.

### 2. Point Netlify at it

**Done (2026-12-12):** a new Netlify site, `notex-kardan`
(https://notex-kardan.netlify.app), builds `khalidrahmanhanify/notex-platform`,
branch `main`. Its first deploy (commit `711f984`) was checked: the first
page, a note, a PDF under `/materials/`, the security headers and search all
work. The old site `the-notex` was left as it was, still built from
`khalidrahmanhanify/NoteX`.

How it was set up, for a fresh setup elsewhere: Netlify → Add new project →
Import an existing project → GitHub → `notex-platform`. Netlify finds several
projects in the monorepo and offers `apps/studio` first: choose **Other
(configure manually)** so the base directory stays the repository root and
`netlify.toml` here sets the build (command, `apps/web/dist`, Node 24).

Still open: the site's own address in the code (`site` in
`apps/web/astro.config.mjs` and `url` in `content/settings/site.json`) is
`https://the-notex.netlify.app`, so canonical links and shared-link previews
point at the old site. Either change both to `https://notex-kardan.netlify.app`,
or rename the old site in Netlify and give the new one the `the-notex` name.

If something is wrong, Netlify → Deploys → pick the last good deploy →
**Publish deploy** puts it back at once.

### 3. Install Studio

```
npm run dist
```

makes `apps/studio/release/NoteX-Studio-Setup-<version>.exe`. Run it, then open
NoteX Studio and choose this folder as the library (the one with `content` and
`assets` in it). See [GUIDE.md](../GUIDE.md) for using it.

The installer isn't code-signed (that needs a paid certificate), so the first
time Windows may show "Windows protected your PC": **More info → Run anyway**.

Studio needs **Git** installed (https://git-scm.com) to publish; everything
else works without it.

## What Netlify runs

`netlify.toml` at the project's root:

- build command: `corepack enable && pnpm install --frozen-lockfile && pnpm build:web`
- publish folder: `apps/web/dist`
- Node 24; the Electron program is not downloaded (Netlify doesn't need it)

`build:web` validates the content (a problem fails the build, loudly, and the
live site stays as it was), copies documents into place, builds the site and
writes the search index. Only `apps/web/dist` is published: no source, no
Studio, nothing from `.notex/`.

## Limits to keep in mind (free plans; check current numbers)

- Netlify counts **build minutes** and **bandwidth** per month. Each push is
  one build of a few minutes; Studio's few-second wait already turns a burst
  of edits into one push. Turn "Publish changes automatically" off for a long
  editing session and press **Publish now** at the end to save build minutes.
- PDFs are the bandwidth cost: ~200 MB of them are served from the site.
- Videos are on YouTube and cost nothing to serve. Don't put lecture videos in
  the repository.

Free alternatives that can host the same `dist` folder: Cloudflare Pages,
GitHub Pages.
