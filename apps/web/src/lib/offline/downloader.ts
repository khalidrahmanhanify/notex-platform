/**
 * The current semester, saved whole in the installed app: its notes and
 * every picture in them, the files PDFs and formulas need, its slides and
 * files, and each note's usual (A4) PDF. One thing at a time, only while
 * NoteX is open; it picks up where it left off the next time.
 *
 * - On Wi-Fi it starts by itself when the app opens, and pauses when the
 *   connection stops being Wi-Fi.
 * - Elsewhere (mobile data, or a phone that doesn't say, like an iPhone) it
 *   waits for the person to press "Download for offline" on the semester's
 *   page (components/OfflineSemester.astro); then only going offline pauses it.
 * - "Stop" stops it, and it doesn't start by itself again for this semester
 *   until the button is pressed.
 * - If the device is running out of room, it stops.
 *
 * Progress is announced as the event "notex:offline-progress" on document.
 */

import { semester, type SemesterState } from "./bridge.ts";
import { isInstalled, network, onNetworkChange } from "./connection.ts";
import { runQueue } from "./queue.ts";
import { saveFile, savePage } from "./save-page.ts";

export interface Progress {
  state: "idle" | "saving" | "done";
  semester: string | null;
  saved: number;
  total: number;
  todoBytes: number;
}

const STOPPED = "notex-semester-stopped";
/** Room to keep free on the device, beyond the next file (the largest are about 10 MB). */
const MARGIN = 25 * 1024 * 1024;

let last: Progress = { state: "idle", semester: null, saved: 0, total: 0, todoBytes: 0 };
/** The download going on, from the moment it is started: there is never a second. */
let running: { trigger: "auto" | "button"; stop: boolean; full: boolean } | null = null;
/** A download the person asked for that is waiting for the connection to come back. */
let waiting: "button" | null = null;
/** Saved pages and files have been renewed (lib/offline/page.ts): only then does it start by itself, or both would fetch the same things. */
let renewed = false;

export const progress = () => last;

function announce(next: Partial<Progress> & Pick<Progress, "state">) {
  last = { ...last, ...next };
  document.dispatchEvent(new CustomEvent("notex:offline-progress", { detail: last }));
}

const describe = (state: SemesterState, done: Progress["state"]): Partial<Progress> & Pick<Progress, "state"> => ({
  state: state.todo.length === 0 ? "done" : done,
  semester: state.semester,
  saved: state.saved,
  total: state.total,
  todoBytes: state.todoBytes,
});

const stoppedFor = () => {
  try {
    return localStorage.getItem(STOPPED);
  } catch {
    return null;
  }
};

async function roomLeft() {
  try {
    const { usage = 0, quota = Infinity } = (await navigator.storage?.estimate?.()) ?? {};
    return quota - usage;
  } catch {
    return Infinity;
  }
}

async function saveOne(address: string) {
  if ((await roomLeft()) < MARGIN) {
    if (running) running.full = true;
    return false;
  }

  return /\.[a-z0-9]{1,12}$/i.test(address) ? saveFile(address, "semester") : savePage(address, "semester");
}

export async function startSemesterDownload(trigger: "auto" | "button") {
  if (trigger === "button") {
    try {
      localStorage.removeItem(STOPPED);
    } catch {}
    if (running) Object.assign(running, { trigger, stop: false });
  }
  if (running) return;

  // Taken before anything is waited for, so a second start (a double tap, the connection changing) sees it.
  const run = { trigger, stop: false, full: false };
  running = run;

  try {
    await download(run);
  } finally {
    running = null;
  }
}

async function download(run: NonNullable<typeof running>) {
  const state = await semester();
  if (!state?.semester) return;
  if (run.trigger === "auto" && stoppedFor() === state.semester) return announce(describe(state, "idle"));
  if (state.todo.length === 0) return announce(describe(state, "done"));

  waiting = null;
  navigator.storage?.persist?.().catch(() => {});
  announce(describe(state, "saving"));

  const shouldPause = () => run.stop || run.full || network() === "offline" || (run.trigger === "auto" && network() !== "wifi");
  const result = await runQueue(state.todo, saveOne, shouldPause, (done) => announce({ state: "saving", saved: state.saved + done }));

  if (result === "paused" && run.trigger === "button" && !run.stop && !run.full) waiting = "button";

  // The last picture is still being written for a moment after it arrives: look again before saying what's left.
  let after = await semester();
  for (let tries = 0; result === "done" && after && after.todo.length > 0 && tries < 8; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    after = await semester();
  }

  announce(after ? describe(after, "idle") : { state: "idle" });
}

export function stopSemesterDownload() {
  if (running) running.stop = true;
  waiting = null;

  try {
    if (last.semester) localStorage.setItem(STOPPED, last.semester);
  } catch {}
}

/** In the installed app, on Wi-Fi: start by itself (after the list has been renewed: lib/offline/page.ts). */
function maybeStart() {
  if (!renewed || !isInstalled() || running) return;
  if (waiting === "button" && network() !== "offline") return void startSemesterDownload("button");
  if (network() === "wifi") startSemesterDownload("auto");
}

document.addEventListener("notex:renewed", () => {
  renewed = true;
  maybeStart();
});
onNetworkChange(maybeStart);
