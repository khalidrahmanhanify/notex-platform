/**
 * The rich editor: a note edited as it will look on the site, so it needs no
 * preview beside it.
 *
 * - Type "/" anywhere for a menu of everything a note can hold: headings,
 *   lists, tables, code, formulas, pictures, dividers and every kind of callout.
 * - Select text for bold, italic, code, links and formulas.
 * - Markdown typed as you go still works ("## ", "- ", "> ", "```", "$x$").
 * - Pasted Markdown arrives formatted; pasted or dropped pictures are imported.
 *
 * What it edits is still the note's Markdown: markdown.ts turns the one into
 * the other, and tests/editor.test.ts holds every note in the library to it.
 */

import "katex/dist/katex.min.css";
import "./editor.css";
import { CALLOUT_TYPES, calloutLabel, type CalloutType } from "@notex/content-schema/callouts";
import { Extension, InputRule, mergeAttributes, nodeInputRule, type Editor, type JSONContent, type Range } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extensions";
import { NodeSelection } from "@tiptap/pm/state";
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
import { forwardRef, Fragment, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ComponentType } from "react";
import { api, toBase64 } from "../api.ts";
import { useIconLibrary } from "../icons.tsx";
import { docToMarkdown, markdownToDoc, type DocNode } from "./markdown.ts";
import { Callout, InlineMath, MathBlock, noteExtensions } from "./schema.ts";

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

    { group: "Maths and pictures", title: "Formula", hint: "Maths on its own line", icon: "sigma", keywords: "math maths latex equation katex block", run: (e, r) => go(e, r).insertContent({ type: "mathBlock", attrs: { latex: "" } }).run() },
    { group: "Maths and pictures", title: "Formula in the line", hint: "Maths inside a sentence", icon: "radical", keywords: "inline math maths latex equation", run: (e, r) => go(e, r).insertContent({ type: "inlineMath", attrs: { latex: "" } }).run() },
    {
      group: "Maths and pictures",
      title: "Picture",
      hint: "From this computer",
      icon: "image",
      keywords: "image photo screenshot diagram figure",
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

    addProseMirrorPlugins() {
      return [
        Suggestion<SlashItem, SlashItem>({
          editor: this.editor,
          char: "/",
          allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
          items: ({ query }) => matching(items(), query),
          command: ({ editor, range, props }) => props.run(editor, range),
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

function MathView({ node, updateAttributes, deleteNode, selected, editor, display }: NodeViewProps & { display: boolean }) {
  const latex = String(node.attrs.latex ?? "");
  // A formula just added opens ready for typing.
  const [editing, setEditing] = useState(latex === "");
  const [draft, setDraft] = useState(latex);
  const shown = useMemo(() => renderMath(editing ? draft : latex, display), [editing, draft, latex, display]);

  const finish = (keep: boolean) => {
    const value = keep ? draft.trim() : latex;

    setEditing(false);

    if (!value) {
      deleteNode();
    } else {
      if (value !== latex) updateAttributes({ latex: value });
      setDraft(value);
    }

    editor.commands.focus();
  };

  const Tag = display ? "div" : "span";

  return (
    <NodeViewWrapper as={Tag} className={`math-node ${display ? "is-block" : "is-inline"} ${selected ? "is-selected" : ""}`}>
      <Tag
        className="math-shown"
        title="Press to edit the formula"
        onClick={() => {
          setDraft(latex);
          setEditing(true);
        }}
        dangerouslySetInnerHTML={{ __html: shown || `<span class="math-empty">${display ? "Formula" : "x"}</span>` }}
      />

      {editing && (
        <span className="math-editor" contentEditable={false}>
          <textarea
            autoFocus
            rows={display ? 3 : 1}
            value={draft}
            dir="ltr"
            spellCheck={false}
            placeholder={display ? "\\frac{a}{b} = c" : "x^2"}
            aria-label="Formula, in LaTeX"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => finish(true)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                finish(false);
              } else if (event.key === "Enter" && (!display || event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                finish(true);
              }
            }}
          />
          <small>{display ? "Ctrl+Enter to finish · Esc to cancel" : "Enter to finish · Esc to cancel"}</small>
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
   The menus over the text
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
    if (latex) editor.chain().focus().insertContentAt({ from, to }, { type: "inlineMath", attrs: { latex } }).run();
  };

  const button = (label: string, title: string, active: boolean, run: () => void, content: React.ReactNode) => (
    <button type="button" title={title} aria-label={label} aria-pressed={active} onMouseDown={(event) => event.preventDefault()} onClick={run}>
      {content}
    </button>
  );

  return (
    <BubbleMenu
      editor={editor}
      className="bubble-menu"
      options={{ placement: "top", offset: 8 }}
      shouldShow={({ editor: current, state: now }) =>
        !now.selection.empty && !(now.selection instanceof NodeSelection) && !current.isActive("codeBlock")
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
          {button("Bold", "Bold (Ctrl+B)", state.bold, () => editor.chain().focus().toggleBold().run(), <b>B</b>)}
          {button("Italic", "Italic (Ctrl+I)", state.italic, () => editor.chain().focus().toggleItalic().run(), <i>I</i>)}
          {button("Strikethrough", "Strikethrough", state.strike, () => editor.chain().focus().toggleStrike().run(), <s>S</s>)}
          {button("Code", "Code (Ctrl+E)", state.code, () => editor.chain().focus().toggleCode().run(), <Glyph name="code" />)}
          <span className="bubble-gap" />
          {button("Link", state.link ? "Change the link" : "Add a link", state.link, () => setLinking(true), <Glyph name="link" />)}
          {state.link && button("Remove link", "Remove the link", false, () => editor.chain().focus().extendMarkRange("link").unsetLink().run(), <Glyph name="unlink" />)}
          {button("Formula", "Turn into a formula", false, toFormula, <Glyph name="radical" />)}
        </>
      )}
    </BubbleMenu>
  );
}

function TableMenu({ editor }: { editor: Editor }) {
  const run = (command: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => () => command(editor.chain().focus()).run();

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="tableMenu"
      className="bubble-menu is-table"
      options={{ placement: "top-start", offset: 8 }}
      shouldShow={({ editor: current, state: now }) => now.selection.empty && current.isActive("table")}
    >
      <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={run((c) => c.addRowBefore())}>Row above</button>
      <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={run((c) => c.addRowAfter())}>Row below</button>
      <span className="bubble-gap" />
      <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={run((c) => c.addColumnBefore())}>Column before</button>
      <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={run((c) => c.addColumnAfter())}>Column after</button>
      <span className="bubble-gap" />
      <button type="button" className="is-danger" onMouseDown={(event) => event.preventDefault()} onClick={run((c) => c.deleteRow())}>Delete row</button>
      <button type="button" className="is-danger" onMouseDown={(event) => event.preventDefault()} onClick={run((c) => c.deleteColumn())}>Delete column</button>
      <button type="button" className="is-danger" onMouseDown={(event) => event.preventDefault()} onClick={run((c) => c.deleteTable())}>Delete table</button>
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
  rtl: boolean;
  subjectId: string;
  /** The Markdown, a moment after each change. */
  onChange(markdown: string): void;
  onError(message: string): void;
}

/** Plain text that is evidently Markdown: headings, lists, quotes, code, tables, maths or bold. */
const MARKDOWN = /^(#{1,6} |[-*+] |\d+[.)] |> |```|\$\$|\|.+\|$)|\*\*[^*\n]+\*\*|`[^`\n]+`|\$[^$\n]+\$/m;

/** HTML that carries structure of its own (from a web page), rather than just colours (from a code editor). */
const STRUCTURED_HTML = /<(h[1-6]|ul|ol|li|table|strong|em|b|i|blockquote|pre|img|a)[\s>]/i;

export const RichEditor = forwardRef<RichEditorHandle, Props>(function RichEditor({ initial, rtl, subjectId, onChange, onError }, ref) {
  const picture = useRef<HTMLInputElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const pending = useRef(0);
  const callbacks = useRef({ onChange, onError });
  callbacks.current = { onChange, onError };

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
          // "$x^2$" typed in a line becomes a formula.
          addInputRules() {
            return [
              nodeInputRule({
                find: /(?:^|\s)(\$([^$\s](?:[^$]*[^$\s])?)\$)$/,
                type: this.type,
                getAttributes: (match) => ({ latex: match[2] }),
              }),
            ];
          },
        }),
        mathBlock: MathBlock.extend({
          addNodeView: () => ReactNodeViewRenderer(MathBlockView),
          // "$$ " at the start of a line opens a formula of its own.
          addInputRules() {
            return [
              new InputRule({
                find: /^\$\$\s$/,
                handler: ({ range, chain }) => {
                  chain().deleteRange(range).insertContent({ type: "mathBlock", attrs: { latex: "" } }).run();
                },
              }),
            ];
          },
        }),
      }),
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
      textDirection: "auto",
      editorProps: {
        attributes: { class: "prose rich-editor", dir: rtl ? "rtl" : "ltr", spellcheck: "true" },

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

  // A note switched to Dari or Pashto reads right to left.
  useEffect(() => {
    editor.setOptions({
      editorProps: { ...editor.options.editorProps, attributes: { class: "prose rich-editor", dir: rtl ? "rtl" : "ltr", spellcheck: "true" } },
    });
  }, [editor, rtl]);

  return (
    <div className="rich-wrap">
      <EditorContent editor={editor} />
      <FormatMenu editor={editor} />
      <TableMenu editor={editor} />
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
