/**
 * Runs the website's own tools from the project's root, without needing
 * `pnpm` to be on the PATH (it often isn't: `corepack pnpm …` is enough to
 * run these scripts).
 *
 *   node scripts/build/astro.ts dev      the site, live, on localhost
 *   node scripts/build/astro.ts build    the site, built, with its search index
 *   node scripts/build/astro.ts preview  the built site, served locally
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const WEB = path.join(ROOT, "apps", "web");
const MODULES = path.join(WEB, "node_modules");

const [command = "dev", ...rest] = process.argv.slice(2);

const run = (script: string, args: string[]) => {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: WEB, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

const astro = path.join(MODULES, "astro", "bin", "astro.mjs");

run(astro, [command, ...rest]);

// Search reads an index of the built pages: make it once they exist. Then
// every note's PDFs (scripts/build/pdfs.ts), then the list of everything the
// offline app reads (scripts/build/offline-list.ts), last because the PDFs
// rewrite note pages. Neither ever fails the build.
if (command === "build") {
  const pagefind = path.join(MODULES, "pagefind", "lib", "runner", "bin.cjs");
  run(pagefind, ["--site", "dist"]);

  if (process.env.NOTEX_SKIP_PDF !== "1") {
    spawnSync(process.execPath, [path.join(ROOT, "scripts", "build", "pdfs.ts")], { cwd: ROOT, stdio: "inherit" });
  }

  spawnSync(process.execPath, [path.join(ROOT, "scripts", "build", "offline-list.ts")], { cwd: ROOT, stdio: "inherit" });
}
