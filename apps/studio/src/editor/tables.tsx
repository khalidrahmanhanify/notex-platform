/**
 * Tables, edited the way Notion edits them, within what Markdown can hold.
 *
 * - Pointing at a table shows a handle on the row and on the column under the
 *   pointer. Pressing one selects that row or column and opens a small menu:
 *   insert above / below (left / right), move, align a column, delete.
 * - A thin "+" strip along the table's far side adds a column, and one under
 *   it adds a row, in one press.
 * - Tab and Shift+Tab go from cell to cell (Tab in the last cell adds a row),
 *   Enter goes down a cell (from the last row, out of the table), Ctrl+Enter
 *   leaves the table.
 *
 * Markdown tables (GitHub's) always have one heading row, the first; their
 * cells hold one line; a column may be aligned; nothing more (no merged cells,
 * widths or colours). So none of that is offered, and whatever is done to a
 * table, the first row is made its heading again and every cell takes its
 * column's alignment.
 */

import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode, ResolvedPos } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey, TextSelection, type Command, type EditorState, type Transaction } from "@tiptap/pm/state";
import {
  CellSelection,
  TableMap,
  addColumn,
  addColumnAfter,
  addColumnBefore,
  addRow,
  addRowAfter,
  addRowBefore,
  deleteColumn,
  deleteRow,
  deleteTable,
  moveTableColumn,
  moveTableRow,
  setCellAttr,
} from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";
import { useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from "react";

/* =========================================================
   Where the caret is, in table terms
   ========================================================= */

interface Place {
  /** Where the table starts, and its content. */
  tablePos: number;
  tableStart: number;
  table: PMNode;
  map: TableMap;
  row: number;
  col: number;
}

function placeOf(table: PMNode, tablePos: number, cellPos: number): Place {
  const map = TableMap.get(table);
  const tableStart = tablePos + 1;
  const { left, top } = map.findCell(cellPos - tableStart);

  return { tablePos, tableStart, table, map, row: top, col: left };
}

/** The cell the selection ends in (its head), if it is in a table. */
function hereIn(state: EditorState): Place | null {
  const { selection } = state;

  if (selection instanceof CellSelection) {
    const $cell = selection.$headCell;
    return placeOf($cell.node(-1), $cell.before(-1), $cell.pos);
  }

  const $pos: ResolvedPos = selection.$head;

  for (let depth = $pos.depth; depth > 1; depth--) {
    const role = $pos.node(depth).type.spec.tableRole;
    if (role === "cell" || role === "header_cell") return placeOf($pos.node(depth - 2), $pos.before(depth - 2), $pos.before(depth));
  }

  return null;
}

/** Whether the caret is in a table cell (which holds one line of text, nothing bigger). */
export const inTableCell = (state: EditorState) => hereIn(state) !== null;

/** A caret at the end of the cell at `cellPos`. */
const endOfCell = (doc: PMNode, cellPos: number) =>
  TextSelection.near(doc.resolve(cellPos + doc.nodeAt(cellPos)!.nodeSize - 1), -1);

const cellPosAt = (place: Place, row: number, col: number) => place.tableStart + place.map.map[row * place.map.width + col];

/* =========================================================
   Keys
   ========================================================= */

/** Tab / Shift+Tab: the next or the previous cell; Tab in the last cell adds a row. */
function stepCell(editor: Editor, direction: 1 | -1) {
  const { view } = editor;
  const here = hereIn(view.state);
  if (!here) return false;

  const index = here.row * here.map.width + here.col + direction;

  // The first cell: stay (the browser would otherwise move the focus out of the note).
  if (index < 0) return true;

  if (index < here.map.map.length) {
    view.dispatch(view.state.tr.setSelection(endOfCell(view.state.doc, here.tableStart + here.map.map[index])).scrollIntoView());
    return true;
  }

  const tr = addRow(view.state.tr, { ...here, left: 0, top: 0, right: 0, bottom: 0 }, here.map.height);
  const grown = placeOf(tr.doc.nodeAt(here.tablePos)!, here.tablePos, here.tablePos + 2);
  tr.setSelection(endOfCell(tr.doc, cellPosAt(grown, here.map.height, 0)));
  view.dispatch(tr.scrollIntoView());
  return true;
}

/** Out of the table, onto the line after it (a new one if a line can't be typed there). */
function leaveTable(editor: Editor, here: Place) {
  const { view } = editor;
  const after = here.tablePos + here.table.nodeSize;
  const next = view.state.doc.resolve(after).nodeAfter;
  const tr = view.state.tr;

  if (!next?.isTextblock) tr.insert(after, view.state.schema.nodes.paragraph.create());
  tr.setSelection(TextSelection.create(tr.doc, after + 1));
  view.dispatch(tr.scrollIntoView());
  return true;
}

/** Enter: the cell below; from the last row, out of the table. A cell holds one line in Markdown. */
function cellBelow(editor: Editor) {
  const { view } = editor;
  // (Enter on a selected formula opens it instead.)
  if (view.state.selection instanceof NodeSelection) return false;

  const here = hereIn(view.state);
  if (!here) return false;

  if (here.row + 1 >= here.map.height) return leaveTable(editor, here);

  view.dispatch(view.state.tr.setSelection(endOfCell(view.state.doc, cellPosAt(here, here.row + 1, here.col))).scrollIntoView());
  return true;
}

/* =========================================================
   Keeping every table a Markdown table
   ========================================================= */

/**
 * The first row as the heading, the others as plain rows, every cell with its
 * column's alignment. (A column is aligned as a whole; a cell just added has
 * none of its own yet, so it takes its column's.)
 */
function tidyTables(state: EditorState): Transaction | null {
  const { tableHeader, tableCell } = state.schema.nodes;
  let tr: Transaction | null = null;

  state.doc.descendants((node, pos) => {
    if (node.isTextblock) return false;
    if (node.type.spec.tableRole !== "table") return true;

    const align: unknown[] = [];

    node.forEach((row) => {
      row.forEach((cell, _offset, column) => {
        align[column] ??= cell.attrs.align ?? undefined;
      });
    });

    node.forEach((row, rowOffset, rowIndex) => {
      row.forEach((cell, cellOffset, column) => {
        const type = rowIndex === 0 ? tableHeader : tableCell;
        const wanted = align[column] ?? null;

        if (cell.type !== type || (cell.attrs.align ?? null) !== wanted) {
          tr ??= state.tr;
          tr.setNodeMarkup(pos + 1 + rowOffset + 1 + cellOffset, type, { ...cell.attrs, align: wanted });
        }
      });
    });

    return false;
  });

  return tr;
}

export const NoteTables = Extension.create({
  name: "noteTables",
  // Before the table extension's own keys (which select a cell's text on Tab).
  priority: 150,

  addKeyboardShortcuts() {
    return {
      Tab: () => stepCell(this.editor, 1),
      "Shift-Tab": () => stepCell(this.editor, -1),
      Enter: () => cellBelow(this.editor),
      "Shift-Enter": () => cellBelow(this.editor),
      "Mod-Enter": () => {
        const here = hereIn(this.editor.state);
        return here ? leaveTable(this.editor, here) : false;
      },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("tidyTables"),
        appendTransaction: (transactions, _old, state) => (transactions.some((tr) => tr.docChanged) ? tidyTables(state) : null),
      }),
    ];
  },
});

/* =========================================================
   The handles, the "+" strips and the menus
   ========================================================= */

interface Hover {
  table: HTMLTableElement;
  row: number;
  col: number;
}

interface Opened {
  kind: "row" | "column";
  tablePos: number;
  index: number;
}

type Align = "left" | "center" | "right" | null;

const box = (element: Element) => element.closest(".tableWrapper") ?? element;

/** The table's place in the note, found from what is drawn. */
function tableOf(view: EditorView, element: HTMLTableElement) {
  const first = element.querySelector("th, td");
  if (!first) return null;

  const $pos = view.state.doc.resolve(view.posAtDOM(first, 0));

  for (let depth = $pos.depth; depth > 0; depth--) {
    // (The first row's first cell is two steps into the table.)
    if ($pos.node(depth).type.spec.tableRole === "table") return placeOf($pos.node(depth), $pos.before(depth), $pos.before(depth) + 2);
  }

  return null;
}

/** The table drawn for the one at `tablePos`. */
function tableElement(view: EditorView, tablePos: number) {
  const dom = view.nodeDOM(tablePos) as HTMLElement | null;
  return (dom?.tagName === "TABLE" ? dom : dom?.querySelector?.("table")) as HTMLTableElement | null;
}

/** Whether a point is on a table or the controls just around it. */
function isNear(table: HTMLTableElement, x: number, y: number) {
  const rect = box(table).getBoundingClientRect();
  return x >= rect.left - 32 && x <= rect.right + 32 && y >= rect.top - 20 && y <= rect.bottom + 28;
}

const MENU_WIDTH = 220;

/** The part of the window the note scrolls in. */
function viewportOf(element: Element) {
  for (let at = element.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if (overflowY === "auto" || overflowY === "scroll") return at.getBoundingClientRect();
  }

  return new DOMRect(0, 0, innerWidth, innerHeight);
}

export function TableControls({ editor, icon }: { editor: Editor; icon(name: string): ReactNode }) {
  const layer = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [above, setAbove] = useState(false);
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const openedNow = useRef(opened);
  openedNow.current = opened;
  /** Where the menu's bottom edge would be if it opened upwards. */
  const ceiling = useRef(0);
  const placed = useRef(false);

  /* ---------- What the pointer is over ---------- */

  useEffect(() => {
    const move = (event: MouseEvent) => {
      if (openedNow.current || event.buttons) return;

      const target = event.target as Element | null;
      if (!target || layer.current?.contains(target)) return;

      const cell = target.closest?.("td, th") as HTMLTableCellElement | null;

      if (cell && editor.view.dom.contains(cell)) {
        const table = cell.closest("table")!;
        const row = (cell.parentElement as HTMLTableRowElement).rowIndex;
        const col = cell.cellIndex;

        setHover((now) => (now && now.table === table && now.row === row && now.col === col ? now : { table, row, col }));
        return;
      }

      setHover((now) => (now && now.table.isConnected && isNear(now.table, event.clientX, event.clientY) ? now : null));
    };

    document.addEventListener("mousemove", move);
    return () => document.removeEventListener("mousemove", move);
  }, [editor]);

  /* ---------- Drawn again whenever the note or the window changes ---------- */

  useEffect(() => {
    editor.on("transaction", redraw);
    addEventListener("resize", redraw);

    return () => {
      editor.off("transaction", redraw);
      removeEventListener("resize", redraw);
    };
  }, [editor]);

  const openTable = opened ? tableElement(editor.view, opened.tablePos) : null;
  const table = openTable ?? (hover?.table.isConnected ? hover.table : null);

  // A menu whose table has gone (undone, deleted) closes.
  useEffect(() => {
    if (opened && !openTable) setOpened(null);
  });

  // A wide table scrolls sideways: its column handles go with it.
  useEffect(() => {
    const scroller = table ? box(table) : null;
    if (!scroller) return;

    scroller.addEventListener("scroll", redraw, { passive: true });
    return () => scroller.removeEventListener("scroll", redraw);
  }, [table]);

  /* ---------- Closing the menu ---------- */

  const close = (collapse: boolean) => {
    setOpened(null);
    setAbove(false);

    // The chosen row or column stays chosen unless asked: leave a caret in it instead.
    const { view } = editor;
    if (collapse && view.state.selection instanceof CellSelection) {
      view.dispatch(view.state.tr.setSelection(endOfCell(view.state.doc, view.state.selection.$anchorCell.pos)));
    }
  };

  useEffect(() => {
    if (!opened) return;

    const down = (event: MouseEvent) => {
      if (!layer.current?.contains(event.target as Node)) close(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close(true);
        editor.view.focus();
      }
    };

    document.addEventListener("mousedown", down, true);
    document.addEventListener("keydown", key, true);

    return () => {
      document.removeEventListener("mousedown", down, true);
      document.removeEventListener("keydown", key, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, editor]);

  /*
   * A menu opens downwards. If it would run past the bottom of what can be
   * seen, it opens upwards when there is room there, and otherwise the note
   * scrolls to show it whole.
   */
  useLayoutEffect(() => {
    if (!opened) {
      placed.current = false;
      return;
    }

    if (!menu.current || !layer.current || placed.current) return;
    placed.current = true;

    const rect = menu.current.getBoundingClientRect();
    const seen = viewportOf(layer.current);

    if (rect.bottom <= seen.bottom - 8) return;
    if (ceiling.current - rect.height >= seen.top + 8) setAbove(true);
    else menu.current.scrollIntoView({ block: "nearest" });
  });

  if (!editor.isEditable || !table || !layer.current?.isConnected) {
    return <div className="table-controls" ref={layer} />;
  }

  /* ---------- Measuring ---------- */

  const { view } = editor;
  const origin = layer.current.getBoundingClientRect();
  const frame = box(table).getBoundingClientRect();
  const rtl = getComputedStyle(table).direction === "rtl";
  const rows = table.rows.length;
  const columns = table.rows[0]?.cells.length ?? 0;
  const x = (value: number) => value - origin.left;
  const y = (value: number) => value - origin.top;

  const shownRow = opened?.kind === "row" ? opened.index : opened ? null : (hover?.row ?? null);
  const shownCol = opened?.kind === "column" ? opened.index : opened ? null : (hover?.col ?? null);

  const rowRect = shownRow != null && shownRow < rows ? table.rows[shownRow].getBoundingClientRect() : null;
  const colRect = shownCol != null && shownCol < columns ? table.rows[0].cells[shownCol].getBoundingClientRect() : null;
  const colCentre = colRect ? colRect.left + colRect.width / 2 : 0;
  // A column scrolled out of sight has no handle.
  const colVisible = colRect && colCentre > frame.left + 8 && colCentre < frame.right - 8;

  /* ---------- Doing ---------- */

  const place = () => tableOf(view, table);

  const run = (command: Command) => {
    command(view.state, view.dispatch);
    view.focus();
  };

  /** Selects a whole row or column and opens its menu. */
  const choose = (kind: Opened["kind"], index: number) => {
    const at = place();
    if (!at) return;

    const last = kind === "row" ? cellPosAt(at, index, at.map.width - 1) : cellPosAt(at, at.map.height - 1, index);
    const first = kind === "row" ? cellPosAt(at, index, 0) : cellPosAt(at, 0, index);

    view.dispatch(view.state.tr.setSelection(CellSelection.create(view.state.doc, first, last)));
    view.focus();
    setAbove(false);
    placed.current = false;
    setOpened({ kind, tablePos: at.tablePos, index });
  };

  /** After a change: a caret in the given cell of the (changed) table. */
  const caretAt = (tablePos: number, row: number, col: number) => {
    const node = view.state.doc.nodeAt(tablePos);
    if (!node) return;

    const at = placeOf(node, tablePos, tablePos + 2);
    const pos = cellPosAt(at, Math.min(row, at.map.height - 1), Math.min(col, at.map.width - 1));
    view.dispatch(view.state.tr.setSelection(endOfCell(view.state.doc, pos)).scrollIntoView());
  };

  const insert = (kind: Opened["kind"], after: boolean) => {
    if (!opened) return;
    const { tablePos, index } = opened;

    run(kind === "row" ? (after ? addRowAfter : addRowBefore) : after ? addColumnAfter : addColumnBefore);
    if (kind === "row") caretAt(tablePos, after ? index + 1 : index, 0);
    else caretAt(tablePos, 0, after ? index + 1 : index);
    close(false);
  };

  const move = (to: number) => {
    if (!opened) return;
    const { kind, tablePos, index } = opened;

    run((kind === "row" ? moveTableRow : moveTableColumn)({ from: index, to, select: true, pos: tablePos + 1 }));
    // The menu goes with the row or column it is for.
    setOpened({ kind, tablePos, index: to });
    setAbove(false);
    placed.current = false;
  };

  const remove = () => {
    if (!opened) return;
    const { kind, tablePos, index } = opened;

    run(kind === "row" ? deleteRow : deleteColumn);
    if (kind === "row") caretAt(tablePos, index, 0);
    else caretAt(tablePos, 0, index);
    close(false);
  };

  const removeTable = () => {
    run(deleteTable);
    setOpened(null);
    setHover(null);
  };

  const align = (value: Align) => run(setCellAttr("align", value));

  /** The "+" strips: a column at the far end, a row at the bottom. */
  const grow = (kind: Opened["kind"]) => {
    const at = place();
    if (!at) return;

    const rect = { ...at, left: 0, top: 0, right: 0, bottom: 0 };
    const tr = kind === "row" ? addRow(view.state.tr, rect, at.map.height) : addColumn(view.state.tr, rect, at.map.width);
    const grown = placeOf(tr.doc.nodeAt(at.tablePos)!, at.tablePos, at.tablePos + 2);

    tr.setSelection(endOfCell(tr.doc, kind === "row" ? cellPosAt(grown, at.map.height, 0) : cellPosAt(grown, 0, at.map.width)));
    view.dispatch(tr.scrollIntoView());
    view.focus();
  };

  /* ---------- The chosen cells, outlined ---------- */

  let chosen: DOMRect | null = null;

  if (view.state.selection instanceof CellSelection) {
    const cells = [...table.querySelectorAll(".selectedCell")].map((cell) => cell.getBoundingClientRect());

    if (cells.length > 0) {
      const left = Math.max(frame.left, Math.min(...cells.map((rect) => rect.left)));
      const right = Math.min(frame.right, Math.max(...cells.map((rect) => rect.right)));
      const top = Math.min(...cells.map((rect) => rect.top));
      const bottom = Math.max(...cells.map((rect) => rect.bottom));
      if (right > left) chosen = new DOMRect(left, top, right - left, bottom - top);
    }
  }

  /* ---------- The menu ---------- */

  let menuBox: { left: number; top?: number; bottom?: number } | null = null;

  if (opened?.kind === "column" && colRect) {
    // Under the column's handle, from its start.
    const start = rtl ? colCentre + 14 - MENU_WIDTH : colCentre - 14;
    ceiling.current = frame.top - 14;
    menuBox = above ? { left: x(start), bottom: origin.bottom - ceiling.current } : { left: x(start), top: y(frame.top) + 14 };
  } else if (opened?.kind === "row" && rowRect) {
    // Beside the row's handle, over the table.
    const start = rtl ? frame.right - 12 - MENU_WIDTH : frame.left + 12;
    ceiling.current = rowRect.bottom;
    menuBox = above ? { left: x(start), bottom: origin.bottom - ceiling.current } : { left: x(start), top: y(rowRect.top) };
  }

  if (menuBox) menuBox.left = Math.max(-24, Math.min(menuBox.left, origin.width + 24 - MENU_WIDTH));

  const item = (glyph: string, label: string, action: () => void, options: { disabled?: boolean; danger?: boolean } = {}) => (
    <button
      type="button"
      role="menuitem"
      className={options.danger ? "is-danger" : ""}
      disabled={options.disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={action}
    >
      {icon(glyph)}
      <span>{label}</span>
    </button>
  );

  const at = opened ? place() : null;
  const columnAlign = (opened?.kind === "column" && at ? (at.table.firstChild?.maybeChild(opened.index)?.attrs.align ?? null) : null) as Align;

  return (
    <div className="table-controls" ref={layer}>
      {chosen && (
        <div
          className="table-chosen"
          style={{ left: x(chosen.left), top: y(chosen.top), width: chosen.width, height: chosen.height }}
        />
      )}

      {rowRect && (
        <button
          type="button"
          className="table-handle is-row"
          aria-label={shownRow === 0 ? "Heading row: options" : "Row: options"}
          title="Row options"
          aria-expanded={opened?.kind === "row"}
          style={{ left: x(rtl ? frame.right : frame.left) - 7, top: y(rowRect.top + rowRect.height / 2) - 12 }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => (opened?.kind === "row" ? close(true) : choose("row", shownRow!))}
        >
          {icon("grip-vertical")}
        </button>
      )}

      {colRect && colVisible && (
        <button
          type="button"
          className="table-handle is-column"
          aria-label="Column: options"
          title="Column options"
          aria-expanded={opened?.kind === "column"}
          style={{ left: x(colCentre) - 12, top: y(frame.top) - 7 }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => (opened?.kind === "column" ? close(true) : choose("column", shownCol!))}
        >
          {icon("grip-horizontal")}
        </button>
      )}

      {!opened && (
        <>
          <button
            type="button"
            className="table-add is-column"
            title="Add a column"
            aria-label="Add a column"
            style={{ left: x(rtl ? frame.left - 22 : frame.right + 6), top: y(frame.top), height: frame.height }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => grow("column")}
          >
            {icon("plus")}
          </button>
          <button
            type="button"
            className="table-add is-row"
            title="Add a row"
            aria-label="Add a row"
            style={{ left: x(frame.left), top: y(frame.bottom) + 6, width: frame.width }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => grow("row")}
          >
            {icon("plus")}
          </button>
        </>
      )}

      {opened && menuBox && at && (
        <div className="table-menu" role="menu" ref={menu} style={{ ...menuBox, width: MENU_WIDTH }}>
          <p className="table-menu-label" title={opened.kind === "row" && opened.index === 0 ? "In Markdown, a table's first row is always its heading" : undefined}>
            {opened.kind === "row" ? (opened.index === 0 ? "Heading row" : `Row ${opened.index}`) : `Column ${opened.index + 1}`}
          </p>

          {opened.kind === "row" ? (
            <>
              {item("arrow-up-to-line", "Insert above", () => insert("row", false))}
              {item("arrow-down-to-line", "Insert below", () => insert("row", true))}
              <hr />
              {item("move-up", "Move up", () => move(opened.index - 1), { disabled: opened.index === 0 })}
              {item("move-down", "Move down", () => move(opened.index + 1), { disabled: opened.index >= at.map.height - 1 })}
              <hr />
              {item("trash", "Delete row", remove, { danger: true, disabled: at.map.height <= 1 })}
            </>
          ) : (
            <>
              {item("arrow-left-to-line", "Insert left", () => insert("column", rtl))}
              {item("arrow-right-to-line", "Insert right", () => insert("column", !rtl))}
              <hr />
              {item("move-left", "Move left", () => move(opened.index + (rtl ? 1 : -1)), {
                disabled: rtl ? opened.index >= at.map.width - 1 : opened.index === 0,
              })}
              {item("move-right", "Move right", () => move(opened.index + (rtl ? -1 : 1)), {
                disabled: rtl ? opened.index === 0 : opened.index >= at.map.width - 1,
              })}
              <hr />
              <div className="table-menu-align" role="group" aria-label="Align the column">
                <span>Align</span>
                {(
                  [
                    ["left", "align-left", "Left"],
                    ["center", "align-center", "Centre"],
                    ["right", "align-right", "Right"],
                  ] as const
                ).map(([value, glyph, label]) => (
                  <button
                    key={value}
                    type="button"
                    title={columnAlign === value ? `${label} (press again for the usual alignment)` : label}
                    aria-label={label}
                    aria-pressed={columnAlign === value}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => align(columnAlign === value ? null : value)}
                  >
                    {icon(glyph)}
                  </button>
                ))}
              </div>
              <hr />
              {item("trash", "Delete column", remove, { danger: true, disabled: at.map.width <= 1 })}
            </>
          )}
          {item("x", "Delete table", removeTable, { danger: true })}
        </div>
      )}
    </div>
  );
}
