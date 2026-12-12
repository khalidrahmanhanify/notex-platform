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
`npm run dist` (from the project's root) makes the Windows installer in
`release/`. How it is put together is in the project's
[CLAUDE.md](../../CLAUDE.md) under "NoteX Studio".
