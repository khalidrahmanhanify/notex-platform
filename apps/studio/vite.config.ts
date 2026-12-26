import { createReadStream } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { CHANGING_METHODS, coverFile, handle, noteImageFile, Problem } from "./electron/services/library.ts";
import { handlePublish, PUBLISH_METHODS, Publisher } from "./electron/services/publish.ts";

const LIBRARY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/*
 * Publishing works here too, but is off unless asked for
 * (NOTEX_AUTO_PUBLISH=1), so trying Studio out in a browser never sends
 * anything to GitHub by itself. "Publish now" still does what it says.
 */
let publisher: Publisher | null = null;
const publisherFor = () =>
  (publisher ??= new Publisher(LIBRARY, { auto: process.env.NOTEX_AUTO_PUBLISH === "1" }));

/**
 * While developing, the pages can be opened in an ordinary browser. There is
 * no desktop app behind them there, so this stands in for it: the same
 * library operations, on the library this project is in, for this computer
 * only. It is not part of the built app.
 */
function devBridge(): Plugin {
  return {
    name: "notex-studio-dev-bridge",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__notex/cover/", (request, response) => {
        const file = coverFile(LIBRARY, decodeURIComponent((request.url ?? "").slice(1)));

        if (!file) {
          response.statusCode = 404;
          return response.end();
        }

        createReadStream(file).pipe(response);
      });

      server.middlewares.use("/__notex/note-image/", (request, response) => {
        const parts = decodeURIComponent((request.url ?? "").slice(1).split("?")[0]).split("/");
        const file = noteImageFile(LIBRARY, parts.slice(0, 2).join("/"), parts.slice(2).join("/"));

        if (!file) {
          response.statusCode = 404;
          return response.end();
        }

        if (file.endsWith(".svg")) response.setHeader("Content-Type", "image/svg+xml");
        createReadStream(file).pipe(response);
      });

      server.middlewares.use("/__notex/call", (request, response) => {
        const chunks: Buffer[] = [];

        request.on("data", (chunk) => chunks.push(chunk));
        request.on("end", async () => {
          response.setHeader("Content-Type", "application/json");

          try {
            // Only this page may ask: a form on another site can't send this header.
            if (request.method !== "POST" || request.headers["x-notex-studio"] !== "1") {
              throw new Problem("Not allowed.");
            }

            const { method, args } = JSON.parse(Buffer.concat(chunks).toString("utf8"));

            if (PUBLISH_METHODS.has(method)) {
              response.end(JSON.stringify({ ok: true, value: await handlePublish(publisherFor(), method, args) }));
              return;
            }

            const value = handle(LIBRARY, method, args);
            if (CHANGING_METHODS.has(method)) publisherFor().changed();

            response.end(JSON.stringify({ ok: true, value }));
          } catch (error) {
            if (!(error instanceof Problem)) console.error(error);

            response.end(
              JSON.stringify({
                ok: false,
                error: error instanceof Problem ? error.message : "Something went wrong inside Studio.",
              }),
            );
          }
        });
      });
    },
  };
}

/**
 * The built app runs nothing but its own code: no scripts written into the
 * page, none from the network. Pictures may come from the library, or from
 * the web where a note links to one.
 */
function contentSecurityPolicy(): Plugin {
  return {
    name: "notex-studio-csp",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "meta",
        injectTo: "head-prepend",
        attrs: {
          "http-equiv": "Content-Security-Policy",
          content:
            // 'wasm-unsafe-eval': only for compiling the animated logo's player (WebAssembly).
            "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' notex: data: https:; style-src 'self' 'unsafe-inline'; font-src 'self' data:",
        },
      },
    ],
  };
}

export default defineConfig({
  // The built pages are opened from disk, so their addresses are relative.
  base: "./",
  plugins: [react(), tailwindcss(), devBridge(), contentSecurityPolicy()],
  build: { outDir: "dist", emptyOutDir: true },
});
