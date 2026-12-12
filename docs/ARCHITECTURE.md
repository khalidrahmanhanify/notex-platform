# Architecture

```
            content/  +  assets/          ← the only source of truth
                   │
     ┌─────────────┼──────────────────────┐
     │             │                      │
 validate.ts   apps/web (Astro)      apps/studio (planned)
     │             │                      │
     └── @notex/content-engine ───────────┘      reads + cross-file checks
                   │
          @notex/content-schema                  one set of Zod schemas
```

## One definition of the content

`packages/content-schema` exports `createSchemas(z)`. It takes a Zod instance
because Astro bundles its own (`astro/zod`), and schemas from two instances do
not mix. So:

- the **website** calls it with Astro's Zod in `apps/web/src/content.config.ts`
  (and swaps a subject's `cover` for Astro's `image()` so covers get resized);
- **validation, tests and Studio** go through `packages/content-engine`, which
  calls it with plain Zod and adds what a single file cannot know: that a
  subject's semester exists, that IDs and addresses are unique, that covers
  are present.

A build cannot publish content that validation rejects: `build:web` runs
`validate.ts` first and stops on any problem.

## How a page is made

1. `apps/web/src/content.config.ts` loads `content/**` with Astro's `glob`
   loader. Entry IDs are the file paths, lowercased.
2. `apps/web/src/lib/library.ts` is the only thing pages talk to:
   `getLibrary()` returns what is visible and published, in order, plus
   `subjectsOf`, `notesOf`, `current`, `latest`. It also builds every address
   and every transition name.
3. Pages under `apps/web/src/pages/` are static: one HTML file each at build.
4. `scripts/build/sync-assets.ts` copies `assets/documents` to
   `apps/web/public/materials` (git-ignored) so documents are served at the
   address they have always had.
5. After `astro build`, Pagefind reads the built HTML and writes the search
   index to `dist/pagefind`. Only elements marked `data-pagefind-body` are
   indexed: note bodies and the headers of subject and semester pages.

## The design

`apps/web/src/styles/global.css` holds:

- **tokens** as CSS variables, redefined under `[data-theme="dark"]`, and
  exposed to Tailwind through `@theme inline` (so `bg-surface`, `text-fg-2`,
  `border-line`, `text-primary` are the vocabulary);
- a few **component classes** used everywhere (`.wrap`, `.btn`, `.card`, `.rows`,
  `.row`, `.badge`, `.icon-chip`, `.tabs`, `.dialog`);
- **`.prose`**, how a rendered note looks;
- the **page transitions**.

Layout is written in the pages with Tailwind utilities.

The theme is `data-theme` on `<html>`, set by an inline script in
`layouts/Base.astro` before first paint. Anything with `data-theme-toggle`
switches it; anything with `data-search-open` opens search. Both are handled
by listeners on `document`, so they keep working across Astro's client-side
navigations without re-initialising.

## What client JavaScript there is

| Where | What |
| --- | --- |
| `layouts/Base.astro` (inline) | theme |
| `components/Search.astro` | the search palette |
| subject page | tabs, click-to-load videos |
| note page | copy buttons, active section in the outline, print, copy link |
| Astro's `ClientRouter` | page-to-page transitions |

No framework is hydrated.
