/**
 * The "Install app" button (components/InstallApp.astro). The browser's
 * install prompt, kept by the component's inline script, is
 * window.__notexInstall; it can be shown once.
 */

import { isInstalled } from "./offline/connection";

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

const scope = window as Window & { __notexInstall?: InstallPrompt };

/** An iPhone or iPad (iPads say they are Macs, but have touch). */
function isApple() {
  try {
    if (localStorage.getItem("notex-device") === "ios") return true;
  } catch {}

  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function render() {
  const button = document.querySelector<HTMLElement>("[data-install]");
  if (button) button.hidden = isInstalled() || !(scope.__notexInstall || isApple());
}

document.addEventListener("astro:page-load", render);
document.addEventListener("notex:installable", render);

addEventListener("appinstalled", () => {
  scope.__notexInstall = undefined;
  render();
});

document.addEventListener("click", async (event) => {
  if (!(event.target instanceof Element)) return;

  if (event.target.closest("[data-install]")) {
    const prompt = scope.__notexInstall;

    if (prompt) {
      scope.__notexInstall = undefined;
      await prompt.prompt().catch(() => {});
      render();
    } else {
      document.querySelector<HTMLDialogElement>("[data-install-card]")?.showModal();
    }
    return;
  }

  const card = event.target.closest<HTMLDialogElement>("[data-install-card]");
  if (card && (event.target === card || event.target.closest("[data-install-done]"))) card.close();
});
