/**
 * A note's Markdown ↔ the rich editor's document.
 *
 * The Markdown is read with the same parser the website uses (remark, with
 * GitHub tables and maths), so the editor sees a note exactly as the site
 * does, and written back with remark too. Markdown stays what is stored.
 *
 * Writing normalises the style (`-` for bullets, `*` for emphasis, tables
 * padded into columns, …) but never the content: tests/editor.test.ts reads
 * every note in the library, writes it back, reads that again, and requires
 * the two readings to say the same thing.
 */

import { readCallout, writeCallout, type CalloutType, type MdNode } from "@notex/content-schema/callouts";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkStringify from "remark-stringify";
import { unified } from "unified";

export interface DocMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  text?: string;
  marks?: DocMark[];
}

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

const writer = unified()
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkStringify, {
    bullet: "-",
    emphasis: "*",
    strong: "*",
    fence: "`",
    fences: true,
    rule: "-",
    listItemIndent: "one",
    incrementListMarker: true,
    // Markdown kept as it was (and a callout's "[!TYPE]"), printed untouched.
    handlers: { raw: (node: MdNode) => node.value ?? "" } as never,
  });

/** Reads Markdown into a syntax tree, as the website does. */
export const parseMarkdown = (markdown: string) => parser.parse(markdown.replace(/\r\n?/g, "\n")) as unknown as MdNode;

/* =========================================================
   Markdown → document
   ========================================================= */

interface Reading {
  source: string;
}

/** The Markdown a node was written with, for what the editor keeps raw. */
const sourceOf = (node: MdNode, reading: Reading) => {
  const position = node.position as { start: { offset: number }; end: { offset: number } } | undefined;
  return position ? reading.source.slice(position.start.offset, position.end.offset) : (node.value ?? "");
};

function inline(node: MdNode, marks: DocMark[], reading: Reading): DocNode[] {
  const marked = (extra?: DocMark) => {
    const all = extra ? [...marks, extra] : marks;
    return all.length > 0 ? { marks: all } : {};
  };
  const inside = (mark: DocMark) => (node.children ?? []).flatMap((child) => inline(child, [...marks, mark], reading));

  switch (node.type) {
    case "text":
      return node.value ? [{ type: "text", text: node.value, ...marked() }] : [];
    case "strong":
      return inside({ type: "bold" });
    case "emphasis":
      return inside({ type: "italic" });
    case "delete":
      return inside({ type: "strike" });
    case "inlineCode":
      return node.value ? [{ type: "text", text: node.value, ...marked({ type: "code" }) }] : [];
    case "link":
      if (!node.children?.length) break;
      return inside({ type: "link", attrs: { href: node.url, title: node.title ?? null } });
    case "inlineMath":
      return [{ type: "inlineMath", attrs: { latex: node.value ?? "" }, ...marked() }];
    case "break":
      return [{ type: "hardBreak" }];
    case "image":
      return [{ type: "image", attrs: { src: node.url, alt: node.alt ?? null, title: node.title ?? null }, ...marked() }];
  }

  return [{ type: "rawInline", attrs: { markdown: sourceOf(node, reading) } }];
}

const inlines = (children: MdNode[] | undefined, reading: Reading) =>
  (children ?? []).flatMap((child) => inline(child, [], reading));

const paragraph = (content: DocNode[]): DocNode => (content.length > 0 ? { type: "paragraph", content } : { type: "paragraph" });

/** A list item must open with a paragraph. */
const opening = (content: DocNode[]) => (content[0]?.type === "paragraph" ? content : [paragraph([]), ...content]);

function block(node: MdNode, reading: Reading): DocNode[] {
  const inner = () => blocks(node.children ?? [], reading);

  switch (node.type) {
    case "paragraph":
      return [paragraph(inlines(node.children, reading))];

    case "heading":
      return [{ type: "heading", attrs: { level: node.depth }, content: inlines(node.children, reading) }];

    case "thematicBreak":
      return [{ type: "horizontalRule" }];

    case "code":
      if (node.meta) break;
      return [
        {
          type: "codeBlock",
          attrs: { language: (node.lang as string | null) ?? null },
          ...(node.value ? { content: [{ type: "text", text: node.value }] } : {}),
        },
      ];

    case "math":
      return [{ type: "mathBlock", attrs: { latex: node.value ?? "" } }];

    case "blockquote": {
      const callout = readCallout(node);

      if (callout) {
        const content = blocks(callout.body, reading);

        return [
          {
            type: "callout",
            attrs: { type: callout.type, name: callout.name, title: callout.title, fold: callout.fold, syntax: callout.syntax },
            content: content.length > 0 ? content : [paragraph([])],
          },
        ];
      }

      const content = inner();
      return [{ type: "blockquote", content: content.length > 0 ? content : [paragraph([])] }];
    }

    case "list": {
      const items = node.children ?? [];
      const task = items.some((item) => typeof item.checked === "boolean");
      const listed = items.map((item) => ({
        type: task ? "taskItem" : "listItem",
        attrs: task ? { checked: Boolean(item.checked), spread: Boolean(item.spread) } : { spread: Boolean(item.spread) },
        content: opening(blocks(item.children ?? [], reading)),
      }));

      if (task) return [{ type: "taskList", attrs: { spread: Boolean(node.spread) }, content: listed }];

      return [
        node.ordered
          ? { type: "orderedList", attrs: { start: (node.start as number | null) ?? 1, spread: Boolean(node.spread) }, content: listed }
          : { type: "bulletList", attrs: { spread: Boolean(node.spread) }, content: listed },
      ];
    }

    case "table": {
      const rows = node.children ?? [];
      const columns = rows[0]?.children?.length ?? 0;
      const align = (node.align as (string | null)[] | undefined) ?? [];

      return [
        {
          type: "table",
          content: rows.map((row, at) => ({
            type: "tableRow",
            // GitHub draws as many cells as the heading row has: no more, no fewer.
            content: Array.from({ length: columns }, (_, column) => ({
              type: at === 0 ? "tableHeader" : "tableCell",
              // Every cell knows its column's alignment, so columns can be added, moved and removed freely.
              attrs: { align: align[column] ?? null },
              content: [paragraph(inlines(row.children?.[column]?.children, reading))],
            })),
          })),
        },
      ];
    }
  }

  return [{ type: "rawBlock", attrs: { markdown: sourceOf(node, reading) } }];
}

const blocks = (nodes: MdNode[], reading: Reading) => nodes.flatMap((node) => block(node, reading));

/** A note's Markdown as the editor's document. */
export function markdownToDoc(markdown: string): DocNode {
  const source = markdown.replace(/\r\n?/g, "\n");
  const content = blocks(parseMarkdown(source).children ?? [], { source });

  return { type: "doc", content: content.length > 0 ? content : [paragraph([])] };
}

/* =========================================================
   Document → Markdown
   ========================================================= */

/** The order marks nest in, outermost first. Code is always innermost (it holds no other mark). */
const MARK_ORDER = ["link", "bold", "italic", "strike"];

const markKey = (mark: DocMark) => (mark.type === "link" ? `link|${mark.attrs?.href}|${mark.attrs?.title ?? ""}` : mark.type);

const markNode = (mark: DocMark): MdNode => {
  switch (mark.type) {
    case "bold":
      return { type: "strong", children: [] };
    case "italic":
      return { type: "emphasis", children: [] };
    case "strike":
      return { type: "delete", children: [] };
    default:
      return { type: "link", url: String(mark.attrs?.href ?? ""), title: (mark.attrs?.title as string | null) ?? null, children: [] };
  }
};

function leaf(node: DocNode): MdNode {
  switch (node.type) {
    case "text":
      return node.marks?.some((mark) => mark.type === "code")
        ? { type: "inlineCode", value: node.text ?? "" }
        : { type: "text", value: node.text ?? "" };
    case "hardBreak":
      return { type: "break" };
    case "inlineMath":
      return { type: "inlineMath", value: String(node.attrs?.latex ?? "") };
    case "image":
      return {
        type: "image",
        url: String(node.attrs?.src ?? ""),
        alt: (node.attrs?.alt as string | null) ?? null,
        title: (node.attrs?.title as string | null) ?? null,
      };
    default:
      return { type: "raw", value: String(node.attrs?.markdown ?? "") };
  }
}

/**
 * Bold, italic and struck text may not begin or end with a space in
 * Markdown ("**word **" isn't bold): such spaces are moved just outside.
 */
function hoistSpaces(children: MdNode[]): MdNode[] {
  return children.flatMap((child) => {
    if (!child.children) return [child];

    child.children = hoistSpaces(child.children);
    if (!["strong", "emphasis", "delete"].includes(child.type)) return [child];

    const before: MdNode[] = [];
    const after: MdNode[] = [];
    const first = child.children[0];
    const last = child.children.at(-1);

    if (first?.type === "text") {
      const lead = /^\s+/.exec(first.value ?? "")?.[0];
      if (lead) {
        first.value = first.value!.slice(lead.length);
        before.push({ type: "text", value: lead });
      }
    }

    if (last?.type === "text") {
      const tail = /\s+$/.exec(last.value ?? "")?.[0];
      if (tail) {
        last.value = last.value!.slice(0, -tail.length);
        after.push({ type: "text", value: tail });
      }
    }

    child.children = child.children.filter((node) => node.type !== "text" || node.value);

    return child.children.length > 0 ? [...before, child, ...after] : [...before, ...after];
  });
}

/** A line's content: runs of marked text nested back into Markdown's shape. */
function toInlines(nodes: DocNode[] = []): MdNode[] {
  const root: MdNode = { type: "root", children: [] };
  const open: { key: string; node: MdNode }[] = [];

  for (const node of nodes) {
    const marks = (node.marks ?? [])
      .filter((mark) => mark.type !== "code")
      .sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type));

    // Keep the marks this run shares with the last one open; close the rest.
    let shared = 0;
    while (shared < marks.length && shared < open.length && open[shared].key === markKey(marks[shared])) shared++;
    open.length = shared;

    for (const mark of marks.slice(shared)) {
      const parent = open.at(-1)?.node ?? root;
      const element = markNode(mark);

      parent.children!.push(element);
      open.push({ key: markKey(mark), node: element });
    }

    (open.at(-1)?.node ?? root).children!.push(leaf(node));
  }

  return hoistSpaces(root.children!);
}

const textOf = (node: DocNode): string => node.text ?? (node.content ?? []).map(textOf).join("");

const isEmptyParagraph = (node: DocNode) => node.type === "paragraph" && !node.content?.length;

function toBlock(node: DocNode): MdNode[] {
  const attrs = node.attrs ?? {};

  switch (node.type) {
    case "paragraph":
      return [{ type: "paragraph", children: toInlines(node.content) }];

    case "heading":
      return [{ type: "heading", depth: Number(attrs.level ?? 1), children: toInlines(node.content) }];

    case "blockquote":
      return [{ type: "blockquote", children: toBlocks(node.content) }];

    case "callout":
      return [
        writeCallout(
          {
            type: String(attrs.type ?? "note") as CalloutType,
            name: String(attrs.name ?? ""),
            title: String(attrs.title ?? ""),
            fold: (attrs.fold as "" | "+" | "-") ?? "",
            syntax: attrs.syntax === "label" ? "label" : "alert",
          },
          toBlocks(node.content),
        ),
      ];

    case "bulletList":
    case "orderedList":
    case "taskList":
      return [
        {
          type: "list",
          ordered: node.type === "orderedList",
          ...(node.type === "orderedList" ? { start: Number(attrs.start ?? 1) } : {}),
          spread: Boolean(attrs.spread),
          children: (node.content ?? []).map((item) => ({
            type: "listItem",
            spread: Boolean(item.attrs?.spread),
            checked: item.type === "taskItem" ? Boolean(item.attrs?.checked) : null,
            children: toBlocks(item.content, true),
          })),
        },
      ];

    case "codeBlock":
      return [{ type: "code", lang: (attrs.language as string | null) || null, meta: null, value: textOf(node) }];

    case "mathBlock":
      return [{ type: "math", value: String(attrs.latex ?? "") }];

    case "horizontalRule":
      return [{ type: "thematicBreak" }];

    case "table": {
      const rows = node.content ?? [];
      const columns = Math.max(0, ...rows.map((row) => row.content?.length ?? 0));
      // A column is aligned as a whole: as any of its cells says (the editor keeps them all the same).
      const align = Array.from({ length: columns }, (_, column) => rows.map((row) => row.content?.[column]?.attrs?.align).find(Boolean) ?? null);

      return [
        {
          type: "table",
          align: Array.from({ length: columns }, (_, column) => align[column] ?? null),
          children: rows.map((row) => ({
            type: "tableRow",
            children: (row.content ?? []).map((cell) => ({
              type: "tableCell",
              // A table cell holds one line: its paragraphs are joined.
              children: toInlines(
                (cell.content ?? []).flatMap((child, at) => [
                  ...(at > 0 ? [{ type: "text", text: " " }] : []),
                  ...(child.type === "paragraph" ? (child.content ?? []) : [{ type: "text", text: textOf(child) }]),
                ]),
              ),
            })),
          })),
        },
      ];
    }

    case "rawBlock":
      return [{ type: "raw", value: String(attrs.markdown ?? "") }];
  }

  // Anything else holding blocks: keep what is inside.
  return toBlocks(node.content);
}

/** Blocks back to Markdown. Empty lines are dropped: Markdown can't keep them (except in a list item, which needs one). */
function toBlocks(nodes: DocNode[] = [], keepEmpty = false): MdNode[] {
  const kept = keepEmpty ? nodes : nodes.filter((node) => !isEmptyParagraph(node));
  return kept.flatMap(toBlock);
}

/** The editor's document as Markdown, for the note's file. */
export function docToMarkdown(doc: DocNode): string {
  const tree = { type: "root", children: toBlocks(doc.content) };
  const markdown = String(writer.stringify(tree as never));

  return markdown.trim() ? `${markdown.trimEnd()}\n` : "";
}
