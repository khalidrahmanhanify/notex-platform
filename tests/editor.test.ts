/**
 * NoteX Studio's rich editor must never change what a note says.
 *
 * Every note in the library is read into the editor's document, written back
 * to Markdown, and read again. The two readings must say the same thing: the
 * same text with the same bold, italic, code and links, the same maths,
 * tables, lists (numbering and spacing included), code and callouts. Only the
 * style of the Markdown may differ (`*` or `-` for a bullet, padding in
 * tables). Writing a note that has already been written once changes nothing.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadLibrary } from "@notex/content-engine";
import { readCallout, type MdNode } from "@notex/content-schema/callouts";
import { docToMarkdown, markdownToDoc, parseMarkdown } from "../apps/studio/src/editor/markdown.ts";
import { checkDoc } from "../apps/studio/src/editor/schema.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/* ---------- What a note says, apart from how its Markdown is styled ---------- */

type Run = { text?: string; marks?: string; math?: string; break?: true; image?: [string, string | null, string | null]; raw?: string };

/** A line's content as runs of text, each with the set of marks it carries. */
function runs(children: MdNode[] = []): Run[] {
  const out: Run[] = [];

  const push = (run: Run) => {
    const last = out.at(-1);
    if (run.text != null && last?.text != null && last.marks === run.marks) last.text += run.text;
    else out.push(run);
  };

  const text = (value: string, marks: string[]) => {
    if (!value) return;
    // Spaces at the edges of bold or italic text are the same as spaces just outside it.
    const [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(value)!;
    const kept = marks.filter((mark) => mark === "code" || mark.startsWith("link"));
    if (lead) push({ text: lead, marks: (marks.includes("code") ? marks : kept).sort().join(" ") });
    if (core) push({ text: core, marks: [...marks].sort().join(" ") });
    if (tail) push({ text: tail, marks: (marks.includes("code") ? marks : kept).sort().join(" ") });
  };

  const walk = (node: MdNode, marks: string[]) => {
    switch (node.type) {
      case "text":
        return text(node.value ?? "", marks);
      case "inlineCode":
        return text(node.value ?? "", [...marks, "code"]);
      case "strong":
      case "emphasis":
      case "delete":
        return node.children?.forEach((child) => walk(child, [...marks, node.type]));
      case "link":
        return node.children?.forEach((child) => walk(child, [...marks, `link:${node.url}|${node.title ?? ""}`]));
      case "inlineMath":
        return out.push({ math: node.value });
      case "break":
        return out.push({ break: true });
      case "image":
        return out.push({ image: [String(node.url), (node.alt as string) ?? null, (node.title as string) ?? null] });
      default:
        return out.push({ raw: node.type });
    }
  };

  children.forEach((child) => walk(child, []));
  return out;
}

function blocks(children: MdNode[] = []): unknown[] {
  return children.filter((node) => !(node.type === "paragraph" && !node.children?.length)).map(say);
}

/** What a block says. */
function say(node: MdNode): unknown {
  switch (node.type) {
    case "paragraph":
      return { p: runs(node.children) };
    case "heading":
      return { h: node.depth, text: runs(node.children) };
    case "blockquote": {
      const callout = readCallout(node);
      if (!callout) return { quote: blocks(node.children) };
      const { body, ...rest } = callout;
      return { callout: rest, body: blocks(body) };
    }
    case "list":
      return {
        list: node.ordered ? `ordered from ${node.start ?? 1}` : "bullets",
        spread: Boolean(node.spread),
        items: (node.children ?? []).map((item) => ({
          spread: Boolean(item.spread),
          checked: item.checked ?? null,
          content: blocks(item.children),
        })),
      };
    case "code":
      return { code: node.value, lang: node.lang ?? null };
    case "math":
      return { math: node.value };
    case "thematicBreak":
      return { rule: true };
    case "table": {
      const rows = node.children ?? [];
      const columns = rows[0]?.children?.length ?? 0;
      return {
        align: Array.from({ length: columns }, (_, at) => (node.align as unknown[])?.[at] ?? null),
        rows: rows.map((row) => Array.from({ length: columns }, (_, at) => runs(row.children?.[at]?.children))),
      };
    }
    default:
      return { other: node.type, value: node.value ?? null };
  }
}

const meaning = (markdown: string) => blocks(parseMarkdown(markdown).children);

/** Where two readings first differ, for a message a person can act on. */
function firstDifference(a: unknown, b: unknown, at = ""): string | null {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return `${at}: ${JSON.stringify(a)?.slice(0, 160)} ≠ ${JSON.stringify(b)?.slice(0, 160)}`;

  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const found = firstDifference((a as never)[key], (b as never)[key], `${at}/${key}`);
    if (found) return found;
  }

  return at;
}

/* ---------- The tests ---------- */

test("every note survives the rich editor unchanged", () => {
  const notes = loadLibrary(ROOT).resources;
  const problems: string[] = [];

  assert.ok(notes.length > 100, "the library's notes were found");

  for (const note of notes) {
    try {
      const doc = markdownToDoc(note.body);
      checkDoc(doc as never);

      const written = docToMarkdown(doc);
      const difference = firstDifference(meaning(note.body), meaning(written));
      if (difference) problems.push(`${note.file}\n    changed at ${difference}`);

      const again = docToMarkdown(markdownToDoc(written));
      if (again !== written) problems.push(`${note.file}\n    writing it a second time changed it again`);
    } catch (error) {
      problems.push(`${note.file}\n    ${(error as Error).message}`);
    }
  }

  assert.deepEqual(problems, [], `${problems.length} of ${notes.length} notes:\n  ${problems.join("\n  ")}`);
});

test("callouts are read both ways they are written, and written back the same way", () => {
  const label = "> **Exam point:** Learn this.\n";
  const alert = "> [!TIP]- Remember\n> Folded tip.\n";
  const dari = "> **نکته مهم:** متن\n";

  const read = (markdown: string) => readCallout(parseMarkdown(markdown).children![0])!;

  assert.deepEqual({ ...read(label), body: undefined }, { type: "exam", name: "exam", title: "Exam point", fold: "", syntax: "label", body: undefined });
  assert.deepEqual({ ...read(alert), body: undefined }, { type: "tip", name: "TIP", title: "Remember", fold: "-", syntax: "alert", body: undefined });
  assert.equal(read(dari).type, "important");

  assert.equal(docToMarkdown(markdownToDoc(label)), label);
  assert.equal(docToMarkdown(markdownToDoc(alert)), alert);

  // A bold label that isn't a known one stays an ordinary quotation.
  assert.equal(readCallout(parseMarkdown("> **Socrates:** Know yourself.\n").children![0]), null);
});

test("a callout made in the editor is written in the standard form", () => {
  const doc = {
    type: "doc",
    content: [
      {
        type: "callout",
        attrs: { type: "warning", name: "", title: "", fold: "", syntax: "alert" },
        content: [{ type: "paragraph", content: [{ type: "text", text: "Mind the gap." }] }],
      },
    ],
  };

  assert.equal(docToMarkdown(doc), "> [!WARNING]\n> Mind the gap.\n");
});
