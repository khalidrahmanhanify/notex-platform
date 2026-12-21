/**
 * The queue the installed app downloads the current semester through
 * (apps/web/src/lib/offline/queue.ts): one thing at a time, in order,
 * skipping what fails, stopping when the connection says so.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { runQueue } from "../apps/web/src/lib/offline/queue.ts";

test("the queue goes through every address in order and reports progress", async () => {
  const fetched: string[] = [];
  const progress: [number, number][] = [];

  const result = await runQueue(
    ["/a/", "/b/", "/c.pdf"],
    async (address) => {
      fetched.push(address);
      return true;
    },
    () => false,
    (done, failed) => progress.push([done, failed]),
  );

  assert.equal(result, "done");
  assert.deepEqual(fetched, ["/a/", "/b/", "/c.pdf"]);
  assert.deepEqual(progress, [
    [1, 0],
    [2, 0],
    [3, 0],
  ]);
});

test("an address that fails is counted and skipped, and the rest still runs", async () => {
  const fetched: string[] = [];
  const progress: [number, number][] = [];

  const result = await runQueue(
    ["/a/", "/gone/", "/broken/", "/d/"],
    async (address) => {
      fetched.push(address);
      if (address === "/broken/") throw new Error("network");
      return address !== "/gone/";
    },
    () => false,
    (done, failed) => progress.push([done, failed]),
  );

  assert.equal(result, "done");
  assert.deepEqual(fetched, ["/a/", "/gone/", "/broken/", "/d/"]);
  assert.deepEqual(progress.at(-1), [2, 2]);
});

test("the queue stops when asked to pause and says so", async () => {
  const fetched: string[] = [];

  const result = await runQueue(
    ["/a/", "/b/", "/c/"],
    async (address) => {
      fetched.push(address);
      return true;
    },
    () => fetched.length >= 1,
    () => {},
  );

  assert.equal(result, "paused");
  assert.deepEqual(fetched, ["/a/"]);
});
