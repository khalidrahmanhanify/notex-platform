/**
 * NoteX opens with the saved copy of the page, at once (public/sw.js). When
 * the site turns out to have a newer one, the page is swapped for it, without
 * any movement: unless the person has already started using it, who would
 * lose their place. They get the newer one the next time they come to it.
 */

import { navigate } from "astro:transitions/client";
import { controlled, hasNewer } from "./bridge.ts";

/** How a swap for a newer copy of the same page is known from going somewhere. */
const RENEWED = "renewed";

/** What says a person has started: pressing, typing or scrolling. */
const STARTING = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

async function showNewer() {
  if (!controlled()) return;

  let started = false;
  const start = () => (started = true);
  for (const kind of STARTING) addEventListener(kind, start, { once: true, passive: true });

  const page = location.pathname;
  const newer = await hasNewer(page);
  for (const kind of STARTING) removeEventListener(kind, start);

  if (!newer || started || location.pathname !== page) return;

  // An address with a #section would only be scrolled to, not fetched, by the site's router.
  if (location.hash) return location.reload();
  await navigate(location.href, { history: "replace", info: RENEWED });
}

document.addEventListener("astro:before-preparation", (event) => {
  if (event.info !== RENEWED) return;

  // Nothing moves (global.css, [data-renewed]), and no list comes up again.
  document.documentElement.dataset.renewed = "";
  document.addEventListener(
    "astro:before-swap",
    ({ newDocument }) => {
      newDocument.documentElement.dataset.renewed = "";
      newDocument.documentElement.dataset.enter = "still";
    },
    { once: true },
  );
  document.addEventListener("astro:page-load", () => setTimeout(() => delete document.documentElement.dataset.renewed, 500), { once: true });
});

showNewer();
