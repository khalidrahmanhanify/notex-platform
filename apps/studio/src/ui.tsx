/**
 * Studio's controls: dropdowns, dates, numbers, switches, dialogs, questions,
 * hints and scrolling areas. The behaviour (keyboard, focus, screen readers,
 * staying on screen) comes from libraries: Base UI for most, React DayPicker
 * for the calendar, react-colorful for the colour box, OverlayScrollbars for
 * scrolling. The look is Studio's own, in controls.css.
 *
 * Use these instead of <select>, <input type="date|number|color">, confirm()
 * and title="…": those are drawn by the operating system.
 */

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Checkbox } from "@base-ui/react/checkbox";
import { Dialog } from "@base-ui/react/dialog";
import { NumberField } from "@base-ui/react/number-field";
import { Popover } from "@base-ui/react/popover";
import { Select } from "@base-ui/react/select";
import { Switch } from "@base-ui/react/switch";
import { Tooltip } from "@base-ui/react/tooltip";
import { SCROLLBARS } from "@notex/design-tokens/scrollbars.js";
import { ClickScrollPlugin, OverlayScrollbars } from "overlayscrollbars";
import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactElement, type ReactNode } from "react";
import { HexColorInput, HexColorPicker } from "react-colorful";
import { DayPicker, type DropdownProps } from "react-day-picker";
import { dateToDay, dayToDate, parseDay, prettyDay } from "./dates.ts";
import { Line } from "./icons.tsx";

OverlayScrollbars.plugin(ClickScrollPlugin);

/* =========================================================
   A field: its name above the control
   ========================================================= */

/** For a plain text box, `label` can wrap it; the richer controls are named through `aria-labelledby`. */
export function Field({ label, hint, className = "", children }: { label: string; hint?: string; className?: string; children: ReactNode | ((id: string) => ReactNode) }) {
  const id = useId();

  if (typeof children === "function") {
    return (
      <div className={`field ${className}`}>
        <span id={id}>{label}</span>
        {children(id)}
        {hint && <small>{hint}</small>}
      </div>
    );
  }

  return (
    <label className={`field ${className}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/* =========================================================
   Choosing one of several
   ========================================================= */

export interface Choice {
  value: string;
  label: string;
  /** A quiet word or number at the end of the row. */
  note?: string;
}

interface ChooseProps {
  value: string;
  onChange(value: string): void;
  /** Either a plain list, or a list under headings. */
  choices?: readonly Choice[];
  groups?: readonly { label: string; choices: readonly Choice[] }[];
  labelledBy?: string;
  label?: string;
  className?: string;
}

/** A dropdown. Type the first letters to jump to a row. */
export function Choose({ value, onChange, choices = [], groups, labelledBy, label, className = "input" }: ChooseProps) {
  const all = groups ? groups.flatMap((group) => group.choices) : choices;

  const row = (choice: Choice) => (
    <Select.Item key={choice.value} value={choice.value} className="menu-row">
      <Select.ItemText className="min-w-0 flex-1 truncate">{choice.label}</Select.ItemText>
      {choice.note && <span className="count">{choice.note}</span>}
      <span className="menu-tick">
        <Select.ItemIndicator>
          <Line name="check" className="size-4" />
        </Select.ItemIndicator>
      </span>
    </Select.Item>
  );

  return (
    <Select.Root items={all as Choice[]} value={value} onValueChange={(next) => next !== null && onChange(next as string)}>
      <Select.Trigger className={`${className} choose`} aria-labelledby={labelledBy} aria-label={label}>
        <Select.Value className="min-w-0 flex-1 truncate text-start" />
        <Select.Icon className="choose-icon">
          <Line name="down" className="size-4" />
        </Select.Icon>
      </Select.Trigger>

      <Select.Portal>
        <Select.Positioner className="layer" sideOffset={6} alignItemWithTrigger={false}>
          <Select.Popup className="popup menu">
            <Select.List className="menu-list">
              {groups
                ? groups.map((group) => (
                    <Select.Group key={group.label} className="menu-group">
                      <Select.GroupLabel className="menu-heading">{group.label}</Select.GroupLabel>
                      {group.choices.map(row)}
                    </Select.Group>
                  ))
                : choices.map(row)}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

/* =========================================================
   A date
   ========================================================= */

/** The calendar's month and year, as our own dropdowns. */
function CalendarDropdown({ value, options = [], onChange, "aria-label": label }: DropdownProps) {
  return (
    <Choose
      className="calendar-choice"
      label={label}
      value={String(value)}
      choices={options.map((option) => ({ value: String(option.value), label: option.label }))}
      onChange={(next) => onChange?.({ target: { value: next } } as ChangeEvent<HTMLSelectElement>)}
    />
  );
}

/**
 * A day, "YYYY-MM-DD" (or "" for none, when `clearable`). Typed any usual way
 * ("24/8/2026", "24 aug", "today") or picked from the calendar.
 */
export function DateField({
  value,
  onChange,
  clearable = false,
  labelledBy,
  label,
  className = "",
}: {
  value: string;
  onChange(day: string): void;
  clearable?: boolean;
  labelledBy?: string;
  label?: string;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(prettyDay(value));
  const [wrong, setWrong] = useState(false);

  useEffect(() => {
    setText(prettyDay(value));
    setWrong(false);
  }, [value]);

  const choose = (day: string) => {
    setText(prettyDay(day));
    setWrong(false);
    setOpen(false);
    if (day !== value) onChange(day);
  };

  /** What was typed, once it is finished: a day, nothing, or a mistake to point out. */
  const read = () => {
    if (!text.trim()) return clearable ? choose("") : setText(prettyDay(value));

    const day = parseDay(text);
    if (day) choose(day);
    else setWrong(true);
  };

  const year = new Date().getFullYear();

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div ref={box} className={`input date-field ${className}`} data-wrong={wrong || undefined}>
        <input
          value={text}
          placeholder={clearable ? "No date" : "24 Aug 2026"}
          aria-labelledby={labelledBy}
          aria-label={label}
          aria-invalid={wrong || undefined}
          onChange={(event) => {
            setText(event.target.value);
            setWrong(false);
          }}
          onBlur={() => text !== prettyDay(value) && read()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              // Finishes the date; it doesn't send the form around it.
              event.preventDefault();
              read();
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
            }
          }}
        />
        <Popover.Trigger className="date-button" aria-label="Open the calendar">
          <Line name="calendar" className="size-4" />
        </Popover.Trigger>
      </div>
      {wrong && <small className="text-danger">Try a date like 24 Aug 2026</small>}

      <Popover.Portal>
        <Popover.Positioner className="layer" anchor={box} align="start" sideOffset={6}>
          <Popover.Popup className="popup calendar" aria-label="Calendar">
            <DayPicker
              mode="single"
              required
              autoFocus
              showOutsideDays
              fixedWeeks
              // The week starts on Saturday, as at the university.
              weekStartsOn={6}
              captionLayout="dropdown"
              startMonth={new Date(year - 8, 0)}
              endMonth={new Date(year + 3, 11)}
              selected={dayToDate(value)}
              defaultMonth={dayToDate(value)}
              onSelect={(date) => date && choose(dateToDay(date))}
              components={{
                Dropdown: CalendarDropdown,
                Chevron: ({ orientation }) => <Line name="down" className={`size-4 ${orientation === "left" ? "rotate-90" : "-rotate-90"}`} />,
              }}
            />
            <div className="calendar-foot">
              <button type="button" className="btn min-h-8 px-3 text-meta" onClick={() => choose(dateToDay(new Date()))}>
                Today
              </button>
              {clearable && value && (
                <button type="button" className="btn min-h-8 px-3 text-meta" onClick={() => choose("")}>
                  No date
                </button>
              )}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/* =========================================================
   Numbers, ticks and switches
   ========================================================= */

/** A number, typed or stepped with − and + (or the arrow keys). Null when empty. */
export function NumberBox({
  value,
  onChange,
  min,
  required,
  labelledBy,
}: {
  value: number | null;
  onChange(value: number | null): void;
  min?: number;
  required?: boolean;
  labelledBy?: string;
}) {
  return (
    <NumberField.Root value={value} onValueChange={onChange} min={min} required={required} className="min-w-0">
      <NumberField.Group className="input number-box">
        <NumberField.Decrement className="number-step" aria-label="One less">
          <Line name="minus" className="size-4" />
        </NumberField.Decrement>
        <NumberField.Input className="number-input" aria-labelledby={labelledBy} />
        <NumberField.Increment className="number-step" aria-label="One more">
          <Line name="plus" className="size-4" />
        </NumberField.Increment>
      </NumberField.Group>
    </NumberField.Root>
  );
}

export function Tick({ checked, onChange, className = "", children }: { checked: boolean; onChange(checked: boolean): void; className?: string; children: ReactNode }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2 text-sm ${className}`}>
      <Checkbox.Root className="tick" checked={checked} onCheckedChange={onChange}>
        <Checkbox.Indicator className="tick-mark">
          <Line name="check" className="size-3.5" />
        </Checkbox.Indicator>
      </Checkbox.Root>
      {children}
    </label>
  );
}

export function Toggle({ checked, onChange, className = "", children }: { checked: boolean; onChange(checked: boolean): void; className?: string; children: ReactNode }) {
  return (
    <label className={`flex cursor-pointer items-center justify-between gap-3 ${className}`}>
      {children}
      <Switch.Root className="toggle" checked={checked} onCheckedChange={onChange}>
        <Switch.Thumb className="toggle-thumb" />
      </Switch.Root>
    </label>
  );
}

/* =========================================================
   Any colour
   ========================================================= */

export function ColourBox({ value, onChange }: { value: string; onChange(colour: string): void }) {
  const shown = value || "#7852EE";
  const set = (colour: string) => onChange(colour.toUpperCase());

  return (
    <Popover.Root>
      <Popover.Trigger className="btn min-h-9 gap-2 px-3 text-meta">
        <span className="size-5 rounded-full border border-line" style={{ background: shown }} aria-hidden="true" />
        Any colour
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="layer" sideOffset={6} align="start">
          <Popover.Popup className="popup colour-box" aria-label="Any colour">
            <HexColorPicker color={shown} onChange={set} />
            <HexColorInput className="input font-mono" color={shown} onChange={set} prefixed aria-label="Colour code" />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/* =========================================================
   Dialogs, and questions
   ========================================================= */

/** A dialog that holds a form. Closing it any way calls `onClose`. */
export function Modal({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose(): void; children: ReactNode }) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="shade" />
        <Dialog.Viewport className="stage">
          <Dialog.Popup className="sheet" style={{ width: wide ? 760 : 460 }}>
            <Dialog.Title className="flex-none px-6 pt-5 text-lg font-semibold">{title}</Dialog.Title>
            {children}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ModalActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-none items-center gap-2 border-t border-line bg-surface-2 px-6 py-3">{children}</div>;
}

interface Question {
  title: string;
  body?: string;
  /** What the button that goes ahead says: "Delete", "Leave". */
  yes: string;
  no?: string;
  danger?: boolean;
}

let put: ((question: Question, answer: (yes: boolean) => void) => void) | null = null;

/** Asks before something that can't simply be undone. True to go ahead. */
export const ask = (question: Question) => new Promise<boolean>((resolve) => (put ? put(question, resolve) : resolve(false)));

/** Where questions appear: once, at the top of the app. */
export function Questions() {
  const [question, setQuestion] = useState<Question | null>(null);
  const [open, setOpen] = useState(false);
  const answer = useRef<((yes: boolean) => void) | null>(null);

  useEffect(() => {
    put = (next, reply) => {
      answer.current?.(false);
      answer.current = reply;
      setQuestion(next);
      setOpen(true);
    };
    return () => {
      put = null;
    };
  }, []);

  const reply = (yes: boolean) => {
    setOpen(false);
    answer.current?.(yes);
    answer.current = null;
  };

  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !next && reply(false)}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="shade is-over" />
        <AlertDialog.Viewport className="stage is-over">
          <AlertDialog.Popup className="sheet" style={{ width: 420 }}>
            <div className="px-6 pt-5 pb-6">
              <AlertDialog.Title className="text-lg font-semibold">{question?.title}</AlertDialog.Title>
              {question?.body && <AlertDialog.Description className="mt-2 text-sm text-fg-2">{question.body}</AlertDialog.Description>}
            </div>
            <ModalActions>
              <span className="flex-1" />
              <button type="button" className="btn" onClick={() => reply(false)}>
                {question?.no ?? "Cancel"}
              </button>
              <button type="button" className={`btn ${question?.danger ? "btn-danger-solid" : "btn-primary"}`} onClick={() => reply(true)}>
                {question?.yes}
              </button>
            </ModalActions>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

/* =========================================================
   Hints
   ========================================================= */

/** Around the app: hints wait a moment, then follow quickly from one button to the next. */
export const Hints = ({ children }: { children: ReactNode }) => (
  <Tooltip.Provider delay={450} closeDelay={60}>
    {children}
  </Tooltip.Provider>
);

/** A few words about the button inside, when it is pointed at or reached with the keyboard. */
export function Hint({ text, side = "top", children }: { text: string; side?: "top" | "bottom" | "left" | "right"; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner className="layer is-hint" side={side} sideOffset={7}>
          <Tooltip.Popup className="hint">{text}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/* =========================================================
   Something that scrolls
   ========================================================= */

/** `className` sizes the box; `inside` lays out what is in it. The scrollbar floats over it. */
export function Scroll({ className = "", inside = "", children }: { className?: string; inside?: string; children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bars = OverlayScrollbars({ target: host.current!, elements: { viewport: view.current!, content: false } }, SCROLLBARS);
    return () => bars.destroy();
  }, []);

  return (
    <div ref={host} className={`scroll-host ${className}`}>
      {/* The library clears the padding of what scrolls, so the layout is one box further in. */}
      <div ref={view} className="scroll-view">
        <div className={inside}>{children}</div>
      </div>
    </div>
  );
}
