import "@fontsource-variable/inter";
import "@fontsource-variable/vazirmatn";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { rememberTheme } from "./api.ts";
import { App } from "./App.tsx";

// The theme was set before anything was drawn (public/theme.js).
rememberTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
