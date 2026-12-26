/**
 * After a search opens a note: goes to the place that was found and marks it
 * there (the other places more lightly), until the note is pressed or typed
 * in. Only painted, with the browser's own highlights: the note isn't touched.
 */

import { fold, places } from "./fold.ts";

export interface Find {
  text: string;
  /** Which of its places in the note to go to (0 is the first). */
  nth: number;
}

/** The note's text as it was searched: blocks apart, runs of spaces as one, and where each character is on the page. */
function readNote(note: HTMLElement) {
  const at: [Text, number][] = [];
  let text = "";
  let block: Element | null = null;

  const walker = document.createTreeWalker(note, NodeFilter.SHOW_TEXT);

  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const inside = node.parentElement?.closest("p, h1, h2, h3, h4, h5, h6, li, pre, td, th, summary") ?? null;
    const folded = fold(node.data);

    if (inside !== block && text && !text.endsWith(" ")) {
      text += " ";
      at.push([node, 0]);
    }
    block = inside;

    for (let index = 0; index < folded.text.length; index++) {
      const letter = /\s/.test(folded.text[index]) ? " " : folded.text[index];
      if (letter === " " && text.endsWith(" ")) continue;
      text += letter;
      at.push([node, folded.at[index]]);
    }
  }

  return { text, at };
}

export function clearFound() {
  CSS.highlights.delete("found");
  CSS.highlights.delete("found-here");
}

/** Marks it and brings it to the middle of the window. False when the note doesn't have it (on screen, that is). */
export function showFound(note: HTMLElement, { text, nth }: Find) {
  const piece = fold(text).text.replace(/\s+/g, " ").trim();
  const read = readNote(note);
  const all = places(read.text, piece);

  clearFound();
  if (all.length === 0) return false;

  const ranges = all.map((from) => {
    const range = document.createRange();
    const [end, offset] = read.at[from + piece.length - 1];
    range.setStart(...read.at[from]);
    range.setEnd(end, offset + 1);
    return range;
  });

  const [here] = ranges.splice(Math.min(nth, ranges.length - 1), 1);
  CSS.highlights.set("found", new Highlight(...ranges));
  CSS.highlights.set("found-here", new Highlight(here));

  const view = note.closest(".scroll-view");
  if (view) {
    const box = view.getBoundingClientRect();
    view.scrollTop += here.getBoundingClientRect().top - box.top - box.height * 0.4;
  }

  for (const kind of ["pointerdown", "keydown"]) note.addEventListener(kind, clearFound, { once: true });
  return true;
}
