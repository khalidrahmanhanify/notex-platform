import { modifier } from "./shortcuts.ts";
import "katex/dist/katex.min.css";
import "@notex/design-tokens/prose.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, toBase64, type Overview, type Subject } from "./api.ts";
import { SubjectFiles, SubjectVideos } from "./content.tsx";
import { RichEditor, type RichEditorHandle } from "./editor/RichEditor.tsx";
import { prettyDay } from "./dates.ts";
import { places } from "./fold.ts";
import { clearFound, showFound, type Find } from "./found.ts";
import { Line } from "./icons.tsx";
import { ask, Choose, DateField, Field, Hint, NumberBox, Scroll } from "./ui.tsx";

type NoteSummary = Overview["resources"][number];

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const today = () => {
  const now = new Date();
  const pad = (number: number) => String(number).padStart(2, "0");

  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** Asked before leaving a note whose changes aren't saved. */
export const LEAVE_NOTE = {
  title: "Leave without saving?",
  body: "This note has changes that haven't been saved. What you typed is kept on this computer and offered back next time.",
  yes: "Leave",
  no: "Keep writing",
};

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "fa", label: "Dari", note: "right to left" },
  { value: "ps", label: "Pashto", note: "right to left" },
];

const NOTE_STATUS = [
  { value: "published", label: "Published" },
  { value: "draft", label: "Draft", note: "not on the site" },
  { value: "archived", label: "Archived", note: "not on the site" },
];

/* =========================================================
   A subject's notes
   ========================================================= */

export type Tab = "notes" | "files" | "videos";

export function Notes({
  library,
  subjectId,
  tab,
  onTab,
  pointed,
  onSubject,
  onOpen,
  reload,
  say,
}: {
  library: Overview;
  subjectId: string;
  tab: Tab;
  onTab(tab: Tab): void;
  /** A file or video a search found: its row is brought into view and lit for a moment. */
  pointed: { id: string } | null;
  onSubject(id: string): void;
  onOpen(noteId: string | "new"): void;
  reload(): Promise<void>;
  say(text: string, bad?: boolean): void;
}) {
  useEffect(() => {
    const row = pointed && document.getElementById(`row-${pointed.id}`);
    if (!row) return;

    row.scrollIntoView({ block: "center" });
    row.classList.add("is-found");
    const timer = setTimeout(() => row.classList.remove("is-found"), 2400);
    return () => clearTimeout(timer);
  }, [pointed]);

  const subject = library.subjects.find((item) => item.id === subjectId) ?? library.subjects[0];

  if (!subject) {
    return (
      <>
        <Head title="Content" lede="Notes, slides and videos belong to a subject" />
        <p className="empty">Create a subject first</p>
      </>
    );
  }

  const notes = library.resources
    .filter((note) => note.subjectId === subject.id)
    .sort((a, b) => a.order - b.order);

  return (
    <>
      <Head title="Content" lede="Choose a subject, then manage its notes, slides and videos">
        {tab === "notes" && (
          <button type="button" className="btn btn-primary" onClick={() => onOpen("new")}>
            <Line name="plus" className="size-4" />
            New note
          </button>
        )}
      </Head>

      <Field label="Subject" className="mb-5 max-w-md">
        {(id) => (
          <Choose
            labelledBy={id}
            value={subject.id}
            onChange={onSubject}
            groups={[...library.semesters]
              .reverse()
              .map((semester) => ({
                label: semester.name,
                choices: library.subjects
                  .filter((item) => item.semesterId === semester.id)
                  .map((item) => ({ value: item.id, label: item.name, note: plural(item.notes, "note") })),
              }))
              .filter((group) => group.choices.length > 0)}
          />
        )}
      </Field>

      <div className="tabs mb-5" role="tablist" aria-label="Kind of content">
        {(
          [
            ["notes", "Notes", notes.length],
            ["files", "Slides & files", subject.files.length],
            ["videos", "Videos", subject.videos.length],
          ] as const
        ).map(([key, label, count]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => onTab(key)}>
            {label}
            <span className="count">{count}</span>
          </button>
        ))}
      </div>

      {tab === "files" && <SubjectFiles key={subject.id} library={library} subject={subject} reload={reload} say={say} />}
      {tab === "videos" && <SubjectVideos key={subject.id} library={library} subject={subject} reload={reload} say={say} />}

      {tab !== "notes" ? null : notes.length === 0 ? (
        <div className="empty">
          <p className="mb-4">{subject.name} has no notes yet</p>
          <button type="button" className="btn btn-primary" onClick={() => onOpen("new")}>
            Write the first note
          </button>
        </div>
      ) : (
        <ul className="rows">
          {notes.map((note) => (
            <li key={note.id}>
              <button type="button" className="row w-full cursor-pointer text-start hover:bg-surface-2" onClick={() => onOpen(note.id)}>
                <span className="lecture">{note.lectureLabel}</span>
                <span className="min-w-0 flex-1 truncate text-body font-medium" dir="auto">
                  {note.title}
                </span>
                {note.status !== "published" && <span className="badge">{note.status === "draft" ? "Draft" : "Archived"}</span>}
                <time className="flex-none text-meta text-fg-3 tabular-nums">{prettyDay(note.lectureDate)}</time>
                <Line name="edit" className="size-4 text-fg-3" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {tab === "notes" && <p className="mt-3 text-meta text-fg-3">{plural(notes.length, "note")}, in the order the site lists them.</p>}
    </>
  );
}

function Head({ title, lede, children }: { title: string; lede: string; children?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4 pt-10 pb-8">
      <div>
        <h1 className="page-title">{title}</h1>
        <p className="page-lede">{lede}</p>
      </div>
      <div className="flex gap-2">{children}</div>
    </header>
  );
}

/* =========================================================
   The editor
   ========================================================= */

/** As it will look (the rich editor), or the Markdown itself. */
type Mode = "rich" | "markdown";

interface Form {
  title: string;
  description: string;
  lectureLabel: string;
  lectureDate: string;
  order: string;
  language: string;
  status: string;
  body: string;
}

const TOOLS: [label: string, title: string, run: (edit: ReturnType<typeof editing>) => void][] = [
  ["B", `Bold (${modifier}+B)`, (edit) => edit.wrap("**", "**", "bold text")],
  ["I", `Italic (${modifier}+I)`, (edit) => edit.wrap("*", "*", "italic text")],
  ["H2", "Heading", (edit) => edit.prefix("## ")],
  ["H3", "Smaller heading", (edit) => edit.prefix("### ")],
  ["• List", "Bulleted list", (edit) => edit.prefix("- ")],
  ["1. List", "Numbered list", (edit) => edit.prefix("1. ")],
  ["☐ Task", "Task list", (edit) => edit.prefix("- [ ] ")],
  ["Quote", "Quote", (edit) => edit.prefix("> ")],
  ["Code", "Code block", (edit) => edit.block("```js\n", "\n```", "code")],
  ["Link", "Link", (edit) => edit.wrap("[", "](https://)", "link text")],
  ["Table", "Table", (edit) => edit.block("| Column | Column |\n| ------ | ------ |\n| ", " | Cell |", "Cell")],
  ["Math", "Formula", (edit) => edit.block("$$\n", "\n$$", "x^2 + y^2 = z^2")],
];

/** Edits to the text box that keep the browser's own undo working. */
function editing(area: HTMLTextAreaElement) {
  const insert = (text: string, from?: number, to?: number) => {
    area.focus();

    // Old, but it is what keeps Ctrl+Z working after an insert.
    if (!document.execCommand("insertText", false, text)) {
      area.setRangeText(text, area.selectionStart, area.selectionEnd, "end");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    }

    if (from != null && to != null) area.setSelectionRange(from, to);
  };

  return {
    insert,
    wrap(before: string, after: string, placeholder: string) {
      const start = area.selectionStart;
      const chosen = area.value.slice(start, area.selectionEnd) || placeholder;

      insert(before + chosen + after, start + before.length, start + before.length + chosen.length);
    },
    prefix(mark: string) {
      const start = area.value.lastIndexOf("\n", area.selectionStart - 1) + 1;
      const lines = area.value.slice(start, area.selectionEnd).split("\n");

      area.setSelectionRange(start, area.selectionEnd);
      insert(lines.map((line) => mark + line).join("\n"));
    },
    block(before: string, after: string, placeholder: string) {
      const start = area.selectionStart;
      const chosen = area.value.slice(start, area.selectionEnd) || placeholder;
      const lead = start > 0 && area.value[start - 1] !== "\n" ? "\n\n" : "";
      const from = start + lead.length + before.length;

      insert(`${lead}${before}${chosen}${after}\n`, from, from + chosen.length);
    },
  };
}

/* What is typed is kept on this computer as it goes, outside the library,
   so a crash or a closed window doesn't lose it. */
const draftKey = (subjectId: string, noteId: string) => `notex-studio:draft:${subjectId}:${noteId}`;

const readDraft = (key: string): Form | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};

export function NoteEditor({
  library,
  subject,
  noteId,
  reload,
  say,
  onClose,
  onDirty,
  find,
}: {
  library: Overview;
  subject: Subject;
  noteId: string | "new";
  reload(): Promise<void>;
  say(text: string, bad?: boolean): void;
  onClose(): void;
  /** Tells the app whether leaving now would lose something. */
  onDirty(dirty: boolean): void;
  /** What a search found in this note: it opens there. A new object each time, so searching again goes there again. */
  find: Find | null;
}) {
  const creating = noteId === "new";
  const key = draftKey(subject.id, noteId);

  const [id, setId] = useState<string | null>(creating ? null : noteId);
  const [form, setForm] = useState<Form | null>(null);
  const [saved, setSaved] = useState<Form | null>(null);
  const [modified, setModified] = useState<number | undefined>();
  const [recovered, setRecovered] = useState<Form | null>(null);
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem("notex-studio:editor") === "markdown" ? "markdown" : "rich"));
  const [details, setDetails] = useState(creating);
  const [saving, setSaving] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const picture = useRef<HTMLInputElement>(null);
  const rich = useRef<RichEditorHandle>(null);
  /** Changes when the text is replaced from outside (a recovered draft), so the rich editor loads it. */
  const [revision, setRevision] = useState(0);

  const dirty = Boolean(form && saved && JSON.stringify(form) !== JSON.stringify(saved));

  /* ---------- Opening ---------- */

  useEffect(() => {
    const draft = readDraft(key);

    if (creating) {
      const notes = library.resources.filter((note) => note.subjectId === subject.id);
      const numbers = notes.map((note) => Number(/\d+/.exec(note.lectureLabel)?.[0] ?? 0));

      const start: Form = {
        title: "",
        description: "",
        lectureLabel: `Lecture ${Math.max(0, ...numbers) + 1}`,
        lectureDate: today(),
        order: String(Math.max(0, ...notes.map((note) => note.order)) + 1),
        language: "en",
        status: "published",
        body: "",
      };

      setForm(start);
      setSaved(start);
      if (draft && JSON.stringify(draft) !== JSON.stringify(start)) setRecovered(draft);
      return;
    }

    api
      .readNote(noteId)
      .then((note) => {
        const loaded: Form = {
          title: note.data.title,
          description: note.data.description,
          lectureLabel: note.data.lectureLabel,
          lectureDate: note.data.lectureDate,
          order: String(note.data.order),
          language: note.data.language,
          status: note.data.status,
          body: note.body,
        };

        setForm(loaded);
        setSaved(loaded);
        setModified(note.modified);
        if (draft && JSON.stringify(draft) !== JSON.stringify(loaded)) setRecovered(draft);
      })
      .catch((error) => {
        say((error as Error).message, true);
        onClose();
      });
    // Once, when the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- Opening at what a search found ---------- */

  const page = useRef<HTMLDivElement>(null);
  const loaded = Boolean(form);

  useEffect(() => {
    if (!find || !loaded) return;

    if (mode === "markdown") {
      const text = area.current;
      const from = text ? places(text.value.toLowerCase(), find.text.toLowerCase())[find.nth] : undefined;
      if (!text || from === undefined) return;

      text.focus();
      text.setSelectionRange(from, from + find.text.length);
      text.scrollTop = (from / text.value.length) * text.scrollHeight - text.clientHeight / 2;
      return;
    }

    // The editor draws the note just after it opens.
    let tries = 0;
    const timer = setInterval(() => {
      const note = page.current?.querySelector<HTMLElement>(".ProseMirror");
      if ((note?.textContent && showFound(note, find)) || ++tries > 20) clearInterval(timer);
    }, 60);

    return () => {
      clearInterval(timer);
      clearFound();
    };
    // Not when the view is switched: only when it opens, or something else is searched for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [find, loaded]);

  /* ---------- Keeping what's typed ---------- */

  useEffect(() => {
    onDirty(dirty);

    if (!form || !dirty) return;

    const timer = setTimeout(() => localStorage.setItem(key, JSON.stringify(form)), 600);
    return () => clearTimeout(timer);
  }, [form, dirty, key, onDirty]);

  useEffect(() => () => onDirty(false), [onDirty]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault();
    };

    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (changes: Partial<Form>) => setForm((current) => (current ? { ...current, ...changes } : current));

  /* ---------- Saving ---------- */

  const save = useCallback(
    async (overwrite = false) => {
      if (!form || saving) return;

      setSaving(true);

      const current = { ...form, body: mode === "rich" && rich.current ? rich.current.markdown() : form.body };

      try {
        const result = await api.saveNote({
          ...current,
          id: id ?? undefined,
          subjectId: subject.id,
          order: form.order === "" ? null : Number(form.order),
          modified,
          overwrite,
        });

        setId(result.id);
        setModified(result.modified);
        setForm(current);
        setSaved(current);
        localStorage.removeItem(key);
        await reload();
        say("Note saved");
      } catch (error) {
        const message = (error as Error).message;

        if (message.startsWith("CONFLICT")) {
          // Someone (or something) changed the file: ask before replacing it.
          const replace = await ask({
            title: "Replace the newer version?",
            body: "This note's file was changed outside Studio since you opened it. Saving replaces those changes. Cancel keeps both: your text stays here, unsaved.",
            yes: "Replace it",
            danger: true,
          });
          if (replace) {
            setSaving(false);
            return save(true);
          }
        } else {
          say(message, true);
        }
      } finally {
        setSaving(false);
      }
    },
    [form, id, key, mode, modified, reload, say, saving, subject.id],
  );

  // Ctrl+S saves from anywhere in the window while a note is open.
  const saveNow = useRef(save);
  saveNow.current = save;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      saveNow.current();
    };

    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  async function remove() {
    if (!id) return;
    if (!(await ask({ title: "Delete this note?", body: "It is moved to the library's trash, not erased.", yes: "Delete", danger: true }))) return;

    try {
      await api.deleteNote(id);
      localStorage.removeItem(key);
      onDirty(false);
      await reload();
      say("Note moved to the trash");
      onClose();
    } catch (error) {
      say((error as Error).message, true);
    }
  }

  async function addPicture(file: File | undefined) {
    if (!file || !area.current) return;

    try {
      const { markdownPath } = await api.importNoteImage(subject.id, file.name, await toBase64(file));
      const name = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");

      editing(area.current).block("![", `](${markdownPath})`, name);
    } catch (error) {
      say((error as Error).message, true);
    }
  }

  const close = async () => {
    if (dirty && !(await ask(LEAVE_NOTE))) return;
    onClose();
  };

  /* ---------- Drawing ---------- */

  if (!form) return <div className="grid h-full place-items-center text-fg-3">Opening the note…</div>;

  const words = form.body.split(/\s+/).filter(Boolean).length;
  const rtl = form.language !== "en";

  const chooseMode = (next: Mode) => {
    setMode(next);
    localStorage.setItem("notex-studio:editor", next);
  };

  return (
    <div
      className="flex h-full flex-col"
      onKeyDown={(event) => {
        if (!(event.ctrlKey || event.metaKey)) return;

        const key = event.key.toLowerCase();

        if (area.current && document.activeElement === area.current && (key === "b" || key === "i")) {
          event.preventDefault();
          editing(area.current).wrap(key === "b" ? "**" : "*", key === "b" ? "**" : "*", key === "b" ? "bold text" : "italic text");
        }
      }}
    >
      {/* The bar: where you are, and saving */}
      <header className="flex flex-none items-center gap-3 border-b border-line px-5 py-3">
        <button type="button" className="btn min-h-9 px-3" onClick={close}>
          <Line name="up" className="size-4 -rotate-90" />
          {subject.name}
        </button>

        {mode === "markdown" ? (
          <input
            className="min-w-0 flex-1 bg-transparent text-lg font-semibold outline-none placeholder:font-normal placeholder:text-fg-3"
            placeholder="Note title"
            dir="auto"
            autoFocus={creating}
            value={form.title}
            onChange={(event) => set({ title: event.target.value })}
          />
        ) : (
          <span className="flex-1" />
        )}

        <span className={`flex-none text-meta ${dirty ? "font-medium text-fg" : "text-fg-3"}`}>
          {dirty ? "Unsaved changes" : id ? "Saved" : "Not saved yet"}
        </span>
        {id && (
          <Hint text="Delete note" side="bottom">
            <button type="button" className="icon-btn size-9" onClick={remove} aria-label="Delete note">
              <Line name="trash" />
            </button>
          </Hint>
        )}
        <button type="button" className="btn btn-primary min-h-9" onClick={() => save()} disabled={saving || (!dirty && Boolean(id))}>
          Save
        </button>
      </header>

      {recovered && (
        <div className="flex flex-none flex-wrap items-center gap-3 border-b border-line bg-surface-2 px-5 py-3 text-sm">
          <span className="flex-1">Studio kept changes to this note that were never saved.</span>
          <button
            type="button"
            className="btn min-h-8 px-3"
            onClick={() => {
              setForm(recovered);
              setRevision((current) => current + 1);
              setRecovered(null);
            }}
          >
            Bring them back
          </button>
          <button
            type="button"
            className="btn min-h-8 px-3"
            onClick={() => {
              localStorage.removeItem(key);
              setRecovered(null);
            }}
          >
            Discard
          </button>
        </div>
      )}

      {/* Details: tucked away unless wanted */}
      <div className="flex-none border-b border-line px-5">
        <button type="button" className="flex w-full items-center gap-2 py-3 text-sm font-medium text-fg-2" aria-expanded={details} onClick={() => setDetails(!details)}>
          <Line name={details ? "up" : "down"} className="size-4" />
          Details
          <span className="font-normal text-fg-3">
            {form.lectureLabel} · {form.lectureDate ? prettyDay(form.lectureDate) : "no date"}
            {form.status !== "published" ? ` · ${form.status}` : ""}
          </span>
        </button>

        {details && (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3 pb-4">
            <label className="field">
              <span>Lecture</span>
              <input className="input" value={form.lectureLabel} onChange={(event) => set({ lectureLabel: event.target.value })} />
            </label>
            <Field label="Date">{(id) => <DateField labelledBy={id} value={form.lectureDate} onChange={(lectureDate) => set({ lectureDate })} />}</Field>
            <Field label="Position in list">
              {(id) => <NumberBox labelledBy={id} value={form.order === "" ? null : Number(form.order)} onChange={(order) => set({ order: order === null ? "" : String(order) })} />}
            </Field>
            <Field label="Language">{(id) => <Choose labelledBy={id} value={form.language} choices={LANGUAGES} onChange={(language) => set({ language })} />}</Field>
            <Field label="Status">{(id) => <Choose labelledBy={id} value={form.status} choices={NOTE_STATUS} onChange={(status) => set({ status })} />}</Field>
            <label className="field col-span-full">
              <span>Description</span>
              <input className="input" dir="auto" placeholder="One or two sentences, shown in lists and search" value={form.description} onChange={(event) => set({ description: event.target.value })} />
            </label>
          </div>
        )}
      </div>

      {/* How the note is written: as it will look, or as Markdown */}
      <div className="flex flex-none flex-wrap items-center gap-1 border-b border-line bg-surface px-4 py-1.5">
        {mode === "markdown" ? (
          <>
            {TOOLS.map(([label, title, run]) => (
              <Hint key={label} text={title} side="bottom">
                <button
                  type="button"
                  aria-label={title}
                  onClick={() => area.current && run(editing(area.current))}
                  className="rounded-md px-2 py-1.5 text-meta font-medium text-fg-2 hover:bg-surface-2 hover:text-fg"
                >
                  {label}
                </button>
              </Hint>
            ))}
            <input ref={picture} type="file" accept="image/*" hidden onChange={(event) => { addPicture(event.target.files?.[0]); event.target.value = ""; }} />
            <button type="button" onClick={() => picture.current?.click()} className="rounded-md px-2 py-1.5 text-meta font-medium text-fg-2 hover:bg-surface-2 hover:text-fg">
              Picture
            </button>
          </>
        ) : (
          <span className="px-2 text-meta text-fg-3">
            Type <kbd>/</kbd> for headings, lists, tables, callouts, formulas and pictures. Select text to format it.
          </span>
        )}

        <span className="flex-1" />

        <div className="flex rounded-lg border border-line p-0.5" role="group" aria-label="How to write">
          {(
            [
              ["rich", "As it looks"],
              ["markdown", "Markdown"],
            ] as const
          ).map(([item, label]) => (
            <button
              key={item}
              type="button"
              aria-pressed={mode === item}
              onClick={() => chooseMode(item)}
              className="rounded-md px-3 py-1 text-meta font-medium text-fg-2 aria-pressed:bg-surface-2 aria-pressed:text-fg"
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === "rich" ? (
        <Scroll className="flex-1 bg-surface">
          <div ref={page} className="mx-auto max-w-[760px] px-8 pt-10">
            <textarea
              className="page-title mb-6 block w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-fg-3"
              rows={1}
              placeholder="Note title"
              dir="auto"
              aria-label="Note title"
              autoFocus={creating}
              value={form.title}
              ref={(field) => {
                // As tall as the title, however many lines it takes.
                if (field) {
                  field.style.height = "auto";
                  field.style.height = `${field.scrollHeight}px`;
                }
              }}
              onChange={(event) => set({ title: event.target.value.replace(/\n/g, " ") })}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
            />
            <RichEditor
              key={revision}
              ref={rich}
              initial={form.body}
              rtl={rtl}
              lang={form.language}
              subjectId={subject.id}
              onChange={(body) => set({ body })}
              onError={(message) => say(message, true)}
            />
          </div>
        </Scroll>
      ) : (
        <textarea
          ref={area}
          dir={rtl ? "rtl" : "ltr"}
          spellCheck
          aria-label="Note content"
          placeholder="Write the note in Markdown…"
          value={form.body}
          onChange={(event) => set({ body: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === "Tab" && !event.shiftKey && !event.ctrlKey && !event.altKey && area.current) {
              event.preventDefault();
              editing(area.current).insert("  ");
            }
          }}
          className="min-h-0 w-full flex-1 resize-none bg-bg p-6 font-mono text-sm leading-[1.7] outline-none"
        />
      )}

      <footer className="flex flex-none items-center gap-4 border-t border-line px-5 py-1.5 text-xs text-fg-3">
        <span>{plural(words, "word")}</span>
        <span>About {Math.max(1, Math.round(words / 200))} min to read</span>
        <span className="flex-1" />
        <span><kbd>{modifier}</kbd> <kbd>S</kbd> saves</span>
      </footer>
    </div>
  );
}
