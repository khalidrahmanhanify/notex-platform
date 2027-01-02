/**
 * The rich editor: a note edited as it will look on the site, so it needs no
 * preview beside it.
 *
 * - Type "/" anywhere for a menu of everything a note can hold: headings,
 *   lists, tables, code, formulas, pictures, dividers and every kind of callout.
 * - Select text for bold, italic, code, links and formulas.
 * - Point at a table for its row and column handles and "+" strips (tables.tsx).
 * - Markdown typed as you go still works ("## ", "- ", "> ", "```", "$x$").
 * - Pasted Markdown arrives formatted; pasted or dropped pictures are imported.
 * - A Dari or Pashto note reads right to left, and a line written in the other
 *   script turns round by itself (direction.ts).
 *
 * What it edits is still the note's Markdown: markdown.ts turns the one into
 * the other, and tests/editor.test.ts holds every note in the library to it.
 */

import { modifier } from "../shortcuts.ts";
import "katex/dist/katex.min.css";
import "./editor.css";
import { shift, type Middleware } from "@floating-ui/dom";
import { CALLOUT_TYPES, calloutLabel, type CalloutType } from "@notex/content-schema/callouts";
import { Extension, InputRule, mergeAttributes, nodeInputRule, type Editor, type JSONContent, type Range } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extensions";
import { NodeSelection, Selection, TextSelection, type Transaction } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";
import {
  EditorContent,
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  ReactRenderer,
  useEditor,
  useEditorState,
  type NodeViewProps,
} from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import Suggestion, { exitSuggestion, type SuggestionProps } from "@tiptap/suggestion";
import katex from "katex";
import {
  forwardRef,
  Fragment,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { api, toBase64 } from "../api.ts";
import { useIconLibrary } from "../icons.tsx";
import { Hint } from "../ui.tsx";
import { BlockDirection, redirect } from "./direction.ts";
import { docToMarkdown, markdownToDoc, type DocNode } from "./markdown.ts";
import { Callout, InlineMath, MathBlock, noteExtensions } from "./schema.ts";
import { inTableCell, NoteTables, TableControls } from "./tables.tsx";

/* =========================================================
   Small pieces
   ========================================================= */

/** One of the Lucide icons the app bundles. */
function Glyph({ name }: { name: string }) {
  const icons = useIconLibrary();
  return <svg className="glyph" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icons?.[name] ?? "" }} />;
}

/** A callout's icon, in its own colour. */
const CalloutGlyph = ({ type }: { type: CalloutType }) => (
  <span className="callout-glyph" data-callout={type}>
    <span className="callout-icon" aria-hidden="true" />
  </span>
);

const calloutAttrs = (type: CalloutType) => ({ type, name: type.toUpperCase(), title: "", fold: "", syntax: "alert" });

const inCode = (view: EditorView) => Boolean(view.state.selection.$from.parent.type.spec.code);

/** Which way the line with the caret reads. */
function lineDirection(editor: Editor) {
  const { node } = editor.view.domAtPos(editor.state.selection.from);
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  return element ? getComputedStyle(element).direction : "ltr";
}

/* =========================================================
   The "/" menu
   ========================================================= */

interface SlashItem {
  group: string;
  title: string;
  hint: string;
  keywords: string;
  icon?: string;
  callout?: CalloutType;
  /** Fits inside a line, so it is offered in a table cell too. */
  inline?: true;
  run(editor: Editor, range: Range): void;
}

function slashItems(choosePicture: () => void): SlashItem[] {
  const go = (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range);

  return [
    { group: "Blocks", title: "Text", hint: "A plain paragraph", icon: "pilcrow", keywords: "paragraph plain normal", run: (e, r) => go(e, r).setParagraph().run() },
    ...([1, 2, 3] as const).map((level) => ({
      group: "Blocks",
      title: `Heading ${level}`,
      hint: ["A section", "A part of a section", "A smaller part"][level - 1],
      icon: `heading-${level}`,
      keywords: `h${level} heading title`,
      run: (e: Editor, r: Range) => go(e, r).setHeading({ level }).run(),
    })),
    { group: "Blocks", title: "Bulleted list", hint: "Points, in no order", icon: "list", keywords: "ul bullets unordered points", run: (e, r) => go(e, r).toggleBulletList().run() },
    { group: "Blocks", title: "Numbered list", hint: "Steps, in order", icon: "list-ordered", keywords: "ol numbers ordered steps", run: (e, r) => go(e, r).toggleOrderedList().run() },
    { group: "Blocks", title: "To-do list", hint: "Things to tick off", icon: "list-checks", keywords: "task todo checkbox check", run: (e, r) => go(e, r).toggleTaskList().run() },
    { group: "Blocks", title: "Quote", hint: "Words from someone else", icon: "quote", keywords: "blockquote citation", run: (e, r) => go(e, r).toggleBlockquote().run() },
    { group: "Blocks", title: "Code", hint: "A block of code", icon: "code-xml", keywords: "codeblock snippet program", run: (e, r) => go(e, r).toggleCodeBlock().run() },
    { group: "Blocks", title: "Table", hint: "3 × 3, with a heading row", icon: "table", keywords: "grid rows columns", run: (e, r) => go(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { group: "Blocks", title: "Divider", hint: "A line across the page", icon: "minus", keywords: "hr rule separator line", run: (e, r) => go(e, r).setHorizontalRule().run() },

    ...CALLOUT_TYPES.map((item) => ({
      group: "Callouts",
      title: item.label,
      hint: item.hint,
      callout: item.type,
      keywords: `callout box aside ${item.type}`,
      run: (e: Editor, r: Range) => go(e, r).wrapIn("callout", calloutAttrs(item.type)).run(),
    })),

    {
      group: "Maths and pictures",
      title: "Formula",
      hint: "Maths on its own line",
      icon: "sigma",
      keywords: "math maths latex equation katex block",
      run: (e, r) => {
        openWhenDrawn(e);
        go(e, r).insertContent({ type: "mathBlock", attrs: { latex: "" } }).run();
      },
    },
    {
      group: "Maths and pictures",
      title: "Formula in the line",
      hint: "Maths inside a sentence",
      icon: "radical",
      keywords: "inline math maths latex equation",
      inline: true,
      run: (e, r) => {
        openWhenDrawn(e);
        go(e, r).insertContent({ type: "inlineMath", attrs: { latex: "" } }).run();
      },
    },
    {
      group: "Maths and pictures",
      title: "Picture",
      hint: "From this computer",
      icon: "image",
      keywords: "image photo screenshot diagram figure",
      inline: true,
      run: (e, r) => {
        go(e, r).run();
        choosePicture();
      },
    },
  ];
}

/** The items whose name or keywords start with what was typed after "/". */
function matching(items: SlashItem[], query: string) {
  const typed = query.trim().toLowerCase();
  if (!typed) return items;

  const words = (item: SlashItem) => `${item.title} ${item.keywords}`.toLowerCase().split(/[\s-]+/);

  return items
    .filter((item) => item.title.toLowerCase().includes(typed) || words(item).some((word) => word.startsWith(typed)))
    .sort((a, b) => Number(b.title.toLowerCase().startsWith(typed)) - Number(a.title.toLowerCase().startsWith(typed)));
}

interface MenuHandle {
  onKeyDown(event: KeyboardEvent): boolean;
}

const SlashMenu = forwardRef<MenuHandle, SuggestionProps<SlashItem, SlashItem>>(function SlashMenu({ items, command }, ref) {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => setActive(0), [items]);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  useImperativeHandle(
    ref,
    () => ({
      onKeyDown(event) {
        if (items.length === 0) return false;

        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          const step = event.key === "ArrowDown" ? 1 : -1;
          setActive((at) => (at + step + items.length) % items.length);
          return true;
        }

        if (event.key === "Enter" || event.key === "Tab") {
          command(items[active]);
          return true;
        }

        return false;
      },
    }),
    [items, active, command],
  );

  if (items.length === 0) {
    return (
      <div className="slash-menu">
        <p className="slash-empty">Nothing is called that</p>
      </div>
    );
  }

  return (
    <div className="slash-menu" role="listbox" aria-label="Add a block" ref={list}>
      {items.map((item, at) => (
        <Fragment key={item.title}>
          {item.group !== items[at - 1]?.group && <p className="slash-group">{item.group}</p>}
          <button
            type="button"
            role="option"
            aria-selected={at === active}
            className="slash-item"
            onMouseEnter={() => setActive(at)}
            // Keeps the cursor in the note.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => command(item)}
          >
            <span className="slash-icon">{item.callout ? <CalloutGlyph type={item.callout} /> : <Glyph name={item.icon!} />}</span>
            <span className="slash-text">
              <b>{item.title}</b>
              <small>{item.hint}</small>
            </span>
          </button>
        </Fragment>
      ))}
    </div>
  );
});

function slashCommand(items: () => SlashItem[]) {
  return Extension.create({
    name: "slashCommand",
    // While the menu is open, its keys (Enter, Tab, arrows) come first, in tables too.
    priority: 1000,

    addProseMirrorPlugins() {
      const editor = this.editor;

      /** In a line that reads right to left, the menu opens leftwards from the caret. */
      const followLine: Middleware = {
        name: "followLine",
        fn: ({ rects }) => (lineDirection(editor) === "rtl" ? { x: rects.reference.x + rects.reference.width - rects.floating.width } : {}),
      };

      return [
        Suggestion<SlashItem, SlashItem>({
          editor,
          char: "/",
          allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
          // A table cell holds one line (Markdown's rule): only what fits in a line is offered there.
          items: ({ query, editor: current }) => matching(inTableCell(current.state) ? items().filter((item) => item.inline) : items(), query),
          floatingUi: { middleware: [followLine, shift({ padding: 8 })] },
          command: ({ editor: current, range, props }) => props.run(current, range),
          render: () => {
            let menu: ReactRenderer<MenuHandle, SuggestionProps<SlashItem, SlashItem>> | null = null;
            let unmount: (() => void) | undefined;

            return {
              onStart: (props) => {
                menu = new ReactRenderer(SlashMenu as unknown as ComponentType<SuggestionProps<SlashItem, SlashItem>>, {
                  props,
                  editor: props.editor,
                  className: "slash-host",
                }) as typeof menu;
                unmount = props.mount(menu!.element as HTMLElement);
              },
              onUpdate: (props) => menu?.updateProps(props),
              onKeyDown: ({ event, view }) => {
                if (event.key === "Escape") {
                  exitSuggestion(view);
                  return true;
                }

                return menu?.ref?.onKeyDown(event) ?? false;
              },
              onExit: () => {
                unmount?.();
                menu?.destroy();
                menu = null;
              },
            };
          },
        }),
      ];
    },
  });
}

/* =========================================================
   Callouts, edited in place
   ========================================================= */

function CalloutView({ node, updateAttributes, editor, getPos }: NodeViewProps) {
  const type = node.attrs.type as CalloutType;
  const { title, fold, syntax } = node.attrs as { title: string; fold: string; syntax: string };
  const label = calloutLabel(type);
  const [choosing, setChoosing] = useState(false);
  const header = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!choosing) return;

    const close = (event: MouseEvent) => {
      if (!header.current?.contains(event.target as Node)) setChoosing(false);
    };

    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [choosing]);

  const choose = (next: CalloutType) => {
    // A bold "Note:" label says what it is: another kind is written the standard way.
    const changes: Record<string, string> = { type: next, name: next.toUpperCase() };

    if (syntax === "label") {
      changes.syntax = "alert";
      if (title === label) changes.title = "";
    }

    updateAttributes(changes);
    setChoosing(false);
  };

  /** From the title, Enter goes on to the callout's text. */
  const intoBody = () => {
    const at = getPos();
    if (typeof at === "number") editor.chain().focus().setTextSelection(at + 2).run();
  };

  return (
    <NodeViewWrapper className="callout" data-callout={type}>
      <div className="callout-title" contentEditable={false} ref={header}>
        <button
          type="button"
          className="callout-kind"
          title="Change what kind of callout this is"
          aria-haspopup="menu"
          aria-expanded={choosing}
          onClick={() => setChoosing(!choosing)}
        >
          <span className="callout-icon" aria-hidden="true" />
        </button>

        <input
          className="callout-title-input"
          value={title}
          placeholder={label}
          dir="auto"
          aria-label="Callout title"
          onChange={(event) => updateAttributes({ title: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              intoBody();
            }
          }}
        />

        <button
          type="button"
          className="callout-fold"
          aria-pressed={fold === "-"}
          title={fold === "-" ? "Starts folded on the site. Press to start open." : "Starts open on the site. Press to start folded."}
          onClick={() => updateAttributes({ fold: fold === "-" ? "" : "-" })}
        >
          <Glyph name="chevron-down" />
          <span>{fold === "-" ? "Folded" : "Open"}</span>
        </button>

        {choosing && (
          <div className="callout-menu" role="menu">
            {CALLOUT_TYPES.map((item) => (
              <button key={item.type} type="button" role="menuitemradio" aria-checked={item.type === type} onClick={() => choose(item.type)}>
                <CalloutGlyph type={item.type} />
                <span>
                  <b>{item.label}</b>
                  <small>{item.hint}</small>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <NodeViewContent className="callout-body" />
    </NodeViewWrapper>
  );
}

/* =========================================================
   Formulas, typed and shown in place
   ========================================================= */

const renderMath = (latex: string, display: boolean) => {
  try {
    return katex.renderToString(latex, { displayMode: display, throwOnError: false, strict: "ignore" });
  } catch {
    return "";
  }
};

/*
 * A formula that is being added (from the "/" menu, "$$ ", or the Formula
 * button on selected text) opens for typing as soon as it is drawn. Its view
 * is drawn a moment after the formula is put in the note, so the request
 * waits here for it, briefly.
 */
let formulaToOpen: { editor: Editor; latex: string; until: number } | null = null;

function openWhenDrawn(editor: Editor, latex = "") {
  formulaToOpen = { editor, latex, until: Date.now() + 1500 };
}

const isWanted = (editor: Editor, latex: string) =>
  formulaToOpen !== null && formulaToOpen.editor === editor && formulaToOpen.latex === latex && Date.now() < formulaToOpen.until;

/** Enter on a selected formula opens it: the event its view listens for. */
const OPEN_FORMULA = "notex-open-formula";

function openSelectedFormula(editor: Editor, type: string) {
  const { selection } = editor.state;
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== type) return false;

  editor.view.dom.dispatchEvent(new CustomEvent(OPEN_FORMULA, { detail: selection.from }));
  return true;
}

/** Where the caret goes when a formula is left: just before it or just after it. */
function beside(tr: Transaction, pos: number, size: number, side: "before" | "after", display: boolean) {
  if (!display) return TextSelection.create(tr.doc, side === "after" ? pos + size : pos);

  // A formula on its own line: the nearest line to type on, or a new one.
  const edge = side === "after" ? pos + size : pos;
  const found = Selection.findFrom(tr.doc.resolve(edge), side === "after" ? 1 : -1, true);
  if (found) return found;

  tr.insert(edge, tr.doc.type.schema.nodes.paragraph.create());
  return TextSelection.create(tr.doc, edge + 1);
}

function MathView({ node, getPos, editor, selected, display }: NodeViewProps & { display: boolean }) {
  const latex = String(node.attrs.latex ?? "");
  const [editing, setEditing] = useState(() => editor.isEditable && isWanted(editor, latex));
  const [draft, setDraft] = useState(latex);
  const [offset, setOffset] = useState(0);
  const wrapper = useRef<HTMLElement>(null);
  const popup = useRef<HTMLSpanElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  /** Set once the formula has been left, so it is only left once. */
  const done = useRef(false);
  const openedAt = useRef(0);

  const value = editing ? draft : latex;
  const shown = useMemo(() => (value.trim() ? renderMath(value, display) : ""), [value, display]);

  // A formula that opened by itself has taken the request.
  useEffect(() => {
    if (editing && formulaToOpen?.editor === editor) formulaToOpen = null;
    // Once, when it is first drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const open = () => {
    if (!editor.isEditable) return;

    if (editing) {
      field.current?.focus();
      return;
    }

    setDraft(latex);
    setEditing(true);
  };

  // Enter on the selected formula opens it.
  useEffect(() => {
    const dom = editor.view.dom;
    const listen = (event: Event) => {
      if ((event as CustomEvent<number>).detail === getPos()) open();
    };

    dom.addEventListener(OPEN_FORMULA, listen);
    return () => dom.removeEventListener(OPEN_FORMULA, listen);
  });

  // Opened: the box has the focus and the caret, at the end of what is there.
  useEffect(() => {
    if (!editing) return;

    done.current = false;
    openedAt.current = Date.now();

    let frame = 0;
    let tries = 0;

    const focus = () => {
      const area = field.current;
      if (!area) return;

      if (document.activeElement !== area) {
        area.focus();
        area.setSelectionRange(area.value.length, area.value.length);
      }

      // The editor may take the focus back as the formula is drawn: a few frames more.
      if (tries++ < 3) frame = requestAnimationFrame(focus);
    };

    focus();
    return () => cancelAnimationFrame(frame);
  }, [editing]);

  // The box grows with what is typed, and stays within the page.
  useLayoutEffect(() => {
    const area = field.current;
    if (!editing || !area) return;

    area.style.height = "auto";
    area.style.height = `${area.scrollHeight + 2}px`;

    if (display || !popup.current || !wrapper.current) return;

    const page = editor.view.dom.getBoundingClientRect();
    const anchor = wrapper.current.getBoundingClientRect();
    const width = popup.current.offsetWidth;
    // Under the formula, from its start: its left edge, or its right one in a line read right to left.
    let left = getComputedStyle(wrapper.current).direction === "rtl" ? anchor.width - width : 0;

    left = Math.min(left, page.right - anchor.left - width);
    left = Math.max(left, page.left - anchor.left);
    setOffset(left);
  }, [editing, draft, display, editor]);

  /**
   * Done: the formula keeps what was typed (an empty one is removed), and,
   * when left with the keyboard, the caret goes just before or after it.
   */
  const finish = (side: "before" | "after" | null) => {
    if (done.current) return;
    done.current = true;
    setEditing(false);

    const pos = getPos();
    const { view } = editor;
    const current = typeof pos === "number" ? view.state.doc.nodeAt(pos) : null;
    if (typeof pos !== "number" || !current || current.type !== node.type) return;

    const typed = draft.trim();
    const tr = view.state.tr;

    if (!typed) {
      tr.delete(pos, pos + current.nodeSize);
      if (side) tr.setSelection(Selection.near(tr.doc.resolve(pos), side === "after" ? 1 : -1));
    } else {
      if (typed !== latex) tr.setNodeMarkup(pos, undefined, { ...current.attrs, latex: typed });
      if (side) tr.setSelection(beside(tr, pos, current.nodeSize, side, display));
    }

    if (side) view.focus();
    if (side || tr.docChanged) view.dispatch(side ? tr.scrollIntoView() : tr);
  };

  const Tag = display ? "div" : "span";

  return (
    <NodeViewWrapper
      as={Tag}
      ref={wrapper}
      className={`math-node ${display ? "is-block" : "is-inline"}${selected ? " is-selected" : ""}${editing ? " is-editing" : ""}`}
    >
      <Tag
        className="math-shown"
        title={editing ? undefined : "Press to edit the formula"}
        onClick={open}
        dangerouslySetInnerHTML={{ __html: shown || `<span class="math-empty">${display ? "Formula" : "x"}</span>` }}
      />

      {editing && (
        <span
          className="math-editor"
          contentEditable={false}
          ref={popup}
          style={display ? undefined : { left: offset }}
          // Pressing the box around the field keeps the field focused.
          onMouseDown={(event) => {
            if (event.target !== field.current) event.preventDefault();
          }}
        >
          <textarea
            ref={field}
            rows={display ? 3 : 1}
            value={draft}
            dir="ltr"
            spellCheck={false}
            placeholder={display ? "\\frac{a}{b} = c" : "x^2"}
            aria-label="Formula, in LaTeX"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={(event) => {
              if (done.current) return;
              // Another window was chosen: the box stays open, and has the focus again on return.
              if (!document.hasFocus()) return;
              // The note took the focus back as the formula was drawn: it is given back (above).
              const to = event.relatedTarget as Node | null;
              if (Date.now() - openedAt.current < 250 && (to === null || to === editor.view.dom)) return;
              finish(null);
            }}
            onKeyDown={(event) => {
              const area = event.currentTarget;
              const { selectionStart: start, selectionEnd: end, value: text } = area;
              const collapsed = start === end;
              const backwards = !display && wrapper.current && getComputedStyle(wrapper.current).direction === "rtl";

              if (event.key === "Escape" || (event.key === "Enter" && (!display || event.ctrlKey || event.metaKey))) {
                event.preventDefault();
                finish("after");
              } else if (event.key === "Backspace" && text === "") {
                event.preventDefault();
                finish("before");
              } else if (event.key === "ArrowUp" && collapsed && !text.slice(0, start).includes("\n")) {
                event.preventDefault();
                finish("before");
              } else if (event.key === "ArrowDown" && collapsed && !text.slice(end).includes("\n")) {
                event.preventDefault();
                finish("after");
              } else if (event.key === "ArrowLeft" && !event.shiftKey && collapsed && start === 0) {
                event.preventDefault();
                // In a line read right to left, what is left of the formula comes after it.
                finish(backwards ? "after" : "before");
              } else if (event.key === "ArrowRight" && !event.shiftKey && collapsed && end === text.length) {
                event.preventDefault();
                finish(backwards ? "before" : "after");
              } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
                // Saving: the formula goes into the note first.
                finish(null);
              }
            }}
          />
          <small>{display ? `${modifier}+Enter or Esc to finish · Enter adds a line` : "Enter or Esc to finish"}</small>
        </span>
      )}
    </NodeViewWrapper>
  );
}

const InlineMathView = (props: NodeViewProps) => <MathView {...props} display={false} />;
const MathBlockView = (props: NodeViewProps) => <MathView {...props} display />;

/* =========================================================
   Pictures: stored as "images/…" in the note, shown from the library
   ========================================================= */

function notePicture(subjectId: string) {
  return Image.extend({
    addAttributes() {
      return {
        ...this.parent?.(),
        // A picture copied within the editor keeps its path in the note, not where it is shown from.
        src: { default: null, parseHTML: (element) => element.getAttribute("data-src") ?? element.getAttribute("src") },
      };
    },

    renderHTML({ HTMLAttributes }) {
      const src = String(HTMLAttributes.src ?? "");
      const local = /^(?:\.\/)?images\/(.+)$/.exec(src);

      return [
        "img",
        mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
          "data-src": src,
          src: local ? api.noteImageUrl(subjectId, local[1]) : src,
          loading: "lazy",
        }),
      ];
    },
  }).configure({ inline: true });
}

/* =========================================================
   The menu over selected text
   ========================================================= */

function FormatMenu({ editor }: { editor: Editor }) {
  const [linking, setLinking] = useState(false);
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      strike: current.isActive("strike"),
      code: current.isActive("code"),
      link: current.isActive("link"),
      href: String(current.getAttributes("link").href ?? ""),
    }),
  });

  const toFormula = () => {
    const { from, to } = editor.state.selection;
    const latex = editor.state.doc.textBetween(from, to, " ").trim();
    if (!latex) return;

    // It opens, so the text can be finished as a formula.
    openWhenDrawn(editor, latex);
    editor.chain().focus().insertContentAt({ from, to }, { type: "inlineMath", attrs: { latex } }).run();
  };

  const button = (label: string, title: string, active: boolean, run: () => void, content: React.ReactNode) => (
    <Hint text={title}>
      <button type="button" aria-label={label} aria-pressed={active} onMouseDown={(event) => event.preventDefault()} onClick={run}>
        {content}
      </button>
    </Hint>
  );

  return (
    <BubbleMenu
      editor={editor}
      className="bubble-menu"
      options={{ placement: "top", offset: 8 }}
      shouldShow={({ editor: current, state: now }) =>
        !now.selection.empty &&
        !(now.selection instanceof NodeSelection) &&
        // Chosen table cells have the table's own handles and menus.
        !(now.selection instanceof CellSelection) &&
        !current.isActive("codeBlock")
      }
    >
      {linking ? (
        <form
          className="bubble-link"
          onSubmit={(event) => {
            event.preventDefault();
            const href = String(new FormData(event.currentTarget).get("href") ?? "").trim();

            if (href) editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
            else editor.chain().focus().extendMarkRange("link").unsetLink().run();
            setLinking(false);
          }}
        >
          <input name="href" autoFocus defaultValue={state.href} placeholder="Paste a link" aria-label="Link" onKeyDown={(event) => event.key === "Escape" && setLinking(false)} />
          <button type="submit">{state.href ? "Save" : "Add"}</button>
        </form>
      ) : (
        <>
          {button("Bold", `Bold (${modifier}+B)`, state.bold, () => editor.chain().focus().toggleBold().run(), <b>B</b>)}
          {button("Italic", `Italic (${modifier}+I)`, state.italic, () => editor.chain().focus().toggleItalic().run(), <i>I</i>)}
          {button("Strikethrough", "Strikethrough", state.strike, () => editor.chain().focus().toggleStrike().run(), <s>S</s>)}
          {button("Code", `Code (${modifier}+E)`, state.code, () => editor.chain().focus().toggleCode().run(), <Glyph name="code" />)}
          <span className="bubble-gap" />
          {button("Link", state.link ? "Change the link" : "Add a link", state.link, () => setLinking(true), <Glyph name="link" />)}
          {state.link && button("Remove link", "Remove the link", false, () => editor.chain().focus().extendMarkRange("link").unsetLink().run(), <Glyph name="unlink" />)}
          {button("Formula", "Turn into a formula", false, toFormula, <Glyph name="radical" />)}
        </>
      )}
    </BubbleMenu>
  );
}

/* =========================================================
   The editor
   ========================================================= */

export interface RichEditorHandle {
  /** The note's Markdown as it stands this moment (for saving). */
  markdown(): string;
}

interface Props {
  /** The note's Markdown when the editor opens. Give the editor a new `key` to load other text. */
  initial: string;
  /** Whether the note reads right to left (Dari, Pashto). */
  rtl: boolean;
  /** The note's language ("en", "fa", "ps"), as the site marks it. */
  lang?: string;
  subjectId: string;
  /** The Markdown, a moment after each change. */
  onChange(markdown: string): void;
  onError(message: string): void;
}

/** Plain text that is evidently Markdown: headings, lists, quotes, code, tables, maths or bold. */
const MARKDOWN = /^(#{1,6} |[-*+] |\d+[.)] |> |```|\$\$|\|.+\|$)|\*\*[^*\n]+\*\*|`[^`\n]+`|\$[^$\n]+\$/m;

/** HTML that carries structure of its own (from a web page), rather than just colours (from a code editor). */
const STRUCTURED_HTML = /<(h[1-6]|ul|ol|li|table|strong|em|b|i|blockquote|pre|img|a)[\s>]/i;

/** The note's own attributes: how the site marks it (class, direction, language). */
const noteAttributes = (rtl: boolean, lang?: string) => ({
  class: "prose rich-editor",
  dir: rtl ? "rtl" : "ltr",
  lang: lang || (rtl ? "fa" : "en"),
  spellcheck: "true",
});

export const RichEditor = forwardRef<RichEditorHandle, Props>(function RichEditor({ initial, rtl, lang, subjectId, onChange, onError }, ref) {
  const picture = useRef<HTMLInputElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const pending = useRef(0);
  const callbacks = useRef({ onChange, onError });
  callbacks.current = { onChange, onError };
  const rtlNow = useRef(rtl);
  rtlNow.current = rtl;

  /*
   * The note as the editor would write it before anything is typed. The
   * editor tidies a document as it opens (a line to type on at the end, for
   * one), and Markdown is written in one style: none of that is a change.
   * Whenever the text comes back to this, the note's own words are given back
   * untouched, so opening and closing a note never alters its file.
   */
  const baseline = useMemo(() => docToMarkdown(markdownToDoc(initial)), [initial]);
  const current = (editor: Editor) => {
    const markdown = docToMarkdown(editor.getJSON() as DocNode);
    return markdown === baseline ? initial : markdown;
  };

  const importPictures = useCallback(
    async (files: File[]) => {
      for (const file of files) {
        try {
          const { markdownPath } = await api.importNoteImage(subjectId, file.name, await toBase64(file));
          const alt = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");

          editorRef.current?.chain().focus().insertContent({ type: "image", attrs: { src: markdownPath, alt } }).run();
        } catch (error) {
          callbacks.current.onError(`${file.name}: ${(error as Error).message}`);
        }
      }
    },
    [subjectId],
  );

  const extensions = useMemo(
    () => [
      ...noteExtensions({
        image: notePicture(subjectId),
        callout: Callout.extend({ addNodeView: () => ReactNodeViewRenderer(CalloutView) }),
        inlineMath: InlineMath.extend({
          addNodeView: () => ReactNodeViewRenderer(InlineMathView),
          // "$x^2$" typed in a line becomes a formula (and the caret carries on after it).
          addInputRules() {
            return [
              nodeInputRule({
                find: /(?:^|\s)(\$([^$\s](?:[^$]*[^$\s])?)\$)$/,
                type: this.type,
                getAttributes: (match) => ({ latex: match[2] }),
              }),
            ];
          },
          addKeyboardShortcuts() {
            return { Enter: () => openSelectedFormula(this.editor, this.name) };
          },
        }),
        mathBlock: MathBlock.extend({
          addNodeView: () => ReactNodeViewRenderer(MathBlockView),
          // "$$ " at the start of a line opens a formula of its own.
          addInputRules() {
            const editor = this.editor;

            return [
              new InputRule({
                find: /^\$\$\s$/,
                handler: ({ state, range, chain }) => {
                  // Not in a table cell: it holds one line.
                  if (inTableCell(state)) return null;

                  openWhenDrawn(editor);
                  chain().deleteRange(range).insertContent({ type: "mathBlock", attrs: { latex: "" } }).run();
                },
              }),
            ];
          },
          addKeyboardShortcuts() {
            return { Enter: () => openSelectedFormula(this.editor, this.name) };
          },
        }),
      }),
      NoteTables,
      BlockDirection.configure({ rtl: () => rtlNow.current }),
      Placeholder.configure({
        includeChildren: true,
        placeholder: ({ editor, node }) =>
          editor.isEmpty
            ? "Start writing, or type / to add a heading, a list, a callout, a formula…"
            : node.type.name === "heading"
              ? `Heading ${node.attrs.level}`
              : "Type / for blocks",
      }),
      slashCommand(() => slashItems(() => picture.current?.click())),
    ],
    [subjectId],
  );

  const editor = useEditor(
    {
      extensions,
      content: markdownToDoc(initial) as JSONContent,
      editorProps: {
        attributes: noteAttributes(rtl, lang),

        handlePaste: (view, event) => {
          const pictures = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith("image/"));

          if (pictures.length > 0) {
            importPictures(pictures);
            return true;
          }

          const text = event.clipboardData?.getData("text/plain") ?? "";
          const html = event.clipboardData?.getData("text/html") ?? "";

          if (!text || inCode(view) || STRUCTURED_HTML.test(html) || !MARKDOWN.test(text)) return false;

          editorRef.current?.commands.insertContent((markdownToDoc(text).content ?? []) as JSONContent[]);
          return true;
        },

        handleDrop: (view, event, _slice, moved) => {
          if (moved) return false;

          const pictures = [...(event.dataTransfer?.files ?? [])].filter((file) => file.type.startsWith("image/"));
          if (pictures.length === 0) return false;

          const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
          if (at) editorRef.current?.commands.setTextSelection(at.pos);

          importPictures(pictures);
          return true;
        },
      },

      // Writing Markdown takes a few milliseconds: done once typing pauses.
      onUpdate: ({ editor: editorNow }) => {
        clearTimeout(pending.current);
        pending.current = window.setTimeout(() => {
          pending.current = 0;
          callbacks.current.onChange(current(editorNow));
        }, 250);
      },
    },
    [extensions],
  );

  editorRef.current = editor;

  useImperativeHandle(
    ref,
    () => ({
      markdown() {
        if (pending.current) {
          clearTimeout(pending.current);
          pending.current = 0;
          callbacks.current.onChange(current(editor));
        }

        return current(editor);
      },
    }),
    [editor],
  );

  // Leaving the editor (for the Markdown view) keeps what was typed last.
  useEffect(
    () => () => {
      if (pending.current) {
        clearTimeout(pending.current);
        pending.current = 0;
        callbacks.current.onChange(current(editor));
      }
    },
    [editor],
  );

  // A note switched to Dari or Pashto reads right to left, and each line is looked at again.
  useEffect(() => {
    editor.setOptions({ editorProps: { ...editor.options.editorProps, attributes: noteAttributes(rtl, lang) } });
    if (!editor.isDestroyed) editor.view.dispatch(redirect(editor.state.tr));
  }, [editor, rtl, lang]);

  return (
    <div className="rich-wrap">
      <EditorContent editor={editor} />
      <FormatMenu editor={editor} />
      <TableControls editor={editor} icon={(name) => <Glyph name={name} />} />
      <input
        ref={picture}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => {
          importPictures([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
    </div>
  );
});
