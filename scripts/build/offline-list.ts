/**
 * Writes dist/offline.json: the list of everything the built site holds,
 * which the offline app (apps/web/public/sw.js) reads to know what to save,
 * what changed since it saved it, and what was removed.
 *
 *   node scripts/build/offline-list.ts      (run by `build:web` after the PDFs)
 *
 * For every page, slide, file and note PDF: a fingerprint of its bytes (so a
 * changed one is fetched again), its size and the semester it belongs to.
 * For every page, the pictures it shows, each in all its widths. And which
 * semester is current, which files the site needs to open at all (`shell`,
 * saved on the first visit), and which are only needed for PDFs and formulas
 * (`extras`, saved with the current semester).
 *
 * It runs after scripts/build/pdfs.ts, which rewrites note pages: the
 * fingerprints are of the pages as published.
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** A built file, by the address it is served at ("/a/b/" for a page). */
export interface BuiltFile {
  path: string;
  size: number;
  hash: string;
  /** A page's HTML. */
  html?: string;
}

export interface OfflinePage {
  hash: string;
  /** The page and, of each picture, the width nearest 1080: what saving it costs, roughly. */
  bytes: number;
  semester: string | null;
  /** Each picture the page shows, in all its widths, smallest first. */
  pictures: string[][];
  /** A note's A4, normal-text PDF, if it was made. */
  pdf: string | null;
}

export interface OfflineFile {
  hash: string;
  bytes: number;
  semester: string | null;
  kind: "material" | "pdf";
  /** Saved with its semester: every slide and file, and only the usual version of a note's PDF. */
  main: boolean;
}

export interface OfflineList {
  version: string;
  current: string | null;
  shell: string[];
  extras: string[];
  assets: string[];
  pages: Record<string, OfflinePage>;
  files: Record<string, OfflineFile>;
}

/** The first 16 hex digits of the bytes' SHA-256. */
export const fingerprint = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex").slice(0, 16);

const MAIN_PAGES = ["/", "/semesters/", "/subjects/", "/about/", "/offline/"];
const ICONS = ["/site.webmanifest", "/favicon.svg", "/icon-192.png", "/apple-touch-icon.png"];
const SHELL_FONT = /^\/_astro\/(inter|jetbrains-mono|vazirmatn)-(latin|latin-ext|arabic)-wght-normal\.[\w-]+\.woff2$/;
const VIEWER = /^\/_astro\/pdf(\.worker(\.min)?)?\.[\w-]+\.m?js$/;
const KATEX = /^\/_astro\/KaTeX_[\w-]+\.[\w-]+\.woff2$/;
/** The animated logo's player (Rive): saved by the worker when first used. The still logo is in every page. */
const LOGO_PLAYER = /^\/_astro\/rive\.[\w-]+\.js$/;
/** A note PDF's other versions (packages/content-schema/src/pdf.ts). */
const OTHER_VERSION = /\.(a4-large|a5|a5-large)\.pdf$/;

const semesterOf = (address: string) => address.match(/^\/(?:semesters|materials|pdf)\/([^/]+)\//)?.[1] ?? null;

const attribute = (tag: string, name: string) =>
  tag.match(new RegExp(`\\s${name}="([^"]*)"`, "i"))?.[1]?.replaceAll("&amp;", "&") ?? null;

/** A picture's widths share everything up to the last "_" (Astro names them name.hash_variant.ext); one made in one size has none. */
const family = (address: string) => {
  const cut = address.lastIndexOf("_");
  return cut > "/_astro/".length ? address.slice(0, cut + 1) : address;
};

/** The /_astro/ pictures a page shows, grouped by picture, each with its widths. */
function picturesOf(html: string, exists: (address: string) => boolean) {
  const groups = new Map<string, Map<string, number>>();

  const add = (address: string, width: number) => {
    if (!address.startsWith("/_astro/") || !exists(address)) return;

    const group = groups.get(family(address)) ?? new Map<string, number>();
    if (!group.has(address) || group.get(address) === Infinity) group.set(address, width);
    groups.set(family(address), group);
  };

  for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
    for (const candidate of (attribute(tag, "srcset") ?? "").split(",")) {
      const [address, descriptor] = candidate.trim().split(/\s+/);
      if (address) add(address, Number.parseInt(descriptor ?? "", 10) || Infinity);
    }

    const src = attribute(tag, "src");
    if (src) add(src, Infinity);
  }

  return [...groups.values()].map((group) => [...group].sort((a, b) => a[1] - b[1]));
}

export function makeOfflineList(built: BuiltFile[], current: string | null): OfflineList {
  const files = [...built].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const byPath = new Map(files.map((file) => [file.path, file]));
  const exists = (address: string) => byPath.has(address);

  const pages: Record<string, OfflinePage> = {};
  const listed: Record<string, OfflineFile> = {};

  for (const file of files) {
    if (file.html !== undefined) {
      const groups = picturesOf(file.html, exists);
      const nearest = groups.map((group) => group.reduce((best, entry) => (Math.abs(entry[1] - 1080) < Math.abs(best[1] - 1080) ? entry : best)));
      const pdf = file.path.match(/^\/semesters\/([^/]+\/[^/]+\/[^/]+)\/$/)?.[1];

      pages[file.path] = {
        hash: file.hash,
        bytes: file.size + nearest.reduce((sum, [address]) => sum + byPath.get(address)!.size, 0),
        semester: semesterOf(file.path),
        pictures: groups.map((group) => group.map(([address]) => address)),
        pdf: pdf && exists(`/pdf/${pdf}.pdf`) ? `/pdf/${pdf}.pdf` : null,
      };
    } else if (file.path.startsWith("/materials/") || file.path.startsWith("/pdf/")) {
      const kind = file.path.startsWith("/pdf/") ? "pdf" : "material";

      listed[file.path] = {
        hash: file.hash,
        bytes: file.size,
        semester: semesterOf(file.path),
        kind,
        main: kind === "material" || !OTHER_VERSION.test(file.path),
      };
    }
  }

  const assets = files.map((file) => file.path).filter((address) => address.startsWith("/_astro/"));
  const extras = assets.filter((address) => VIEWER.test(address) || KATEX.test(address));
  const shell = [
    ...MAIN_PAGES.filter((address) => address in pages),
    ...ICONS.filter(exists),
    ...assets.filter((address) => (/\.(css|js)$/.test(address) && !extras.includes(address) && !LOGO_PLAYER.test(address)) || SHELL_FONT.test(address)),
  ];

  const body = { current, shell, extras, assets, pages, files: listed };
  return { version: fingerprint(JSON.stringify(body)), ...body };
}

/* ---------- Reading the built site ---------- */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DIST = path.join(ROOT, "apps", "web", "dist");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** The semester being studied now, by the same rule as the site's `library.current`. */
async function currentSemester() {
  const { loadLibrary } = await import("@notex/content-engine");
  const semesters = loadLibrary(ROOT).semesters.map((semester) => semester.data).sort((a, b) => a.order - b.order);
  return (semesters.find((semester) => semester.status === "active") ?? semesters.at(-1))?.slug ?? null;
}

async function main() {
  if (!existsSync(DIST)) {
    console.log("[offline] no built site: nothing to list.");
    return;
  }

  const built: BuiltFile[] = [];

  for (const full of walk(DIST)) {
    const relative = path.relative(DIST, full).split(path.sep).join("/");
    if (relative === "offline.json" || relative === "404.html") continue;

    const bytes = readFileSync(full);
    const isPage = relative === "index.html" || relative.endsWith("/index.html");
    const address = isPage ? `/${relative.slice(0, -"index.html".length)}` : `/${relative}`;

    built.push({
      path: encodeURI(address),
      size: bytes.length,
      hash: fingerprint(bytes),
      ...(isPage ? { html: bytes.toString("utf8") } : {}),
    });
  }

  const list = makeOfflineList(built, await currentSemester());
  writeFileSync(path.join(DIST, "offline.json"), JSON.stringify(list));

  console.log(`[offline] ${Object.keys(list.pages).length} pages, ${Object.keys(list.files).length} files, current: ${list.current ?? "none"}.`);
}

if (import.meta.main) {
  main().catch((error) => {
    // The offline app works without the list (it saves less): never fail the build over it.
    console.log(`[offline] skipped after an error: ${(error as Error).stack ?? error}`);
  });
}
