/**
 * Takes the brand's drawings (@notex/design-tokens/brand.js: one path for the
 * X, one for each word) apart, so Studio's entrance can move each piece by
 * itself (controls.css, "The logo's entrance"). Nothing is redrawn: together
 * the pieces are the same drawing (tests/logo-pieces.test.ts).
 */

/** The separate outlines in a path. */
const outlines = (d: string) => d.split(/(?=M)/).filter((part) => part.trim());

/** The three pieces of the X: two blades on the left, and the right piece. */
export function blades(d: string) {
  const [bottom, top, wing] = outlines(d);
  return { top, bottom, wing };
}

/** How far an outline reaches, left to right. (The drawings use absolute commands only.) */
function reach(outline: string): [number, number] {
  const across: number[] = [];

  for (const [, command, rest] of outline.matchAll(/([MLQCH])([^A-Z]*)/g)) {
    const numbers = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    across.push(...(command === "H" ? numbers : numbers.filter((_, at) => at % 2 === 0)));
  }

  return [Math.min(...across), Math.max(...across)];
}

/** A word's letters from left to right: outlines over one another are one letter (an o and its hole, an i and its dot). */
export function letters(d: string): string[] {
  const found: { from: number; to: number; d: string }[] = [];

  for (const outline of outlines(d)) {
    const [from, to] = reach(outline);
    const same = found.find((letter) => {
      const shared = Math.min(to, letter.to) - Math.max(from, letter.from);
      return shared > Math.min(to - from, letter.to - letter.from) / 2;
    });

    if (same) {
      same.d += outline;
      same.from = Math.min(same.from, from);
      same.to = Math.max(same.to, to);
    } else {
      found.push({ from, to, d: outline });
    }
  }

  return found.sort((a, b) => a.from - b.from).map((letter) => letter.d);
}
