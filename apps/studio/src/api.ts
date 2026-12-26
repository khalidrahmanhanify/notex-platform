/**
 * How the screens reach the library. In the desktop app that is the preload
 * script's four functions; in a browser while developing, the dev server
 * answers the same requests (see vite.config.ts). The screens can't tell the
 * difference, and don't need to.
 */

import type { Overview } from "../electron/services/library.ts";
import type { PublishStatus } from "../electron/services/publish.ts";
import type { Found, Hit } from "../electron/services/search.ts";

export type { Found, Hit, Overview, PublishStatus };
export type Semester = Overview["semesters"][number];
export type Subject = Overview["subjects"][number];

interface Bridge {
  workspace(): Promise<{ path: string | null; name: string | null }>;
  chooseWorkspace(): Promise<{ chosen: boolean; valid: boolean; reason: string }>;
  theme(theme: string): void;
  call(method: string, args: unknown[]): Promise<{ ok: boolean; value?: unknown; error?: string }>;
}

const desktop = (window as unknown as { notexStudio?: Bridge }).notexStudio;

/** Whether this is the desktop app (true) or a browser during development. */
export const isDesktop = Boolean(desktop);

/** Tells the app which colours are on, so the window opens in them next time. */
export const rememberTheme = () => desktop?.theme(document.documentElement.dataset.theme ?? "light");

async function call<T>(method: string, ...args: unknown[]): Promise<T> {
  const reply = desktop
    ? await desktop.call(method, args)
    : await fetch("/__notex/call", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-NoteX-Studio": "1" },
        body: JSON.stringify({ method, args }),
      }).then((response) => response.json());

  if (!reply.ok) throw new Error(reply.error ?? "That didn't work.");
  return reply.value as T;
}

export const api = {
  workspace: () =>
    desktop ? desktop.workspace() : Promise.resolve({ path: "(this project)", name: "this project" }),
  chooseWorkspace: () =>
    desktop ? desktop.chooseWorkspace() : Promise.resolve({ chosen: false, valid: false, reason: "" }),

  overview: () => call<Overview>("overview"),
  search: (query: string) => call<Found>("search", query),
  saveSemester: (input: unknown) => call<{ id: string }>("saveSemester", input),
  deleteSemester: (id: string) => call("deleteSemester", id),
  saveSubject: (input: unknown) => call<{ id: string }>("saveSubject", input),
  subjectContents: (id: string) =>
    call<{ notes: number; files: number; videos: number }>("subjectContents", id),
  deleteSubject: (id: string) => call("deleteSubject", id),
  move: (kind: "semester" | "subject", id: string, direction: "up" | "down") =>
    call("move", kind, id, direction),
  importIcon: (fileName: string, svg: string) => call<{ name: string }>("importIcon", fileName, svg),
  importCover: (fileName: string, base64: string) =>
    call<{ name: string; duplicate: boolean }>("importCover", fileName, base64),

  readNote: (id: string) =>
    call<{ data: Record<string, any>; body: string; file: string; modified: number }>("readNote", id),
  saveNote: (input: unknown) => call<{ id: string; modified: number }>("saveNote", input),
  deleteNote: (id: string) => call("deleteNote", id),
  importNoteImage: (subjectId: string, fileName: string, base64: string) =>
    call<{ markdownPath: string }>("importNoteImage", subjectId, fileName, base64),

  importDocument: (subjectId: string, fileName: string, base64: string) =>
    call<{ file: { title: string }; large: boolean }>("importDocument", subjectId, fileName, base64),
  saveSubjectLists: (subjectId: string, lists: unknown) =>
    call<{ trashed: string[] }>("saveSubjectLists", subjectId, lists),

  /** Sending changes to GitHub (see electron/services/publish.ts). `fresh` looks at the folder again. */
  publishStatus: (fresh = false) => call<PublishStatus>("publishStatus", fresh),
  publishNow: () => call<PublishStatus>("publishNow"),
  setAutoPublish: (on: boolean) => call<PublishStatus>("setAutoPublish", on),

  /** Where one of a subject's note pictures can be shown from. */
  noteImageUrl: (subjectId: string, relative: string) =>
    (desktop ? "notex://note-image/" : "/__notex/note-image/") +
    [...subjectId.split("/"), ...relative.split("/")].map(encodeURIComponent).join("/"),

  /** Where a cover image can be shown from. */
  coverUrl: (name: string) =>
    desktop ? `notex://cover/${encodeURIComponent(name)}` : `/__notex/cover/${encodeURIComponent(name)}`,
};

/** A file's bytes as base64, for sending to the main process. */
export const toBase64 = async (file: File) => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";

  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }

  return btoa(binary);
};
