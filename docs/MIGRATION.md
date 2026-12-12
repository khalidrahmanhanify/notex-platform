# Migration from the old site

Done on 2026-12-05 by `scripts/migration/migrate.ts`, from
`D:\Kardan University\NoteX - Copy` (the redesigned Astro site, working tree
as of that day). The old folder was only read.

```
corepack pnpm migrate "D:/Kardan University/NoteX - Copy"
```

It can be run again: notes, files and videos keep the IDs they were given the
first time, and files already copied are skipped. **It overwrites the fields
of migrated notes with the old project's values**, so do not re-run it after
editing notes here unless the old project is still the one being edited.

## What went where

| Old | New |
| --- | --- |
| `src/data/semesters.json` (one file) | `content/semesters/<slug>.json` + `content/subjects/<semester>/<slug>.json` |
| a subject's `materials[]` | the subject's `files[]`; `/materials/x` → `documents/x` |
| a subject's `videos[]` | the subject's `videos[]` |
| `src/data/notes/<sem>/<subject>/*.md` | `content/resources/<sem>/<subject>/*.md` |
| notes' `images/` folders | beside the notes, unchanged |
| `public/materials/**` | `assets/documents/**` |
| `src/assets/images/subjectsCovers/*` | `assets/images/covers/*` |
| `src/icons/*.svg` | `apps/web/src/icons/*.svg` |

## What changed in a note's fields

| Old | New |
| --- | --- |
| *(none)* | `id`: a new UUID |
| `lecture: Lecture 9` | `lectureLabel: Lecture 9`, `lectureNumber: 9`, `slug: lecture-9` |
| `semester`, `subject` | `semesterId`, `subjectId: <semester>/<subject>` |
| `date` | `lectureDate` (normalised to `YYYY-MM-DD`) |
| `order` (higher first: Lecture 1 was 16) | `order` (**lower first**: Lecture 1 is 1) |
| *(none)* | `language`: `fa` if the note has more Arabic-script letters than Latin, else `en` |
| *(none)* | `type: lecture-notes`, `status: published`, `tags: []` |

The Markdown itself was not altered.

## Counts, checked after migrating

- 4 semesters, 19 subjects, 130 notes (the old project had 130 `.md` files).
- 244 documents (195 MB), 18 cover images, 23 icons.
- The built site has 157 pages; every note, subject and semester address of
  the old site exists in it, and `/materials/...` files are served unchanged.

## Addresses

Nothing moved, so no redirects were needed:

- `/semesters/<semester>` and `/semesters/<semester>/<subject>/`
- `/semesters/<semester>/<subject>/<lecture-n>`
- `/materials/<semester>/<subject>/<file>`

New pages: `/semesters`, `/subjects`, `/about`.

## Problems found in the old data

1. **Semester 1 is not real data.** Its only subject, "Biography of Prophet
   (PBUH)", pointed at Semester 2's notes folder and listed two of Object
   Oriented Programming's PDFs as its files. It was migrated as it stood
   (subject `semester-1/biography-of-prophet-pbuh`, no notes), because the old
   site has a page at that address. Needs the owner's decision.
2. **6 listed files do not exist**, including one whose path was `#`:
   run `corepack pnpm validate:content` to see them. The site shows "Not
   uploaded yet".
3. **One malformed date** (`2026-3-12`) was normalised.
4. Three subjects in Semester 2 have a single note each and two have none;
   that is how the old site was, not something lost.

## Not migrated

- The old project's browser admin (`admin/`): it writes the old format.
  NoteX Studio is to replace it.
- `README.md`, `.vscode/`, and build configuration: rewritten for this layout.
