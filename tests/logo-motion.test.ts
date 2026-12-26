/**
 * Where the animated logo's canvas sits over the still logo
 * (packages/design-tokens/logo-motion.js). The canvas is the Rive artboard,
 * which has 60 units of room on every side of the logo, so it hangs outside
 * the still logo's box by exactly that much and the two drawings line up.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { LOGO_MOTION, logoCanvasBox, mountLogoMotion } from "../packages/design-tokens/logo-motion.js";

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

/*
 * Mounting, with just enough of a page and of Rive to run it: a host holding
 * the still logo, and a player whose file "loads" and whose intro "ends" when
 * the test says so.
 */
function page() {
  const canvases: { style: Record<string, string>; remove(): void }[] = [];
  const still = { style: { visibility: "" } };
  const host = { style: {}, querySelector: () => still, append: (canvas: (typeof canvases)[number]) => canvases.push(canvas) };

  const context = { fillRect() {}, getImageData: () => ({ data: [1, 2, 3, 255] }) };
  Object.assign(globalThis, {
    document: {
      createElement: () => {
        const canvas = {
          style: {} as Record<string, string>,
          setAttribute() {},
          getContext: () => context,
          remove: () => void (canvases.includes(canvas) && canvases.splice(canvases.indexOf(canvas), 1)),
        };
        return canvas;
      },
    },
    getComputedStyle: () => ({ color: "#222", getPropertyValue: () => "#7852EE" }),
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: (work: () => void) => work(),
  });

  return { host: host as unknown as HTMLElement, still, canvases };
}

const players: { load(): void; endIntro(): void; cleaned: boolean }[] = [];

const runtime = async () => ({
  RuntimeLoader: { setWasmUrl() {} },
  Layout: class {},
  Fit: {},
  Alignment: {},
  Rive: class {
    ended: (() => void)[] = [];
    viewModelInstance = { color: () => null, boolean: () => null, trigger: (name: string) => ({ on: (work: () => void) => name === "introDone" && this.ended.push(work), trigger() {} }) };
    constructor(options: { onLoad(): void }) {
      const player = { load: () => options.onLoad(), endIntro: () => this.ended.forEach((work) => work()), cleaned: false };
      this.cleanup = () => void (player.cleaned = true);
      players.push(player);
    }
    cleanup: () => void;
    resizeDrawingSurfaceToCanvas() {}
  },
});

const options = { variant: "wordmark" as const, src: "logo.riv", wasmUrl: "rive.wasm", runtime };
const started = () => new Promise((resolve) => setImmediate(resolve));

test("the still logo stays until the file says it is built, however long Rive's splash screen takes", async () => {
  const { host, still, canvases } = page();
  mock.timers.enable({ apis: ["setTimeout"] });

  try {
    const mounting = mountLogoMotion(host, options);
    await started();
    players.at(-1)!.load();
    await mounting;

    // The splash (about 2.3 s of black) and the intro play unseen.
    mock.timers.tick(3200);
    assert.equal(canvases[0].style.opacity, "0");
    assert.equal(still.style.visibility, "");

    players.at(-1)!.endIntro();
    assert.equal(canvases[0].style.opacity, "1");
    assert.equal(still.style.visibility, "hidden");
  } finally {
    mock.timers.reset();
  }
});

test("a mount cancelled while it loads puts the still logo back at once, and leaves the next one alone", async () => {
  const { host, still, canvases } = page();

  // React's development mode: mounted, unmounted, mounted again.
  const first = new AbortController();
  const cancelled = mountLogoMotion(host, { ...options, intro: true, signal: first.signal });
  assert.equal(still.style.visibility, "hidden");
  await started();

  first.abort();
  assert.equal(still.style.visibility, "");
  assert.equal(canvases.length, 0);

  const mounting = mountLogoMotion(host, { ...options, intro: true });
  await started();
  const [a, b] = players.slice(-2);
  a.load();
  b.load();

  assert.equal(await cancelled, null);
  assert.ok(await mounting);
  assert.equal(a.cleaned, true);
  assert.equal(canvases.length, 1);
  assert.equal(still.style.visibility, "hidden", "the still logo doesn't come back under the second one");
});
