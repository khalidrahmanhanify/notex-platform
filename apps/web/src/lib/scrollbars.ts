/**
 * The site's scrollbars, for a mouse or trackpad: they float over the page
 * and fade when left alone (OverlayScrollbars; its settings and look are
 * shared with Studio: @notex/design-tokens/scrollbars.js and .css).
 *
 * - The page itself: Base.astro's first script marks <html data-scrollbars>
 *   before anything is drawn, so the browser's own scrollbar never shows and
 *   nothing moves when ours arrives. The page still scrolls the window, so
 *   Lenis, the note's outline and the router work as before.
 * - Anything inside a page marked [data-scroll]: that box holds the
 *   scrollbars, and its first element is what scrolls.
 *
 * Phones and tablets keep their own scrollbars; nothing here runs for them.
 */

import { SCROLLBARS, wantsScrollbars } from "@notex/design-tokens/scrollbars.js";
import { ClickScrollPlugin, OverlayScrollbars } from "overlayscrollbars";

OverlayScrollbars.plugin(ClickScrollPlugin);

function start() {
  if (!wantsScrollbars()) return;

  OverlayScrollbars(document.body, SCROLLBARS);

  for (const host of document.querySelectorAll<HTMLElement>("[data-scroll]")) {
    const viewport = host.firstElementChild;
    if (viewport instanceof HTMLElement) OverlayScrollbars({ target: host, elements: { viewport, content: false } }, SCROLLBARS);
  }
}

start();

// The router puts a new body in place of the old one: let go of the old one's, then start on the new.
document.addEventListener("astro:before-swap", () => {
  OverlayScrollbars(document.body)?.destroy();
  for (const host of document.querySelectorAll<HTMLElement>("[data-scroll]")) OverlayScrollbars(host)?.destroy();
});
document.addEventListener("astro:after-swap", start);
