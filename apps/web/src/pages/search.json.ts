import type { APIRoute } from "astro";
import { getLibrary, noteHref, plural, semesterHref, subjectHref } from "@/lib/library";

/**
 * Titles and descriptions of everything, as one small file. Search uses it
 * only where the full-text index isn't there: while developing.
 */
export const GET: APIRoute = async () => {
  const library = await getLibrary();

  const entries = [
    ...library.semesters.map((semester) => ({
      kind: "Semester",
      title: semester.name,
      context: plural(library.subjectsOf(semester).length, "subject"),
      href: semesterHref(semester),
    })),
    ...library.subjects.map((subject) => ({
      kind: "Subject",
      title: subject.name,
      context: [library.semester(subject.semesterId)?.name, subject.teacher].filter(Boolean).join(" · "),
      href: subjectHref(subject),
    })),
    ...library.notes.map((note) => ({
      kind: "Note",
      title: note.data.title,
      context: `${library.subject(note.data.subjectId)?.name ?? ""} · ${note.data.lectureLabel}`,
      href: noteHref(note.data),
      more: note.data.description,
    })),
  ];

  return new Response(JSON.stringify(entries), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
