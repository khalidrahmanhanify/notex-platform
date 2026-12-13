/** Types for brand.js: the NoteX logo drawings, from the brand kit. */

export interface BrandPath {
  d: string;
  /** An SVG transform for this path, or "" for none. */
  transform: string;
}

export interface BrandDrawing {
  /** Cropped to the drawing. */
  viewBox: string;
  /** The X: drawn in the brand violet (--brand-mark). */
  mark: BrandPath;
  /** The letters: drawn in the text colour. Empty for the symbol alone. */
  word: BrandPath[];
}

export declare const brand: {
  colors: { violet: string; lightViolet: string; charcoal: string; white: string; paper: string };
  wordmark: BrandDrawing;
  studioWordmark: BrandDrawing;
  symbol: BrandDrawing;
};
