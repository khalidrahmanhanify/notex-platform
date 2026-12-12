/**
 * Checks the whole content library. Run before every build and by CI:
 *
 *   pnpm validate:content
 *
 * Content that is wrong fails here, loudly, instead of quietly going
 * missing from the site.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLibrary, missingFiles, storageUsed } from "@notex/content-engine";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const library = loadLibrary(ROOT);
const missing = missingFiles(ROOT, library);
const storage = storageUsed(ROOT);
const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(0)} MB`;

console.log(
  `${library.semesters.length} semesters, ${library.subjects.length} subjects, ${library.resources.length} resources.`,
);
console.log(`Attachments: ${megabytes(storage.documents)} of documents, ${megabytes(storage.images)} of images.`);

if (missing.length > 0) {
  console.log(`\n${missing.length} listed file(s) not added yet (shown as "Not uploaded yet" on the site):`);
  for (const file of missing) console.log(`  - ${file.subject}: ${file.title} (${file.path})`);
}

if (library.problems.length > 0) {
  console.error(`\n${library.problems.length} problem(s) must be fixed before this can be published:`);
  for (const problem of library.problems) console.error(`  ✗ ${problem.file}: ${problem.message}`);
  process.exit(1);
}

console.log("\nContent is valid.");
