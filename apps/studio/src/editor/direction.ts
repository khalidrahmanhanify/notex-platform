/**
 * Which way each paragraph reads.
 *
 * A note has one direction (Dari and Pashto right to left, English left to
 * right), and everything that holds other blocks follows it: lists keep their
 * bullets and numbers on the note's side, tables run the note's way, callouts
 * keep their icon at its start. A paragraph or heading written mostly in the
 * other script turns round on its own (an English sentence in a Dari note
 * reads left to right), so its words, punctuation and caret sit where they
 * belong. It is decided by which script has more letters in it, not by the
 * first letter, so "HTML یک زبان است" stays a Dari sentence. Code and
 * formulas don't count, and an empty line follows the note.
 *
 * Nothing is stored: it is how the editor draws the note, not what it says.
 */

import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

const RIGHT_TO_LEFT = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}]/gu;
const LETTER = /\p{L}/gu;

type Direction = "rtl" | "ltr";

/** A line's own words: code is left out. */
function wordsOf(block: PMNode) {
  let words = "";

  block.forEach((child) => {
    if (child.isText && !child.marks.some((mark) => mark.type.spec.code)) words += child.text;
  });

  return words;
}

/** The way a line reads: the way most of its letters do, or the note's way when it's a tie. */
export function directionOf(words: string, note: Direction): Direction {
  const all = words.match(LETTER)?.length ?? 0;
  if (all === 0) return note;

  const rtl = words.match(RIGHT_TO_LEFT)?.length ?? 0;
  const ltr = all - rtl;

  return rtl > ltr ? "rtl" : ltr > rtl ? "ltr" : note;
}

/** A mark for every line that reads against the note. */
function marksFor(doc: PMNode, from: number, to: number, note: Direction) {
  const found: Decoration[] = [];

  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return true;

    if (!node.type.spec.code) {
      const dir = directionOf(wordsOf(node), note);
      if (dir !== note) found.push(Decoration.node(pos, pos + node.nodeSize, { dir }));
    }

    return false;
  });

  return found;
}

export const directionKey = new PluginKey<DecorationSet>("blockDirection");

/** Ask the editor to look again (the note's language changed). */
export const redirect = (tr: Transaction) => tr.setMeta(directionKey, true);

export const BlockDirection = Extension.create<{ rtl: () => boolean }>({
  name: "blockDirection",

  addOptions() {
    return { rtl: () => false };
  },

  addProseMirrorPlugins() {
    const note = (): Direction => (this.options.rtl() ? "rtl" : "ltr");

    return [
      new Plugin({
        key: directionKey,
        state: {
          init: (_, state) => DecorationSet.create(state.doc, marksFor(state.doc, 0, state.doc.content.size, note())),

          apply(tr, set) {
            if (tr.getMeta(directionKey)) return DecorationSet.create(tr.doc, marksFor(tr.doc, 0, tr.doc.content.size, note()));
            if (!tr.docChanged) return set;

            // Only the lines that were touched are looked at again.
            let next = set.map(tr.mapping, tr.doc);
            const size = tr.doc.content.size;

            tr.mapping.maps.forEach((map, index) => {
              const after = tr.mapping.slice(index + 1);

              map.forEach((_from, _to, start, end) => {
                const from = Math.max(0, after.map(start, -1) - 1);
                const to = Math.min(size, after.map(end, 1) + 1);

                tr.doc.nodesBetween(from, to, (node, pos) => {
                  if (!node.isTextblock) return true;
                  // (find also returns the neighbours' marks that touch this line: only its own go.)
                  const own = next.find(pos, pos + node.nodeSize).filter((mark) => mark.from === pos && mark.to === pos + node.nodeSize);
                  if (own.length > 0) next = next.remove(own);
                  return false;
                });

                next = next.add(tr.doc, marksFor(tr.doc, from, to, note()));
              });
            });

            return next;
          },
        },
        props: {
          decorations: (state) => directionKey.getState(state),
        },
      }),
    ];
  },
});
