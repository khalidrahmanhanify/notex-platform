/**
 * Builds NoteX Studio: the window's pages with Vite (into dist/), and the
 * main process and preload script with esbuild (into dist-electron/).
 *
 *   node scripts/build.mjs            both
 *   node scripts/build.mjs --main     only the main process (used by dev)
 */

import { realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function buildMain() {
  await esbuild({
    entryPoints: [path.join(ROOT, "electron", "main.ts"), path.join(ROOT, "electron", "preload.ts")],
    outdir: path.join(ROOT, "dist-electron"),
    outExtension: { ".js": ".cjs" },
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    // Electron provides itself; everything else (the content engine, Zod,
    // YAML) is bundled in, so the packaged app needs no node_modules.
    external: ["electron"],
    logLevel: "warning",
  });
}

/** The main process, then the window's pages. */
export async function buildAll() {
  await buildMain();

  const { build } = await import("vite");
  await build({ root: ROOT, logLevel: "warn" });
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--main")) await buildMain();
  else await buildAll();

  console.log("NoteX Studio built.");
}
