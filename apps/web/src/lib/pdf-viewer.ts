/**
 * NoteX's own PDF viewer (components/PdfViewer.astro): slides and files open
 * over the page, full screen, with Close and Download, online and offline.
 * PDFs never open by leaving the page: in an app added to an iPhone's home
 * screen there is no back button, and on Android a PDF link goes to the
 * phone's downloader, around the offline app.
 *
 * The file is fetched through the offline app (save-file.ts), so a saved copy
 * is used and a new one is saved. PDF.js (Mozilla's) draws it; it is loaded
 * the first time a PDF is opened, in its "legacy" build: the other one needs
 * features only the newest phones have, this one about Chrome 119 or iOS 17.4.
 * Pages are drawn only as they come near
 * the screen, sharp on high-density screens, and let go once far from it.
 *
 * Where the viewer can't start (an older phone), or takes long to, a plain link to the file is
 * offered in its place.
 */

import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { fetchWithProgress, saveBlob } from "./save-file";

/** How long the viewer may take to start, once the file is here, before the plain link is offered too. */
const PATIENCE = 15_000;
/** Sharper than this can't be seen, and costs a phone its memory. */
const SHARPEST = 2;

let library: Promise<typeof import("pdfjs-dist")> | null = null;

const pdfjs = () =>
  (library ??= import("pdfjs-dist/legacy/build/pdf.mjs").then(
    (lib) => {
      lib.GlobalWorkerOptions.workerSrc = workerUrl;
      return lib;
    },
    (error) => {
      // Tried again the next time a PDF is opened.
      library = null;
      throw error;
    },
  ));

interface Open {
  url: string;
  abort: AbortController;
  /** Releases the document (PDF.js 6 does it through the task that loaded it). */
  task?: { destroy(): Promise<void> };
  document?: PDFDocumentProxy;
  observer?: IntersectionObserver;
  blob?: Blob;
  fileName: string;
  zoom: number;
}

let open: Open | null = null;

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];

const viewer = () => document.querySelector<HTMLDialogElement>("[data-pdf-viewer]");
const part = <T extends HTMLElement>(name: string) => viewer()?.querySelector<T>(`[data-viewer-${name}]`) ?? null;

function status(text: string) {
  const line = part("status");
  if (line) line.textContent = text;
}

/** Offers a plain link to the file, saying why; without a reason, takes it away. */
function offerLink(state: Open, why: string | null) {
  if (open !== state) return;

  const block = part("instead");
  const link = part<HTMLAnchorElement>("link");
  const reason = part("why");
  if (!block || !link || !reason) return;

  block.hidden = why === null;
  reason.textContent = why ?? "";
  link.href = state.url;
}

/** Lays out a placeholder per page at the current zoom; each is drawn when it comes near the screen. */
async function layout(state: Open) {
  const pages = part("pages");
  if (!pages || !state.document) return;

  state.observer?.disconnect();
  pages.replaceChildren();

  const first = await state.document.getPage(1);
  const natural = first.getViewport({ scale: 1 });
  const width = Math.min(pages.clientWidth - 24, 960) * state.zoom;

  /** The pages near the screen: each drawn, or being drawn. */
  const near = new Map<HTMLElement, { task?: RenderTask }>();

  const release = (holder: HTMLElement) => {
    near.get(holder)?.task?.cancel();
    near.delete(holder);

    const canvas = holder.querySelector("canvas");
    if (!canvas) return;
    // Safari gives a canvas's memory back only once it is made empty.
    canvas.width = canvas.height = 0;
    canvas.remove();
  };

  const draw = async (holder: HTMLElement) => {
    if (near.has(holder) || open !== state || !state.document) return;
    const drawing: { task?: RenderTask } = {};
    near.set(holder, drawing);

    const page = await state.document.getPage(Number(holder.dataset.page));
    if (near.get(holder) !== drawing || open !== state) return;

    const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
    const ratio = Math.min(window.devicePixelRatio || 1, SHARPEST);
    const canvas = document.createElement("canvas");

    canvas.width = Math.floor(viewport.width * ratio);
    canvas.height = Math.floor(viewport.height * ratio);
    holder.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
    holder.append(canvas);

    drawing.task = page.render({ canvas, viewport: page.getViewport({ scale: viewport.scale * ratio }) });
    await drawing.task.promise;
  };

  state.observer = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        const holder = entry.target as HTMLElement;
        if (!entry.isIntersecting) return release(holder);

        // One let go while being drawn isn't a failure.
        draw(holder).catch((error) => error?.name !== "RenderingCancelledException" && offerLink(state, "This file can't be shown here."));
      }),
    { root: pages, rootMargin: "800px 0px" },
  );

  for (let number = 1; number <= state.document.numPages; number++) {
    const holder = document.createElement("div");
    holder.className = "pdf-page";
    holder.dataset.page = String(number);
    holder.style.width = `${width}px`;
    holder.style.aspectRatio = `${natural.width} / ${natural.height}`;
    holder.setAttribute("aria-label", `Page ${number}`);
    pages.append(holder);
    state.observer.observe(holder);
  }
}

export async function openPdf(url: string, title: string, fileName: string) {
  const dialog = viewer();
  if (!dialog?.showModal) {
    location.href = url;
    return;
  }

  close();

  const state: Open = { url, abort: new AbortController(), fileName, zoom: 1 };
  open = state;

  const heading = part("title");
  if (heading) heading.textContent = title;
  part("pages")?.replaceChildren();
  offerLink(state, null);
  status("Loading…");
  dialog.showModal();

  // Loaded beside the file; if it fails, that is said once the file is here.
  const loading = pdfjs();
  loading.catch(() => {});
  let slow: ReturnType<typeof setTimeout> | undefined;

  try {
    const blob = await fetchWithProgress(url, (fraction) => status(fraction === null ? "Loading…" : `Loading… ${Math.round(fraction * 100)}%`), state.abort.signal);
    if (open !== state) return;

    state.blob = blob;
    status("Opening…");
    slow = setTimeout(() => offerLink(state, "This is taking long to open."), PATIENCE);

    const lib = await loading;
    if (open !== state) return;

    state.task = lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
    state.document = await (state.task as ReturnType<typeof lib.getDocument>).promise;
    if (open !== state) return void state.task.destroy().catch(() => {});

    const count = state.document.numPages;
    status(count === 1 ? "1 page" : `${count} pages`);
    offerLink(state, null);
    await layout(state);
  } catch {
    if (open !== state || state.abort.signal.aborted) return;
    status(state.blob ? "" : "Couldn't open this file.");
    if (state.blob) offerLink(state, "This file can't be shown here.");
  } finally {
    clearTimeout(slow);
  }
}

function close() {
  const state = open;
  open = null;
  if (!state) return;

  state.abort.abort();
  state.observer?.disconnect();
  state.task?.destroy().catch(() => {});
  part("pages")?.replaceChildren();

  const dialog = viewer();
  if (dialog?.open) dialog.close();
}

function zoom(step: 1 | -1) {
  if (!open?.document) return;

  const pages = part("pages");
  const at = pages ? pages.scrollTop / Math.max(pages.scrollHeight, 1) : 0;
  const index = ZOOMS.indexOf(open.zoom);
  open.zoom = ZOOMS[Math.min(Math.max(index + step, 0), ZOOMS.length - 1)];

  layout(open).then(() => {
    if (pages) pages.scrollTop = at * pages.scrollHeight;
  });
}

document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;

  // A PDF in a list of files opens here instead of leaving the page.
  const link = event.target.closest<HTMLAnchorElement>("a[data-pdf-open]");
  if (link && !event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    event.preventDefault();
    openPdf(link.href, link.dataset.title ?? "", link.dataset.fileName ?? "file.pdf");
    return;
  }

  if (!event.target.closest("[data-pdf-viewer]")) return;

  if (event.target.closest("[data-viewer-close]")) return close();
  if (event.target.closest('[data-viewer-zoom="in"]')) return zoom(1);
  if (event.target.closest('[data-viewer-zoom="out"]')) return zoom(-1);
  if (event.target.closest("[data-viewer-download]") && open?.blob) saveBlob(open.blob, open.fileName);
});

// Escape, or Android's back gesture (which closes an open dialog in Chrome), closes the viewer too.
document.addEventListener(
  "close",
  (event) => {
    if (event.target instanceof HTMLDialogElement && event.target.matches("[data-pdf-viewer]")) close();
  },
  true,
);

// Leaving the page closes it.
document.addEventListener("astro:before-swap", () => close());
