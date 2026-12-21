/**
 * The versions of a note's PDF: page size A4 or A5, text normal or large
 * (the owner's choice, 2026-12-21). scripts/build/pdfs.ts makes every
 * version; the note page's "Download PDF" dialog offers them.
 *
 * The A4, normal-text version keeps the address the PDF has always had,
 * /pdf/<semester>/<subject>/<lecture>.pdf; the others sit beside it.
 */

export type PageSize = "a4" | "a5";
export type TextSize = "normal" | "large";

export const PDF_VARIANTS: ReadonlyArray<{ size: PageSize; text: TextSize }> = [
  { size: "a4", text: "normal" },
  { size: "a4", text: "large" },
  { size: "a5", text: "normal" },
  { size: "a5", text: "large" },
];

const suffix = (size: PageSize, text: TextSize) =>
  size === "a4" && text === "normal" ? "" : `.${size}${text === "large" ? "-large" : ""}`;

/** `base` is the PDF's address without ".pdf": /pdf/<semester>/<subject>/<lecture>. */
export const pdfVariantHref = (base: string, size: PageSize, text: TextSize) =>
  `${base}${suffix(size, text)}.pdf`;

/** `baseName` is the usual file name without ".pdf"; other versions say what they are. */
export function pdfVariantFileName(baseName: string, size: PageSize, text: TextSize) {
  const notes = [size === "a5" ? "A5" : null, text === "large" ? "large text" : null].filter(Boolean);
  return notes.length > 0 ? `${baseName} (${notes.join(", ")}).pdf` : `${baseName}.pdf`;
}
