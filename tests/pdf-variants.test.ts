/**
 * The four versions of every note's PDF (A4 or A5, normal or large text):
 * their addresses and file names. The build (scripts/build/pdfs.ts) writes
 * them and the note page's "Download PDF" dialog asks for them, so both read
 * these names from one place.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { PDF_VARIANTS, pdfVariantFileName, pdfVariantHref } from "@notex/content-schema/pdf";

test("the A4, normal-text PDF keeps today's address; the others sit beside it", () => {
  const base = "/pdf/semester-4/web-technologies/lecture-1";

  assert.equal(pdfVariantHref(base, "a4", "normal"), `${base}.pdf`);
  assert.equal(pdfVariantHref(base, "a4", "large"), `${base}.a4-large.pdf`);
  assert.equal(pdfVariantHref(base, "a5", "normal"), `${base}.a5.pdf`);
  assert.equal(pdfVariantHref(base, "a5", "large"), `${base}.a5-large.pdf`);
  assert.equal(PDF_VARIANTS.length, 4);
  assert.deepEqual(PDF_VARIANTS[0], { size: "a4", text: "normal" });
});

test("a PDF's file name says which version it is, except the usual one", () => {
  const name = "Web Technologies - Lecture 1 - HTML";

  assert.equal(pdfVariantFileName(name, "a4", "normal"), `${name}.pdf`);
  assert.equal(pdfVariantFileName(name, "a5", "large"), `${name} (A5, large text).pdf`);
  assert.equal(pdfVariantFileName(name, "a4", "large"), `${name} (large text).pdf`);
  assert.equal(pdfVariantFileName(name, "a5", "normal"), `${name} (A5).pdf`);
});
