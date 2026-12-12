# The content format

Everything the site publishes is in `content/` and `assets/`. The exact rules
are the schemas in `packages/content-schema/src/index.ts`; this page shows
what the files look like. Check your changes with:

```
corepack pnpm validate:content
```

## A semester: `content/semesters/<slug>.json`

```json
{
  "id": "semester-4",
  "number": 4,
  "name": "Semester 4",
  "slug": "semester-4",
  "status": "active",
  "credits": 17,
  "totalFee": 48600,
  "publishFee": true,
  "order": 4,
  "visible": true
}
```

- `status` is `upcoming`, `active` or `completed`. The `active` one is shown
  on the first page as "Studying now".
- `totalFee` appears on the site only while `publishFee` is `true`. The same
  goes for `gpa` and `publishGpa`.
- Optional: `academicYear`, `term`, `startDate`, `endDate`, `description`.
- `id` and `slug` are the same and are the semester's address
  (`/semesters/semester-4`). Do not change them once published.

## A subject: `content/subjects/<semester>/<slug>.json`

```json
{
  "id": "semester-4/web-technologies",
  "semesterId": "semester-4",
  "name": "Web Technologies",
  "slug": "web-technologies",
  "teacher": "Khalilullah Akbari",
  "room": "509",
  "day": "Wednesday",
  "icon": "javascript",
  "accentColor": "#E8A317",
  "cover": "../../../assets/images/covers/web-technologies.png",
  "order": 5,
  "visible": true,
  "files": [
    {
      "id": "3f0c…",
      "title": "Lecture 1",
      "path": "documents/semester-4/web-technologies/lecture-1.pdf",
      "date": "2026-08-26"
    }
  ],
  "videos": [
    { "id": "9a1b…", "title": "React in 100 seconds", "youtubeId": "Tn6-PIqc4UM" }
  ]
}
```

- `id` is always `<semesterId>/<slug>`, and matches where the file is.
- `icon` is one of two things:
  - an icon from the **Lucide** library, written `lucide:<name>`, for example
    `lucide:database` or `lucide:flask-conical`. Browse them at
    https://lucide.dev/icons: nothing needs to be downloaded.
  - one of the project's **own** icons: the name of an SVG file in
    `apps/web/src/icons/`, without `.svg`. To add a custom icon, put its SVG
    there. Use `currentColor` in it so it takes the subject's colour.
- `accentColor` (optional, `#RRGGBB`) is the colour the icon is drawn in.
  Without it the site's purple is used.
- `cover` is a path from this file to an image in `assets/images/covers/`.
- `files[].path` is relative to `assets/` and must start with `documents/`.
  A listed file that isn't there yet is shown as "Not uploaded yet".
- `videos[].youtubeId` is the 11 characters after `v=` in a YouTube address.

## A note: `content/resources/<semester>/<subject>/<name>.md`

```markdown
---
id: 0f8fad5b-d9cb-469f-a165-70867728950e
title: Introduction to React Router
slug: lecture-12
semesterId: semester-4
subjectId: semester-4/web-technologies
type: lecture-notes
description: Routing in React, from the first route to nested layouts.
lectureLabel: Lecture 12
lectureNumber: 12
lectureDate: 2026-12-05
order: 12
language: en
tags: []
status: published
---

## Introduction

The note itself, in Markdown.
```

- `id`: any unique text of 8+ characters (a UUID is ideal). **Never change it.**
- `slug`: the last part of the note's address
  (`/semesters/semester-4/web-technologies/lecture-12`). Unique within its
  subject. Keep it when the title changes.
- `order`: where it comes in its subject's list. **Lower is earlier.**
- `lectureDate`: a plain day, `YYYY-MM-DD`.
- `language`: `en`, `fa` (Dari) or `ps` (Pashto). The last two are laid out
  right to left; code inside them stays left to right.
- `status`: `published`, `draft` or `archived`. Only `published` reaches the
  site and its search.
- `type`: `lecture-notes` unless it is something else; the full list is
  `RESOURCE_TYPES` in the schema.

In the Markdown:

- Pictures go in an `images/` folder beside the note and are written
  `![What it shows](./images/diagram.png)`.
- Maths is LaTeX between `$…$` (in a line) or `$$…$$` (on its own lines).
- Code blocks name their language after the three backticks.
- If the note begins with a `# Heading`, the page leaves that one heading out:
  the title from the fields above is already the page's heading.
- A **callout** (an aside the page sets apart, in a box that can be folded) is
  a quotation that says what kind it is:

  ```markdown
  > [!EXAM] Learn this one
  > The text of the callout.

  > [!TIP]-
  > A "-" after the kind makes it start folded. The title is optional.

  > **Correction:** The older way, still read: a known label in bold.
  ```

  Kinds: `NOTE`, `TIP`, `IMPORTANT`, `EXAM`, `DEFINITION`, `EXAMPLE`,
  `WARNING`, `CORRECTION`, `CAUTION` (and the GitHub/Obsidian names such as
  `INFO` or `DANGER`). Labels read the older way include *Note*, *Important*,
  *Exam point*, *Correction*, *Important correction*, and in Dari *نکته*,
  *نکته مهم*, *مثال*, *تعریف*. The full lists are in
  `packages/content-schema/src/callouts.ts`.

## Site settings: `content/settings/site.json`

The site's name, tagline, description, author and links. Only what should be
public belongs here.
