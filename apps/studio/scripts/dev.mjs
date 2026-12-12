/**
 * Runs NoteX Studio while working on it: starts the page server, builds the
 * main process, and opens the window on the library this project is in.
 *
 *   node scripts/dev.mjs             the desktop window
 *   node scripts/dev.mjs --browser   only the page server, for a browser
 *                                    (it serves the same library operations)
 */

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { buildMain } from "./build.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIBRARY = path.resolve(ROOT, "..", "..");
const port = Number(process.env.NOTEX_STUDIO_PORT) || 5273;

const server = await createServer({ root: ROOT, server: { port, strictPort: true, host: "127.0.0.1" } });
await server.listen();

const url = `http://localhost:${port}`;
console.log(`NoteX Studio pages: ${url}`);

if (!process.argv.includes("--browser")) {
  await buildMain();

  const electron = createRequire(import.meta.url)("electron");
  const child = spawn(electron, [ROOT, `--workspace=${LIBRARY}`], {
    stdio: "inherit",
    env: { ...process.env, NOTEX_STUDIO_DEV_URL: url },
  });

  child.on("exit", async () => {
    await server.close();
    process.exit(0);
  });
}
