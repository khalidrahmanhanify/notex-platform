/**
 * After the site changed: the saved pages that changed are fetched again with
 * their pictures (small, on any connection), then the changed files, only
 * while `filesToo` says so (on Wi-Fi). One thing at a time; what fails is
 * tried again the next time NoteX opens.
 */

import type { SyncResult } from "./bridge.ts";
import { runQueue } from "./queue.ts";

interface How {
  savePage: (address: string) => Promise<boolean>;
  saveFile: (address: string) => Promise<boolean>;
  filesToo: () => boolean;
}

export async function renewSaved({ refresh, stale }: Pick<SyncResult, "refresh" | "stale">, { savePage, saveFile, filesToo }: How) {
  await runQueue(refresh, savePage, () => false, () => {});
  await runQueue(stale, saveFile, () => !filesToo(), () => {});
}
