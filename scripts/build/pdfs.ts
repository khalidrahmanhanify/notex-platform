/**
 * Makes a PDF of every note, after the site is built: what "Download PDF" on
 * a note page downloads.
 *
 *   node scripts/build/pdfs.ts        (run by `build:web` after Astro and search)
 *
 * Each note page in apps/web/dist is opened in a headless browser in its
 * print layout (light theme, no header, menus or buttons, every callout
 * open) and saved as an A4 PDF with the subject and lecture at the top of
 * each page and page numbers at the bottom. A browser draws it, so formulas,
 * highlighted code, tables, pictures and Dari text come out exactly as they
 * do on the site.
 *
 * Every note gets four versions (packages/content-schema/src/pdf.ts): A4 or
 * A5, normal or large text. The A4, normal-text one is written to
 * dist/pdf/<semester>/<subject>/<lecture>.pdf, the address it has always
 * had; the others sit beside it. Nothing is printed at the top of a page;
 * the bottom has the page number alone, on the right for left-to-right
 * notes and on the left for right-to-left ones. A version whose page hasn't
 * changed since the last build is reused from node_modules/.cache/notex-pdf
 * (Netlify keeps that folder between builds; see netlify/plugins/notex-cache).
 *
 * The page's button is rendered as `data-pdf="pending"`; this marks it
 * "ready" in each page whose four PDFs were made. If no browser can be
 * found, nothing fails: the dialog then says PDFs aren't there.
 *
 * The browser: Playwright's own Chromium if it is installed (on Netlify it is
 * installed here, once, and kept in the cache), otherwise Edge or Chrome if
 * this computer has one.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PDF_VARIANTS, pdfVariantHref, type PageSize, type TextSize } from "@notex/content-schema/pdf";

/** Raise this to make every PDF again (a change to how they are laid out). */
const LAYOUT_VERSION = "2";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DIST = path.join(ROOT, "apps", "web", "dist");
const CACHE = path.join(ROOT, "node_modules", ".cache", "notex-pdf");
const PENDING = 'data-pdf="pending"';
const READY = 'data-pdf="ready"';

const say = (message: string) => console.log(`[pdf] ${message}`);

/* ---------- The note pages ---------- */

/** dist/semesters/<semester>/<subject>/<lecture>/index.html: the notes. */
function notePages() {
  const pages: { file: string; route: string; base: string }[] = [];
  const semesters = path.join(DIST, "semesters");
  if (!existsSync(semesters)) return pages;

  const folders = (dir: string) => readdirSync(dir).filter((name) => statSync(path.join(dir, name)).isDirectory());

  for (const semester of folders(semesters)) {
    for (const subject of folders(path.join(semesters, semester))) {
      for (const lecture of folders(path.join(semesters, semester, subject))) {
        const file = path.join(semesters, semester, subject, lecture, "index.html");
        if (!existsSync(file) || !readFileSync(file, "utf8").includes(PENDING)) continue;

        pages.push({
          file,
          route: `/semesters/${semester}/${subject}/${lecture}`,
          base: `/pdf/${semester}/${subject}/${lecture}`,
        });
      }
    }
  }

  return pages;
}

/* ---------- Serving the built site to the browser ---------- */

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
};

function serve() {
  const server = createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname);
    let file = path.join(DIST, pathname);

    if (!file.startsWith(DIST)) {
      response.writeHead(403).end();
      return;
    }

    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
    else if (!existsSync(file) && existsSync(`${file}/index.html`)) file = `${file}/index.html`;

    if (!existsSync(file)) {
      response.writeHead(404).end();
      return;
    }

    response.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream" });
    createReadStream(file).pipe(response);
  });

  return new Promise<{ url: string; close(): void }>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({ url: `http://127.0.0.1:${port}`, close: () => server.close() });
    });
  });
}

/* ---------- Finding a browser ---------- */

type Playwright = typeof import("playwright-core");

function loadPlaywright(): Playwright | null {
  // On a build server the browser lives where netlify/plugins/notex-cache keeps it.
  if ((process.env.NETLIFY || process.env.CI) && !process.env.PLAYWRIGHT_BROWSERS_PATH) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(ROOT, "node_modules", ".cache", "ms-playwright");
  }

  try {
    return createRequire(import.meta.url)("playwright-core");
  } catch {
    return null;
  }
}

async function launch(playwright: Playwright) {
  const { chromium } = playwright;

  try {
    return await chromium.launch();
  } catch {
    // Not installed. On a build server, install it (it is cached for next time).
  }

  if (process.env.NETLIFY || process.env.CI) {
    say("installing a headless Chromium (once; Netlify keeps it between builds)…");
    const cli = path.join(path.dirname(createRequire(import.meta.url).resolve("playwright-core/package.json")), "cli.js");
    const installed = spawnSync(process.execPath, [cli, "install", "--only-shell", "chromium"], { stdio: "inherit" });

    if (installed.status === 0) {
      try {
        return await chromium.launch();
      } catch (error) {
        say(`the installed Chromium wouldn't start: ${(error as Error).message.split("\n")[0]}`);
      }
    }
  }

  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ channel });
    } catch {
      // Try the next one.
    }
  }

  return null;
}

/* ---------- One PDF ---------- */

/** Each page size's margins. The bottom one holds the page number. */
const MARGINS: Record<PageSize, { top: string; bottom: string; left: string; right: string }> = {
  a4: { top: "20mm", bottom: "18mm", left: "18mm", right: "18mm" },
  a5: { top: "14mm", bottom: "14mm", left: "13mm", right: "13mm" },
};

/**
 * Nothing at the top of a page; at the bottom, the page number alone, on the
 * side the note is read from. The browser's own fonts draw it (digits only).
 */
function pageNumber(size: PageSize, direction: "ltr" | "rtl") {
  const side = MARGINS[size].left;
  const style = `width: 100%; padding: 0 ${side}; font-family: Inter, 'Segoe UI', Arial, sans-serif; font-size: 9px; color: #9b9a97; text-align: ${direction === "rtl" ? "left" : "right"};`;

  return {
    headerTemplate: "<span></span>",
    footerTemplate: `<div style="${style}"><span class="pageNumber"></span></div>`,
  };
}

async function makePdf(page: import("playwright-core").Page, url: string, out: string, size: PageSize, text: TextSize) {
  await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 });

  // What the reader would see once everything is in: every picture loaded
  // (not left for "when scrolled to"), every font, every callout open, laid
  // out for this page size and text size (the print styles in global.css).
  const direction = await page.evaluate(
    async ({ size, text }) => {
      document.documentElement.dataset.pdfSize = size;
      document.documentElement.dataset.pdfText = text;

      document.querySelectorAll<HTMLImageElement>("img").forEach((image) => {
        image.loading = "eager";
      });
      document.querySelectorAll<HTMLDetailsElement>("details").forEach((details) => {
        details.open = true;
      });

      const settled = (image: HTMLImageElement) =>
        new Promise((resolve) => {
          if (image.complete) return resolve(null);
          image.addEventListener("load", resolve, { once: true });
          image.addEventListener("error", resolve, { once: true });
        });

      await Promise.all([...document.images].map(settled));
      await document.fonts.ready;

      return document.querySelector("article.prose")?.getAttribute("dir") === "rtl" ? "rtl" : "ltr";
    },
    { size, text },
  );

  await page.emulateMedia({ media: "print", colorScheme: "light" });

  mkdirSync(path.dirname(out), { recursive: true });
  await page.pdf({
    path: out,
    format: size === "a5" ? "A5" : "A4",
    printBackground: true,
    displayHeaderFooter: true,
    ...pageNumber(size, direction),
    margin: MARGINS[size],
  });
}

/* ---------- All of them ---------- */

async function main() {
  const pages = notePages();

  if (pages.length === 0) {
    say("no note pages to make PDFs of.");
    return;
  }

  const playwright = loadPlaywright();
  if (!playwright) {
    say("playwright-core isn't installed: skipping PDFs.");
    return;
  }

  mkdirSync(CACHE, { recursive: true });

  // Which notes changed since last time? A page's HTML names its styles by
  // their contents too, so a change of look counts as a change.
  const notes = pages.map((note) => ({ ...note, html: readFileSync(note.file, "utf8") }));

  const work = notes.flatMap((note) =>
    PDF_VARIANTS.map(({ size, text }) => {
      const key = createHash("sha256").update(LAYOUT_VERSION).update(note.route).update(size).update(text).update(note.html).digest("hex").slice(0, 32);
      return { ...note, size, text, out: path.join(DIST, pdfVariantHref(note.base, size, text)), cached: path.join(CACHE, `${key}.pdf`) };
    }),
  );

  const todo = work.filter((note) => !existsSync(note.cached));
  let browser: Awaited<ReturnType<typeof launch>> = null;
  let server: Awaited<ReturnType<typeof serve>> | null = null;

  if (todo.length > 0) {
    browser = await launch(playwright);

    if (!browser) {
      say("no browser found (Playwright's Chromium, Edge or Chrome): skipping PDFs.");
      return;
    }

    server = await serve();
    say(`making ${todo.length} PDF(s), reusing ${work.length - todo.length}…`);

    const context = await browser.newContext({
      viewport: { width: 1000, height: 1400 },
      colorScheme: "light",
      reducedMotion: "reduce",
      // The site's offline cache has no business here.
      serviceWorkers: "block",
    });

    const queue = [...todo];
    let failed = 0;

    const worker = async () => {
      const page = await context.newPage();

      for (let note = queue.shift(); note; note = queue.shift()) {
        try {
          await makePdf(page, server!.url + note.route, note.cached, note.size, note.text);
        } catch (error) {
          failed++;
          say(`couldn't make ${note.route} (${note.size}, ${note.text}): ${(error as Error).message.split("\n")[0]}`);
        }
      }

      await page.close();
    };

    await Promise.all(Array.from({ length: 3 }, worker));
    await context.close();

    if (failed) say(`${failed} PDF(s) couldn't be made; those notes' dialogs will say so.`);
  } else {
    say(`all ${work.length} PDFs unchanged since the last build.`);
  }

  // Put each PDF in place, and tell each page whose four versions are all
  // there that its downloads are ready.
  let ready = 0;

  for (const version of work) {
    if (!existsSync(version.cached)) continue;

    mkdirSync(path.dirname(version.out), { recursive: true });
    copyFileSync(version.cached, version.out);
  }

  for (const note of notes) {
    const complete = work.filter((version) => version.file === note.file).every((version) => existsSync(version.cached));
    if (!complete) continue;

    writeFileSync(note.file, note.html.replace(PENDING, READY));
    ready++;
  }

  await browser?.close();
  server?.close();
  say(`${ready} of ${notes.length} notes have their ${PDF_VARIANTS.length} PDFs.`);
}

main().catch((error) => {
  // A PDF problem must never stop the site from being published.
  say(`skipped after an error: ${(error as Error).stack ?? error}`);
});
