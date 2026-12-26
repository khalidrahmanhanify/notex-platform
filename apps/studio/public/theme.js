// The theme, before anything is drawn: the one chosen, or the system's. A file
// of its own, loaded first (index.html), so a dark Studio never flashes white.
(() => {
  let theme = null;

  try {
    theme = localStorage.getItem("theme");
  } catch {
    // No storage: fall through to the system's preference.
  }

  if (theme !== "dark" && theme !== "light") {
    theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  document.documentElement.dataset.theme = theme;
})();
