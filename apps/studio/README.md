# NoteX Studio

The desktop app for managing a NoteX library. Started, not finished:
[docs/ROADMAP.md](../../docs/ROADMAP.md) says exactly what works.

```
corepack pnpm dev:studio      # opens the window on this project's library
corepack pnpm build:studio    # builds dist/ (the screens) and dist-electron/ (the app)
```

Today it can: open a library folder, show a dashboard, and create, edit,
reorder and delete semesters and subjects, including choosing a subject's
icon (from the bundled Lucide library or your own SVG), colour and cover; and
write and edit notes in a Markdown editor with a live preview.

It also manages each subject's slides, files and videos.

It publishes by itself: each change is sent to GitHub a few seconds later, and
Netlify rebuilds the site (see [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md)).
`npm run dist` (from the project's root) makes a macOS disk image or Windows installer in
`release/`. How it is put together is in the project's
[CLAUDE.md](../../CLAUDE.md) under "NoteX Studio".

From `apps/studio`, `npm start` builds both the interface and Electron code before opening the app. Quit with ⌘Q on macOS. See the [installation guide](../../GUIDE.md#install-it) for Mac build details.

To check startup on macOS without publishing changes, run this from `apps/studio` and inspect the dashboard screenshot in the temporary directory.

```sh
npm start -- --no-publish --workspace="$(cd ../.. && pwd)" --smoke="$TMPDIR/notex-studio.png"
open "$TMPDIR/notex-studio.png"
```
