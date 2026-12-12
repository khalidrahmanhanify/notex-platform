/**
 * Callouts: a note's asides ("Note", "Exam point", "Correction", …), set
 * apart from the text around them.
 *
 * In a note's Markdown a callout is a quotation that says what it is, written
 * either of two ways:
 *
 *   > [!TIP] Remember this          the standard way (GitHub, Obsidian).
 *   > Text of the tip.              After the type, `-` makes it start folded
 *                                   ("> [!TIP]- …") and the title is optional.
 *
 *   > **Note:** Text of the note.   the way the notes were first written: a
 *                                   quotation that opens with a known label in
 *                                   bold, followed by a colon.
 *
 * Both stay in the file as written. This module is the one place that knows
 * them: the website renders callouts from it, and NoteX Studio's editor reads
 * and writes them with it, so the two always agree. It works on Markdown
 * syntax trees (mdast) as plain objects and needs nothing else.
 */

/** Every kind of callout, in the order the editor offers them. */
export const CALLOUT_TYPES = [
  { type: "note", label: "Note", hint: "Something worth knowing" },
  { type: "tip", label: "Tip", hint: "A shortcut or a way to remember" },
  { type: "important", label: "Important", hint: "Don't skip this" },
  { type: "exam", label: "Exam point", hint: "Likely to come up in the exam" },
  { type: "definition", label: "Definition", hint: "What a term means" },
  { type: "example", label: "Example", hint: "The idea, worked through" },
  { type: "warning", label: "Warning", hint: "A common mistake" },
  { type: "correction", label: "Correction", hint: "Fixes something said earlier" },
  { type: "caution", label: "Caution", hint: "Can go badly wrong" },
] as const;

export type CalloutType = (typeof CALLOUT_TYPES)[number]["type"];

/** Other names a callout may be written with ("> [!INFO]"), and what they mean. */
const ALIASES: Record<string, CalloutType> = {
  info: "note",
  abstract: "note",
  summary: "note",
  hint: "tip",
  success: "tip",
  check: "tip",
  question: "note",
  exam: "exam",
  "exam-point": "exam",
  danger: "caution",
  error: "caution",
  bug: "caution",
  failure: "caution",
  attention: "warning",
  quote: "note",
  todo: "note",
};

/** The labels the notes already use in bold at the start of a quotation. */
const LABELS: Record<string, CalloutType> = {
  note: "note",
  notes: "note",
  remember: "tip",
  tip: "tip",
  hint: "tip",
  important: "important",
  "important note": "important",
  "exam point": "exam",
  "exam tip": "exam",
  "exam note": "exam",
  definition: "definition",
  example: "example",
  warning: "warning",
  "common mistake": "warning",
  correction: "correction",
  "important correction": "correction",
  caution: "caution",
  // Dari
  "نکته": "note",
  "یادداشت": "note",
  "نکته مهم": "important",
  "مهم": "important",
  "توجه": "warning",
  "هشدار": "warning",
  "مثال": "example",
  "تعریف": "definition",
};

const KNOWN = new Set<string>(CALLOUT_TYPES.map((item) => item.type));

/** "TIP", "info", "Exam" → the kind of callout it means. */
export function calloutType(name: string): CalloutType {
  const key = name.trim().toLowerCase();
  return KNOWN.has(key) ? (key as CalloutType) : (ALIASES[key] ?? "note");
}

/** "Exam point": the title a callout of this kind has when none is written. */
export const calloutLabel = (type: CalloutType) =>
  CALLOUT_TYPES.find((item) => item.type === type)?.label ?? "Note";

/* =========================================================
   Reading and writing
   ========================================================= */

/** A Markdown syntax tree node, as plain data. */
export interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  [key: string]: unknown;
}

export interface Callout {
  type: CalloutType;
  /** The type as it was written ("TIP", "info"), so it is written back the same. */
  name: string;
  /** The title as written. Empty means "use the type's own label". */
  title: string;
  /** "-" starts folded, "+" starts open but can fold, "" is the default (open). */
  fold: "" | "+" | "-";
  /** How it is written: "[!TYPE]" or a bold label. */
  syntax: "alert" | "label";
  /** What is inside. */
  body: MdNode[];
}

const textOf = (node: MdNode): string =>
  node.type === "text" || node.type === "inlineCode" ? (node.value ?? "") : (node.children ?? []).map(textOf).join("");

/** Splits a paragraph's content at its first line break: the line, and the rest. */
function splitFirstLine(children: MdNode[]) {
  const line: MdNode[] = [];
  const rest: MdNode[] = [];
  let broken = false;

  for (const child of children) {
    if (broken) {
      rest.push(child);
    } else if (child.type === "break") {
      broken = true;
    } else if (child.type === "text" && child.value?.includes("\n")) {
      const at = child.value.indexOf("\n");
      const before = child.value.slice(0, at);
      const after = child.value.slice(at + 1);

      if (before) line.push({ ...child, value: before });
      if (after) rest.push({ ...child, value: after });
      broken = true;
    } else {
      line.push(child);
    }
  }

  return { line, rest };
}

/** The body: what was left of the first paragraph, then the other blocks. */
const bodyOf = (firstParagraph: MdNode, inline: MdNode[], blocks: MdNode[]) =>
  inline.length > 0 ? [{ ...firstParagraph, children: inline }, ...blocks] : blocks;

/** Whether a quotation is a callout, and if so what it says. */
export function readCallout(quote: MdNode): Callout | null {
  const [first, ...blocks] = quote.children ?? [];
  if (first?.type !== "paragraph" || !first.children?.length) return null;

  const [lead, ...after] = first.children;

  // > [!TYPE]± Title
  if (lead.type === "text") {
    const marker = /^\[!([A-Za-z][\w-]*)\]([+-]?)/.exec(lead.value ?? "");

    if (marker) {
      const remainder = { ...lead, value: (lead.value ?? "").slice(marker[0].length) };
      const { line, rest } = splitFirstLine([remainder, ...after]);

      return {
        type: calloutType(marker[1]),
        name: marker[1],
        title: line.map(textOf).join("").trim(),
        fold: marker[2] as Callout["fold"],
        syntax: "alert",
        body: bodyOf(first, rest, blocks),
      };
    }
  }

  // > **Note:** Text
  if (lead.type === "strong") {
    const label = textOf(lead).trim();
    const known = /^(.+?)\s*:$/.exec(label);
    const type = known ? LABELS[known[1].toLowerCase()] : undefined;

    if (known && type) {
      const rest = [...after];

      // The space after the label belongs to it.
      if (rest[0]?.type === "text") {
        const trimmed = (rest[0].value ?? "").replace(/^[ \t]+/, "");
        if (trimmed) rest[0] = { ...rest[0], value: trimmed };
        else rest.shift();
      }

      return {
        type,
        name: type,
        title: known[1],
        fold: "",
        syntax: "label",
        body: bodyOf(first, rest, blocks),
      };
    }
  }

  return null;
}

/**
 * A callout as a quotation again, for writing back to Markdown. The marker
 * `[!TYPE]` is returned as a `raw` node, which the Markdown writer must print
 * as it is (escaped, it would read `\[!TYPE]`).
 */
export function writeCallout(callout: Omit<Callout, "body">, body: MdNode[]): MdNode {
  const [first, ...blocks] = body;
  const flowsOn = first?.type === "paragraph";
  const inline = flowsOn ? (first.children ?? []) : [];
  const rest = flowsOn ? blocks : body;

  if (callout.syntax === "label" && callout.title.trim()) {
    const lead: MdNode[] = [{ type: "strong", children: [{ type: "text", value: `${callout.title.trim()}:` }] }];
    if (inline.length > 0) lead.push({ type: "text", value: " " });

    return { type: "blockquote", children: [{ type: "paragraph", children: [...lead, ...inline] }, ...rest] };
  }

  const name = callout.name || callout.type.toUpperCase();
  const header = `[!${name}]${callout.fold}${callout.title.trim() ? ` ${callout.title.trim()}` : ""}`;
  const children: MdNode[] = [{ type: "raw", value: header }];

  if (inline.length > 0) children.push({ type: "text", value: "\n" }, ...inline);

  return { type: "blockquote", children: [{ type: "paragraph", children }, ...rest] };
}

/* =========================================================
   Rendering, for the website (a remark plugin)
   ========================================================= */

/**
 * Turns every callout in a note into a box that can be folded:
 *
 *   <details class="callout" data-callout="exam" open>
 *     <summary class="callout-title"><span class="callout-icon"></span>Exam point</summary>
 *     <div class="callout-body">…</div>
 *   </details>
 *
 * The look is in prose.css, shared with Studio's editor.
 */
export function remarkCallouts() {
  const visit = (node: MdNode) => {
    // Leaves (text, maths, code) have no children and must not gain an empty slot for them.
    if (!node.children) return;

    node.children = node.children.map((child) => {
      visit(child);
      if (child.type !== "blockquote") return child;

      const callout = readCallout(child);
      if (!callout) return child;

      return {
        type: "callout",
        data: {
          hName: "details",
          hProperties: {
            className: ["callout"],
            dataCallout: callout.type,
            open: callout.fold !== "-",
          },
        },
        children: [
          {
            type: "calloutTitle",
            data: { hName: "summary", hProperties: { className: ["callout-title"] } },
            children: [
              // Empty, but it needs its (empty) list of children to become HTML.
              { type: "calloutIcon", children: [], data: { hName: "span", hProperties: { className: ["callout-icon"], ariaHidden: "true" } } },
              { type: "text", value: callout.title || calloutLabel(callout.type) },
            ],
          },
          {
            type: "calloutBody",
            data: { hName: "div", hProperties: { className: ["callout-body"] } },
            children: callout.body,
          },
        ],
      };
    });
  };

  return (tree: MdNode) => visit(tree);
}
