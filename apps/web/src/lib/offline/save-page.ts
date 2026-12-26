/**
 * Saving a page or a file for offline in the background: the semester's
 * download (downloader.ts) and renewing after the site changed (page.ts) both
 * go through here. Each is true once the thing is saved (public/sw.js answers
 * only then), false when it couldn't be.
 */

import { save, type SaveReason } from "./bridge.ts";

/** A page, then every picture it shows, each at the width this screen would use. */
export async function savePage(address: string, reason: SaveReason) {
  const response = await save(address, reason);
  if (!response) return false;

  const page = new DOMParser().parseFromString(await response.text(), "text/html");
  const pictures = [...page.querySelectorAll("main img")].filter((image) => (image.getAttribute("src") ?? "").startsWith("/_astro/"));

  const loaded = await Promise.all(
    pictures.map(
      (source) =>
        new Promise<boolean>((resolve) => {
          const image = new Image();
          image.onload = () => resolve(true);
          image.onerror = () => resolve(false);
          image.sizes = source.getAttribute("sizes") ?? "";
          image.srcset = source.getAttribute("srcset") ?? "";
          image.src = source.getAttribute("src")!;
        }),
    ),
  );

  return loaded.every(Boolean);
}

export async function saveFile(address: string, reason: SaveReason) {
  const response = await save(address, reason);
  if (!response) return false;

  // Read to the end, so the next one starts only once this one is here.
  await response.arrayBuffer();
  return true;
}
