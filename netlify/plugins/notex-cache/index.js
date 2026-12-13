/**
 * Keeps two folders between Netlify builds, so a build after adding one note
 * only makes that note's PDF (scripts/build/pdfs.ts):
 *
 * - node_modules/.cache/notex-pdf: every note's PDF, named by what its page held
 * - node_modules/.cache/ms-playwright: the headless browser that draws them
 *
 * Without this, every build would download the browser and redraw all PDFs.
 */

const FOLDERS = ["node_modules/.cache/notex-pdf", "node_modules/.cache/ms-playwright"];

export const onPreBuild = async ({ utils }) => {
  for (const folder of FOLDERS) {
    const restored = await utils.cache.restore(folder);
    console.log(`notex-cache: ${folder} ${restored ? "restored" : "not kept yet"}`);
  }
};

export const onPostBuild = async ({ utils }) => {
  for (const folder of FOLDERS) {
    const saved = await utils.cache.save(folder);
    console.log(`notex-cache: ${folder} ${saved ? "kept for next time" : "nothing to keep"}`);
  }
};
