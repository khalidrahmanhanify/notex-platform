/**
 * Downloading a file with progress (apps/web/src/lib/save-file.ts): what the
 * PDF dialog and the PDF viewer use to fetch a PDF before saving or showing it.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { fetchWithProgress } from "../apps/web/src/lib/save-file.ts";

async function serve(status: number, body: Buffer) {
  const server = createServer((_, response) => {
    response.writeHead(status, { "Content-Type": "application/pdf", "Content-Length": body.length });
    // Two pieces, so progress is reported along the way.
    response.write(body.subarray(0, body.length / 2));
    setTimeout(() => response.end(body.subarray(body.length / 2)), 20);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/file.pdf`, close: () => server.close() };
}

test("a download reports how far it has got and ends with the whole file", async () => {
  const body = Buffer.alloc(64_000, 7);
  const server = await serve(200, body);
  const seen: (number | null)[] = [];

  try {
    const blob = await fetchWithProgress(server.url, (fraction) => seen.push(fraction));

    assert.equal(blob.size, body.length);
    assert.equal(blob.type, "application/pdf");
    assert.ok(seen.length >= 2, "progress is reported more than once");
    assert.equal(seen.at(-1), 1);
    assert.ok(seen.every((fraction, i) => i === 0 || (fraction ?? 0) >= (seen[i - 1] ?? 0)), "progress only goes up");
  } finally {
    server.close();
  }
});

test("a file that isn't there is an error, not an empty file", async () => {
  const server = await serve(404, Buffer.from("missing"));

  try {
    await assert.rejects(fetchWithProgress(server.url, () => {}));
  } finally {
    server.close();
  }
});
