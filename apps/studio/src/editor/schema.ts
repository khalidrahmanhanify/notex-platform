/**
 * What a note can contain in the rich editor, and nothing about how it is
 * drawn: the editor's screen (RichEditor.tsx) adds that on top. Kept apart so
 * the tests can load it in Node and check that every note fits.
 *
 * It holds exactly what a note's Markdown can say, and a little more so that
 * nothing is lost:
 *
 * - lists remember whether they were written with blank lines between items
 *   (`spread`), numbered lists their first number;
 * - a table cell holds one line of text, as in Markdown, and remembers its
 *   column's alignment (`align`, the same in every cell of a column);
 * - inline code can also be bold or italic (by default it can't);
 * - callouts, and maths inline and on its own line;
 * - anything the editor doesn't understand is kept as raw Markdown, untouched.
 */

import { getSchema, mergeAttributes, Node, type AnyExtension, type JSONContent } from "@tiptap/core";
import Code from "@tiptap/extension-code";
import Image from "@tiptap/extension-image";
import { BulletList, ListItem, OrderedList, TaskItem, TaskList } from "@tiptap/extension-list";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import StarterKit from "@tiptap/starter-kit";

/** A list's or an item's blank lines: kept, never drawn. */
const spread = { spread: { default: false, rendered: false } };

const data = (element: HTMLElement, name: string) => element.getAttribute(`data-${name}`) ?? "";

/** A callout: "Note", "Exam point", … with blocks inside. */
export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,

  addAttributes() {
    return {
      type: { default: "note", rendered: false },
      name: { default: "", rendered: false },
      title: { default: "", rendered: false },
      fold: { default: "", rendered: false },
      syntax: { default: "alert", rendered: false },
    };
  },

  parseHTML() {
    return [
      {
        tag: "div[data-callout]",
        getAttrs: (element) => ({
          type: data(element, "callout") || "note",
          name: data(element, "name"),
          title: data(element, "title"),
          fold: data(element, "fold"),
          syntax: data(element, "syntax") || "alert",
        }),
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const { type, name, title, fold, syntax } = node.attrs;

    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        class: "callout",
        "data-callout": type,
        "data-name": name,
        "data-title": title,
        "data-fold": fold,
        "data-syntax": syntax,
      }),
      0,
    ];
  },
});

/** A formula in a line of text: $x^2$. */
export const InlineMath = Node.create({
  name: "inlineMath",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return { latex: { default: "", rendered: false } };
  },

  parseHTML() {
    return [{ tag: "span[data-math-inline]", getAttrs: (element) => ({ latex: data(element, "latex") }) }];
  },

  renderHTML({ node }) {
    return ["span", { "data-math-inline": "", "data-latex": node.attrs.latex }, node.attrs.latex];
  },
});

/** A formula on its own line: $$ … $$. */
export const MathBlock = Node.create({
  name: "mathBlock",
  group: "block",
  atom: true,
  selectable: true,

  addAttributes() {
    return { latex: { default: "", rendered: false } };
  },

  parseHTML() {
    return [{ tag: "div[data-math-block]", getAttrs: (element) => ({ latex: data(element, "latex") }) }];
  },

  renderHTML({ node }) {
    return ["div", { "data-math-block": "", "data-latex": node.attrs.latex }, node.attrs.latex];
  },
});

/** Markdown the editor doesn't know, kept exactly as it was: a block… */
export const RawBlock = Node.create({
  name: "rawBlock",
  group: "block",
  atom: true,

  addAttributes() {
    return { markdown: { default: "", rendered: false } };
  },

  parseHTML() {
    return [{ tag: "pre[data-raw-block]", getAttrs: (element) => ({ markdown: element.textContent ?? "" }) }];
  },

  renderHTML({ node }) {
    return ["pre", { "data-raw-block": "", class: "raw-markdown" }, node.attrs.markdown];
  },
});

/** …or a piece of a line. */
export const RawInline = Node.create({
  name: "rawInline",
  group: "inline",
  inline: true,
  atom: true,

  addAttributes() {
    return { markdown: { default: "", rendered: false } };
  },

  parseHTML() {
    return [{ tag: "code[data-raw-inline]", getAttrs: (element) => ({ markdown: element.textContent ?? "" }) }];
  },

  renderHTML({ node }) {
    return ["code", { "data-raw-inline": "", class: "raw-markdown" }, node.attrs.markdown];
  },
});

/**
 * Everything a note can hold. The screen passes its own versions of a few
 * (how pictures, formulas and callouts are drawn) through `replace`.
 */
export function noteExtensions(replace: Partial<Record<"image" | "callout" | "inlineMath" | "mathBlock", AnyExtension>> = {}) {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      bulletList: false,
      orderedList: false,
      listItem: false,
      code: false,
      // Markdown has no underline: a note can't keep one.
      underline: false,
      link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
    }),
    // Inline code that is also bold (**`like this`**) is common in the notes.
    Code.extend({ excludes: "" }),
    BulletList.extend({ addAttributes: () => ({ ...spread }) }),
    OrderedList.extend({
      addAttributes() {
        return { ...this.parent?.(), ...spread };
      },
    }),
    ListItem.extend({ addAttributes: () => ({ ...spread }) }),
    TaskList.extend({ addAttributes: () => ({ ...spread }) }),
    TaskItem.extend({
      addAttributes() {
        return { ...this.parent?.(), ...spread };
      },
    }).configure({ nested: true }),
    // No stored column widths, no merged cells: Markdown has neither.
    Table.configure({ resizable: false }),
    TableRow,
    // A Markdown table cell is one line: one paragraph, never a list or a heading.
    TableHeader.extend({ content: "paragraph" }),
    TableCell.extend({ content: "paragraph" }),
    // Pictures sit in lines of text, as Markdown has them.
    replace.image ?? Image.configure({ inline: true }),
    replace.callout ?? Callout,
    replace.inlineMath ?? InlineMath,
    replace.mathBlock ?? MathBlock,
    RawBlock,
    RawInline,
  ];
}

const schema = getSchema(noteExtensions());

/** Throws if a document doesn't fit what a note can hold. For the tests. */
export function checkDoc(doc: JSONContent) {
  schema.nodeFromJSON(doc).check();
}
