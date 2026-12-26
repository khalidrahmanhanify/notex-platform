/**
 * Text as it is compared when searching: capitals, accents and the marks and
 * letter forms that are typed differently on different Dari, Pashto and
 * Arabic keyboards make no difference. Used where the library is searched
 * (electron/services/search.ts) and where a note shows what was found
 * (found.ts), so both agree.
 */

/** Letters that are the same letter to a reader. */
const SAME: Record<string, string> = { "ي": "ی", "ى": "ی", "ئ": "ی", "ك": "ک", "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ة": "ه", "ۀ": "ه", "ؤ": "و" };

export interface Folded {
  text: string;
  /** For each character of `text`, where it was in the original. */
  at: number[];
}

export function fold(original: string): Folded {
  let text = "";
  const at: number[] = [];

  for (let index = 0; index < original.length; index++) {
    const code = original.charCodeAt(index);

    if (code < 128) {
      text += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : original[index];
      at.push(index);
      continue;
    }

    const letter = SAME[original[index]] ?? original[index].toLowerCase().normalize("NFKD");

    // Accents and vowel marks, the Arabic stretcher, and the half-space and other unseen joiners.
    for (const part of letter.replace(/[\p{M}\u0640\u200b-\u200f\u2060\ufeff]/gu, "")) {
      text += SAME[part] ?? part;
      for (let unit = 0; unit < part.length; unit++) at.push(index);
    }
  }

  return { text, at };
}

/** The original's start and end of a piece of the folded text. */
export const unfold = ({ at }: Folded, from: number, length: number): [number, number] => [at[from], at[from + length - 1] + 1];

/** Every place `piece` is in `text` (both folded). */
export function places(text: string, piece: string) {
  const found: number[] = [];
  if (piece) for (let from = text.indexOf(piece); from >= 0; from = text.indexOf(piece, from + piece.length)) found.push(from);
  return found;
}
