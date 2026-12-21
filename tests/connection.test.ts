/**
 * Which connection the offline app thinks it is on
 * (apps/web/src/lib/offline/connection.ts): only Wi-Fi lets the installed
 * app download the current semester by itself; anything it can't tell
 * counts as mobile data.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { classify } from "../apps/web/src/lib/offline/connection.ts";

test("Wi-Fi and a cable count as Wi-Fi", () => {
  assert.equal(classify(true, { type: "wifi" }, null), "wifi");
  assert.equal(classify(true, { type: "ethernet" }, null), "wifi");
});

test("mobile data, and Data Saver on any connection, count as mobile data", () => {
  assert.equal(classify(true, { type: "cellular" }, null), "cellular");
  assert.equal(classify(true, { type: "wifi", saveData: true }, null), "cellular");
});

test("a phone that doesn't say (iPhone, computers) is unknown", () => {
  assert.equal(classify(true, undefined, null), "unknown");
  assert.equal(classify(true, {}, null), "unknown");
});

test("no connection is offline, whatever the type says", () => {
  assert.equal(classify(false, { type: "wifi" }, null), "offline");
});

test("a testing override wins", () => {
  assert.equal(classify(true, { type: "cellular" }, "wifi"), "wifi");
  assert.equal(classify(true, { type: "wifi" }, "offline"), "offline");
  assert.equal(classify(true, { type: "wifi" }, "nonsense"), "wifi");
});
