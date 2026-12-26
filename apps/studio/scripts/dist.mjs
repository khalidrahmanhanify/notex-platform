/**
 * Makes NoteX Studio's Windows installer:
 *
 *   apps/studio/release/NoteX-Studio-Setup-<version>.exe
 *
 *   npm run dist                 (from the project's root)
 *   corepack pnpm dist:studio    (the same)
 *
 * It builds the app first (scripts/build.mjs), then packs it with
 * electron-builder. Everything the app needs is already bundled into dist/
 * and dist-electron/, so the installer carries no node_modules. Electron
 * itself comes from the copy already installed here, not from a download.
 *
 * The installer is not code-signed (that needs a paid certificate), so
 * Windows SmartScreen may say "Windows protected your PC" the first time:
 * "More info" → "Run anyway".
 */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildAll } from "./build.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const electronPackage = require.resolve("electron/package.json");
const electronVersion = JSON.parse(readFileSync(electronPackage, "utf8")).version;
const electronDist = path.join(path.dirname(electronPackage), "dist");

console.log("Building NoteX Studio…");
await buildAll();

console.log(`Packing it with Electron ${electronVersion}…`);
const { Arch, build, Platform } = await import("electron-builder");

const artifacts = await build({
  projectDir: ROOT,
  targets: Platform.WINDOWS.createTarget(["nsis"], Arch.x64),
  config: {
    appId: "app.notex.studio",
    productName: "NoteX Studio",
    copyright: `Copyright © ${new Date().getFullYear()} Khalid Rahman Hanify`,
    electronVersion,
    electronDist,
    directories: { output: "release", buildResources: "build" },
    // The built app, and nothing else.
    files: ["dist/**/*", "dist-electron/**/*", "package.json"],
    asar: true,
    npmRebuild: false,
    nodeGypRebuild: false,
    buildDependenciesFromSource: false,
    win: {
      // The brand kit's Studio icon (assets/branding/desktop/notex-studio.ico): every size Windows asks for.
      icon: "build/icon.ico",
      artifactName: "NoteX-Studio-Setup-${version}.${ext}",
    },
    nsis: {
      // An ordinary setup: choose where it goes, for this user only (no admin).
      oneClick: false,
      perMachine: false,
      allowToChangeInstallationDirectory: true,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      shortcutName: "NoteX Studio",
      runAfterFinish: true,
      // Uninstalling keeps Studio's settings (which library it opens). The
      // library itself is never inside the app's folder.
      deleteAppDataOnUninstall: false,
    },
  },
});

const installer = artifacts.find((file) => file.endsWith(".exe")) ?? path.join(ROOT, "release");
console.log(`\nDone. The installer is:\n  ${path.relative(path.resolve(ROOT, "..", ".."), installer)}`);
