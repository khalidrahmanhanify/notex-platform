/**
 * The offline app, on every page (imported by Base.astro):
 *
 * - Once each time NoteX is opened, it asks the worker to read the latest
 *   list of everything: what left the site is deleted from the device. In
 *   the installed app, changed pages are fetched again with their pictures (on
 *   any connection: they are small), changed PDFs only on Wi-Fi, one thing at
 *   a time (renew.ts), and the browser is asked to keep NoteX's storage.
 * - Every picture of the page being read is saved, including those further
 *   down that haven't been scrolled to.
 * - On Wi-Fi, opening a note also saves its usual (A4) PDF.
 * - Offline, notes, files and cards that aren't saved are dimmed, say
 *   "Needs a connection", and can't be pressed.
 */

import { controlled, save, saved, sync } from "./bridge.ts";
import { isInstalled, network, onNetworkChange } from "./connection.ts";
import { renewSaved } from "./renew.ts";
import { saveFile, savePage } from "./save-page.ts";

const SYNCED = "notex-synced";

async function renew() {
  if (!controlled()) return;

  try {
    if (sessionStorage.getItem(SYNCED)) return;
    sessionStorage.setItem(SYNCED, "1");
  } catch {}

  const result = await sync();
  if (!result || !isInstalled()) return;

  navigator.storage?.persist?.().catch(() => {});

  await renewSaved(result, {
    savePage: (address) => savePage(address, "renew"),
    saveFile: (address) => saveFile(address, "renew"),
    filesToo: () => network() === "wifi",
  });
}

let renewedOnce = false;

/** Renews, then tells the semester download (lib/offline/downloader.ts) it may start: once per opening. */
async function renewThenAnnounce() {
  await renew().catch(() => {});
  if (renewedOnce) return;
  renewedOnce = true;
  document.dispatchEvent(new Event("notex:renewed"));
}

/** Pictures wait until scrolled to; a page being read is saved whole, so they load now. */
function savePictures() {
  if (!controlled()) return;

  const load = () => {
    document.querySelectorAll<HTMLImageElement>('main img[loading="lazy"]').forEach((image) => {
      image.loading = "eager";
    });
  };

  if ("requestIdleCallback" in window) requestIdleCallback(load, { timeout: 3000 });
  else setTimeout(load, 1500);
}

function saveNotePdf() {
  const button = document.querySelector<HTMLElement>('[data-pdf-export][data-pdf="ready"]');
  if (button?.dataset.pdfBase && network() === "wifi") save(`${button.dataset.pdfBase}.pdf`, "opened");
}

/* ---------- Offline: what can't be opened says so ---------- */

const isFile = (path: string) => /\.[a-z0-9]{1,12}$/i.test(path);
const pathOf = (link: HTMLAnchorElement) => {
  const { pathname } = new URL(link.href, location.href);
  return isFile(pathname) || pathname.endsWith("/") ? pathname : `${pathname}/`;
};

function mark(link: HTMLAnchorElement) {
  if (link.dataset.offline === "missing") return;

  link.dataset.offline = "missing";
  link.setAttribute("aria-disabled", "true");

  const meta = link.querySelector<HTMLElement>("[data-offline-meta]");
  if (meta) {
    meta.dataset.offlineWas = meta.textContent ?? "";
    meta.textContent = "Needs a connection";
  }
}

function unmark(link: HTMLAnchorElement) {
  if (link.dataset.offline !== "missing") return;

  delete link.dataset.offline;
  link.removeAttribute("aria-disabled");

  const meta = link.querySelector<HTMLElement>("[data-offline-meta]");
  if (meta?.dataset.offlineWas !== undefined) {
    meta.textContent = meta.dataset.offlineWas;
    delete meta.dataset.offlineWas;
  }
}

async function markLinks() {
  const links = [...document.querySelectorAll<HTMLAnchorElement>("main a.row, main a.card")].filter(
    (link) => new URL(link.href, location.href).origin === location.origin,
  );

  if (network() !== "offline" || !controlled()) {
    links.forEach(unmark);
    return;
  }

  const { pages, files } = await saved();
  const have = new Set([...pages, ...files]);

  for (const link of links) (have.has(pathOf(link)) ? unmark : mark)(link);
}

// A dimmed link does nothing (before the site's router sees the press).
document.addEventListener(
  "click",
  (event) => {
    if (event.target instanceof Element && event.target.closest('[data-offline="missing"]')) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true,
);

document.addEventListener("astro:page-load", () => {
  renewThenAnnounce();
  savePictures();
  saveNotePdf();
  markLinks();
});

onNetworkChange(() => markLinks());
