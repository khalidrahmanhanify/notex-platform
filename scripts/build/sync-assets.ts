/**
 * Puts the library's documents where the website serves them from.
 *
 * Documents live once, in assets/documents/. The site serves them at
 * /materials/… (the address they have always had), so before a dev run or a
 * build they are copied into apps/web/public/materials/, which git ignores.
 * Only files that are new or changed are copied; ones no longer in assets/
 * are removed.
 */

import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const FROM = path.join(ROOT, "assets", "documents");
const TO = path.join(ROOT, "apps", "web", "public", "materials");

let copied = 0;
let removed = 0;

function sync(from: string, to: string) {
  mkdirSync(to, { recursive: true });

  const wanted = existsSync(from) ? readdirSync(from, { withFileTypes: true }) : [];
  const names = new Set(wanted.map((entry) => entry.name));

  for (const entry of readdirSync(to, { withFileTypes: true })) {
    if (names.has(entry.name)) continue;

    rmSync(path.join(to, entry.name), { recursive: true, force: true });
    removed++;
  }

  for (const entry of wanted) {
    const [a, b] = [path.join(from, entry.name), path.join(to, entry.name)];

    if (entry.isDirectory()) {
      sync(a, b);
      continue;
    }

    const source = statSync(a);
    const same = existsSync(b) && statSync(b).size === source.size && statSync(b).mtimeMs >= source.mtimeMs;

    if (!same) {
      copyFileSync(a, b);
      copied++;
    }
  }
}

sync(FROM, TO);
console.log(`Documents ready: ${copied} copied, ${removed} removed.`);
