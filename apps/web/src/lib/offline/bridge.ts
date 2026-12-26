/**
 * What the page can ask of the offline app (public/sw.js). Every answer is
 * empty when the worker isn't running this page (the dev server, a first
 * visit, a browser without service workers), so callers needn't check.
 */

export interface Saved {
  pages: string[];
  files: string[];
}

export interface SyncResult {
  current: string | null;
  refresh: string[];
  stale: string[];
}

export interface SemesterState {
  semester: string | null;
  todo: string[];
  todoBytes: number;
  total: number;
  saved: number;
}

/**
 * Why something is fetched to be saved: the person opened it; it belongs to
 * the current semester; or it is being renewed (it keeps the reason it had).
 */
export type SaveReason = "opened" | "semester" | "renew";

export const controlled = () => Boolean(navigator.serviceWorker?.controller);

async function ask<T>(address: string): Promise<T | null> {
  if (!controlled()) return null;

  try {
    const response = await fetch(address, { cache: "no-store" });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

export const saved = async (): Promise<Saved> => (await ask<Saved>("/__notex/saved")) ?? { pages: [], files: [] };
export const sync = () => ask<SyncResult>("/__notex/sync");
export const semester = () => ask<SemesterState>("/__notex/semester");

/** Whether the site has a newer copy of this page than the saved one it was opened with. Answers once the site has. */
export const hasNewer = async (page: string) => (await ask<{ newer: boolean }>(`/__notex/newer?page=${encodeURIComponent(page)}`))?.newer ?? false;

/** Fetches an address so the offline app saves it. Null when it couldn't. */
export async function save(address: string, reason: SaveReason): Promise<Response | null> {
  if (!controlled()) return null;

  try {
    const response = await fetch(address, { headers: { "X-NoteX-Save": reason } });
    return response.ok ? response : null;
  } catch {
    return null;
  }
}
