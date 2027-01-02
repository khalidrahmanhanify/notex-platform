# NoteX

**Learn. Organize. Share.**

A personal university library, published as a website: lecture notes, slides
and videos, organised by semester and subject.

This repository holds the content, the public website, and NoteX Studio, the
desktop app for managing the content. Studio publishes by itself: a note saved
there is on the website a few minutes later. See
[docs/ROADMAP.md](docs/ROADMAP.md) for exactly what exists, and
[GUIDE.md](GUIDE.md) for how to use it.

## Run it

You need [Node.js](https://nodejs.org) 24 or newer. Nothing else: `corepack`
comes with Node and provides `pnpm`.

```
corepack pnpm install
corepack pnpm dev:web
```

Then open http://localhost:4321.

| Command | What it does |
| --- | --- |
| `corepack pnpm dev:web` | The site, live, reloading as files change |
| `corepack pnpm build:web` | Checks the content, then builds the site and its search index into `apps/web/dist` |
| `corepack pnpm preview:web` | Serves the built site, exactly as it would be published |
| `corepack pnpm validate:content` | Checks every semester, subject and note |
| `corepack pnpm test` | Runs the tests |
| `npm run dist` | Builds a macOS disk image or Windows installer for NoteX Studio in `apps/studio/release/` |

## Add or change content

Everything published lives in two folders:

- `content/`: semesters, subjects and notes, as small JSON and Markdown files.
- `assets/`: slides, PDFs and cover images.

[docs/CONTENT_FORMAT.md](docs/CONTENT_FORMAT.md) shows each kind of file with
an example. After changing anything, run `corepack pnpm validate:content`: it
says precisely what is wrong, if anything is.

## Documentation

| File | What it covers |
| --- | --- |
| [CLAUDE.md](CLAUDE.md) | Start here: what is built, what is not, and why things are the way they are |
| [docs/ROADMAP.md](docs/ROADMAP.md) | The original brief, section by section, with what is done |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the pieces fit together |
| [docs/CONTENT_FORMAT.md](docs/CONTENT_FORMAT.md) | The files content is made of |
| [docs/MIGRATION.md](docs/MIGRATION.md) | How the old site's content was brought over, and what was found |
| [GUIDE.md](GUIDE.md) | Using the site and Studio, for the owner |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Publishing: Studio → GitHub → Netlify |
