/**
 * Where the animated logo's canvas sits over the still logo
 * (packages/design-tokens/logo-motion.js). The canvas is the Rive artboard,
 * which has 60 units of room on every side of the logo, so it hangs outside
 * the still logo's box by exactly that much and the two drawings line up.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { LOGO_MOTION, logoCanvasBox } from "../packages/design-tokens/logo-motion.js";

const percent = (value: string) => Number(value.replace("%", ""));

test("each variant's canvas hangs outside the still logo by the artboard's room", () => {
  const expected = {
    symbol: { left: -17.094, top: -21.505, width: 134.188, height: 143.011 },
    wordmark: { left: -4.898, top: -21.505, width: 109.796, height: 143.011 },
    studioWordmark: { left: -5.526, top: -21.505, width: 111.07, height: 143.011 },
  } as const;

  for (const [variant, box] of Object.entries(expected)) {
    const placed = logoCanvasBox(variant as keyof typeof expected);
    for (const side of ["left", "top", "width", "height"] as const) {
      assert.ok(Math.abs(percent(placed[side]) - box[side]) < 0.001, `${variant} ${side}: ${placed[side]}`);
    }
  }
});

test("the three artboards are the ones in the file", () => {
  assert.equal(LOGO_MOTION.stateMachine, "Logo");
  assert.deepEqual(
    Object.values(LOGO_MOTION.variants).map((variant) => variant.artboard),
    ["Mark", "NoteX", "NoteX Studio"],
  );
});
