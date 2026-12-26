/**
 * The logo's pieces (apps/studio/src/logo-pieces.ts): Studio's own entrance
 * moves each one by itself, so the brand's drawings (one path for the X, one
 * per word) are taken apart, and put together again they must be the same.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { blades, letters } from "../apps/studio/src/logo-pieces.ts";
import { brand } from "../packages/design-tokens/brand.js";

const outlines = (d: string) => d.split(/(?=M)/).map((part) => part.trim()).filter(Boolean).sort();

test("the X is its three pieces: the top blade, the bottom blade, the right piece", () => {
  for (const drawing of [brand.symbol, brand.studioWordmark]) {
    const { top, bottom, wing } = blades(drawing.mark.d);

    assert.match(top, /^M 0 44 /);
    assert.match(bottom, /^M 209 163 /);
    assert.match(wing, /^M 251\.7 1\.7 /);
    assert.deepEqual(outlines(top + bottom + wing), outlines(drawing.mark.d));
  }
});

test("a word is its letters, from left to right, each with its holes and its dot", () => {
  const [note, studio] = brand.studioWordmark.word.map((word) => letters(word.d));

  // N o t e X, S t u d i o: how many outlines each letter has.
  assert.deepEqual(note.map((letter) => outlines(letter).length), [1, 2, 1, 2, 1]);
  assert.deepEqual(studio.map((letter) => outlines(letter).length), [1, 1, 1, 2, 2, 2]);
  assert.match(note[0], /^M 0 2 /);
  assert.match(note[4], /^M 621 2 /);
  assert.match(studio[0], /^M450\.8 /);
});

test("the letters put together are the whole word: nothing lost, nothing changed", () => {
  for (const word of brand.studioWordmark.word) assert.deepEqual(outlines(letters(word.d).join(" ")), outlines(word.d));
});
