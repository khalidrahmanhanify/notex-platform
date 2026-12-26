/**
 * Scrollbars that float over the page instead of taking room beside it
 * (OverlayScrollbars, https://kingsora.github.io/OverlayScrollbars): the same
 * in every browser and in Studio's window. They show while the pointer moves
 * or the page scrolls, and fade away when left alone. Colours and sizes are
 * in scrollbars.css.
 *
 * Only the settings live here; each app imports its own copy of the library.
 * Scrolling itself stays the browser's own, so the wheel, the keyboard,
 * smooth scrolling and everything that reads the scroll position work as
 * before. Phones and tablets keep their own scrollbars.
 */
export const SCROLLBARS = {
  scrollbars: {
    theme: "os-theme-notex",
    autoHide: "move",
    autoHideDelay: 900,
    // Shown when something opens only if the pointer is over it: no bar stays on for good.
    autoHideSuspend: false,
    clickScroll: true,
  },
};

/** A mouse or a trackpad: only then are the scrollbars ours. */
export const wantsScrollbars = () => matchMedia("(hover: hover) and (pointer: fine)").matches;
