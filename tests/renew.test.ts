/**
 * What the installed app fetches again after the site changed
 * (apps/web/src/lib/offline/renew.ts): pages with their pictures, files on
 * Wi-Fi only, and one thing at a time.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { renewSaved } from "../apps/web/src/lib/offline/renew.ts";

/** Savers that take a moment, and note what they were asked and how many ran at once. */
function savers() {
  const saved: string[] = [];
  let active = 0;
  const watch = { saved, most: 0 };

  const saver = (kind: string) => async (address: string) => {
    watch.most = Math.max(watch.most, ++active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    active--;
    saved.push(`${kind} ${address}`);
    if (address === "/broken/") throw new Error("network");
    return true;
  };

  return { watch, savePage: saver("page"), saveFile: saver("file") };
}

const changed = { refresh: ["/a/", "/b/"], stale: ["/pdf/a.pdf", "/pdf/b.pdf", "/pdf/c.pdf"] };

test("changed pages are saved with their pictures, then changed files, one at a time", async () => {
  const { watch, ...how } = savers();

  await renewSaved(changed, { ...how, filesToo: () => true });

  assert.deepEqual(watch.saved, ["page /a/", "page /b/", "file /pdf/a.pdf", "file /pdf/b.pdf", "file /pdf/c.pdf"]);
  assert.equal(watch.most, 1);
});

test("files wait for Wi-Fi, and stop when it goes", async () => {
  const { watch, ...how } = savers();
  let asked = 0;

  await renewSaved(changed, { ...how, filesToo: () => ++asked === 1 });

  assert.deepEqual(watch.saved, ["page /a/", "page /b/", "file /pdf/a.pdf"]);
});

test("one that fails doesn't stop the rest", async () => {
  const { watch, ...how } = savers();

  await renewSaved({ refresh: ["/broken/", "/b/"], stale: [] }, { ...how, filesToo: () => true });

  assert.deepEqual(watch.saved, ["page /broken/", "page /b/"]);
});
