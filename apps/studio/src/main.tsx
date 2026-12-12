import "@fontsource-variable/inter";
import "@fontsource-variable/vazirmatn";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

// The theme, before anything is drawn: the one chosen, or the system's.
let theme: string | null = null;

try {
  theme = localStorage.getItem("theme");
} catch {
  // No storage: fall through to the system's preference.
}

if (theme !== "dark" && theme !== "light") {
  theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

document.documentElement.dataset.theme = theme;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
