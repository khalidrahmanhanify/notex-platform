import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installer } from "./installer.mjs";
import { buildAll } from "./build.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const target = installer(process.platform, process.arch);
const electronPackage = require.resolve("electron/package.json");
const electronVersion = JSON.parse(readFileSync(electronPackage, "utf8")).version;
const electronDist = path.join(path.dirname(electronPackage), "dist");

console.log("Building NoteX Studio…");
await buildAll();

console.log(`Packing it with Electron ${electronVersion}…`);
const { build } = await import("electron-builder");

const artifacts = await build({
  projectDir: ROOT,
  targets: target.targets,
  publish: "never",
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
    ...target.config,
  },
});

const output = artifacts.find((file) => file.endsWith(target.extension));
if (!output) throw new Error(`No ${target.extension} installer was produced.`);
console.log(`Built ${output}`);
