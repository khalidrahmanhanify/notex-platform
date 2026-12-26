import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, isDesktop, type Overview, type PublishStatus, type Semester, type Subject } from "./api.ts";
import { Line, Logo, pulseLogo, setLogoWorking, StudioWordmark, SubjectIcon } from "./icons.tsx";
import { NoteEditor, Notes } from "./notes.tsx";
import { ColourPicker, CoverPicker, IconPicker } from "./pickers.tsx";

type Page = "dashboard" | "semesters" | "subjects" | "notes";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const megabytes = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;

const STATUS: Record<string, string> = {
  upcoming: "Upcoming",
  active: "Current",
  completed: "Completed",
};

const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

/* =========================================================
   Small pieces
   ========================================================= */

/** A dialog that holds a form. Closing it any way calls `onClose`. */
function Modal({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current!;

    if (!dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog my-auto"
      style={{ width: `min(100% - 32px, ${wide ? 760 : 460}px)`, maxHeight: "calc(100vh - 48px)" }}
      onClose={onClose}
      onClick={(event) => event.target === ref.current && ref.current?.close()}
    >
      <div className="flex max-h-[calc(100vh-48px)] flex-col">
        <h2 className="flex-none px-6 pt-5 text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

function ModalActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-none items-center gap-2 border-t border-line bg-surface-2 px-6 py-3">{children}</div>;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

function PageHead({ title, lede, children }: { title: string; lede: string; children?: ReactNode }) {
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

function MoveButtons({ first, last, onMove }: { first: boolean; last: boolean; onMove(direction: "up" | "down"): void }) {
  return (
    <>
      <button type="button" className="icon-btn size-9" disabled={first} title="Move up" aria-label="Move up" onClick={() => onMove("up")}>
        <Line name="up" />
      </button>
      <button type="button" className="icon-btn size-9" disabled={last} title="Move down" aria-label="Move down" onClick={() => onMove("down")}>
        <Line name="down" />
      </button>
    </>
  );
}

/* =========================================================
   The app
   ========================================================= */

export function App() {
  const [workspace, setWorkspace] = useState<{ path: string | null; name: string | null } | null>(null);
  const [library, setLibrary] = useState<Overview | null>(null);
  const [page, setPageNow] = useState<Page>("dashboard");
  /** The subject whose notes are being looked at, and the note open in the editor. */
  const [notesSubject, setNotesSubject] = useState("");
  const [openNote, setOpenNote] = useState<string | null>(null);
  const unsavedNote = useRef(false);
  const setDirty = useCallback((dirty: boolean) => {
    unsavedNote.current = dirty;
  }, []);

  /** Goes to a section, unless that would lose a note that isn't saved. */
  const setPage = (next: Page) => {
    const leave =
      "This note has changes that haven't been saved.\n\nLeave anyway? What you typed is kept on this computer and offered back next time.";

    if (openNote && unsavedNote.current && !confirm(leave)) return;

    setOpenNote(null);
    setPageNow(next);
  };
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const [editing, setEditing] = useState<
    | { kind: "semester"; semester?: Semester }
    | { kind: "subject"; subject?: Subject; semesterId: string }
    | null
  >(null);

  const say = useCallback((text: string, bad = false) => {
    setToast({ text, bad });
    setTimeout(() => setToast((current) => (current?.text === text ? null : current)), bad ? 6000 : 2600);
  }, []);

  const reload = useCallback(async () => {
    try {
      setLibrary(await api.overview());
    } catch (error) {
      say((error as Error).message, true);
    }
  }, [say]);

  /** Does something that changes the library, then reads it again. */
  const act = useCallback(
    async (work: () => Promise<unknown>, done?: string) => {
      try {
        await work();
        await reload();
        if (done) say(done);
        return true;
      } catch (error) {
        say((error as Error).message, true);
        return false;
      }
    },
    [reload, say],
  );

  useEffect(() => {
    api.workspace().then((current) => {
      setWorkspace(current);
      if (current.path) reload();
    });
  }, [reload]);

  // An address like #note/<semester>/<subject>/<note id> opens straight into
  // that note: how the app is started on one for testing.
  useEffect(() => {
    const [kind, semester, subject, note] = location.hash.slice(1).split("/");

    if (kind === "note" && semester && subject && note) {
      setNotesSubject(semester + "/" + subject);
      setOpenNote(note);
      setPageNow("notes");
    }
  }, []);

  async function chooseWorkspace() {
    const result = await api.chooseWorkspace();

    if (!result.chosen) return;
    if (!result.valid) return say(result.reason, true);

    setWorkspace(await api.workspace());
    setLibrary(null);
    await reload();
  }

  const toggleTheme = () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";

    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
  };

  if (!workspace) return null;

  if (!workspace.path) return <Welcome onChoose={chooseWorkspace} toast={toast} />;

  if (!library) {
    return <div className="grid h-full place-items-center text-fg-3">Opening your library…</div>;
  }

  const nav: { key: Page; label: string; icon: "home" | "layers" | "book" | "edit"; count?: number }[] = [
    { key: "dashboard", label: "Dashboard", icon: "home" },
    { key: "semesters", label: "Semesters", icon: "layers", count: library.semesters.length },
    { key: "subjects", label: "Subjects", icon: "book", count: library.subjects.length },
    { key: "notes", label: "Content", icon: "edit", count: library.notes },
  ];

  const notesFor =
    library.subjects.find((subject) => subject.id === notesSubject) ??
    library.subjects.find((subject) => subject.semesterId === library.semesters.find((semester) => semester.status === "active")?.id) ??
    library.subjects[0];

  const openSubjectNotes = (subjectId: string) => {
    setNotesSubject(subjectId);
    setOpenNote(null);
    setPageNow("notes");
  };

  return (
    <div className="grid h-full grid-cols-[232px_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col border-r border-line bg-surface">
        <div className="flex items-center px-4 pt-5 pb-4 text-fg">
          <StudioWordmark height={40} motion={{ intro: true }} />
        </div>

        <nav className="flex-1 space-y-0.5 px-3" aria-label="Sections">
          {nav.map((item) => (
            <button
              key={item.key}
              type="button"
              className="nav-item"
              aria-current={page === item.key ? "page" : undefined}
              onClick={() => setPage(item.key)}
            >
              <Line name={item.icon} />
              <span className="flex-1">{item.label}</span>
              {item.count != null && <span className="count">{item.count}</span>}
            </button>
          ))}
        </nav>

        <PublishPanel />

        <div className="space-y-2 border-t border-line p-3">
          <div className="flex items-center gap-2 px-1 text-meta text-fg-3" title={library.root}>
            <Line name="folder" className="size-4" />
            <span className="truncate">{library.name}</span>
          </div>
          <div className="flex gap-2">
            {isDesktop && (
              <button type="button" className="btn min-h-9 flex-1 px-3 text-meta" onClick={chooseWorkspace}>
                Change library
              </button>
            )}
            <button type="button" className="icon-btn size-9" onClick={toggleTheme} title="Switch theme" aria-label="Switch between light and dark theme">
              <Line name="sun" className="theme-sun" />
              <Line name="moon" className="theme-moon" />
            </button>
          </div>
        </div>
      </aside>

      <main className="min-h-0 overflow-y-auto">
        {page === "notes" && openNote && notesFor ? (
          <NoteEditor
            key={notesFor.id + openNote}
            library={library}
            subject={notesFor}
            noteId={openNote}
            reload={reload}
            say={say}
            onDirty={setDirty}
            onClose={() => setOpenNote(null)}
          />
        ) : (
        <div className="wrap pb-20">
          {page === "dashboard" && (
            <Dashboard
              library={library}
              go={setPage}
              newSemester={() => setEditing({ kind: "semester" })}
              newSubject={(semesterId) => setEditing({ kind: "subject", semesterId })}
            />
          )}
          {page === "semesters" && (
            <Semesters
              library={library}
              onNew={() => setEditing({ kind: "semester" })}
              onEdit={(semester) => setEditing({ kind: "semester", semester })}
              onMove={(id, direction) => act(() => api.move("semester", id, direction))}
            />
          )}
          {page === "subjects" && (
            <Subjects
              library={library}
              onNew={(semesterId) => setEditing({ kind: "subject", semesterId })}
              onEdit={(subject) => setEditing({ kind: "subject", subject, semesterId: subject.semesterId })}
              onMove={(id, direction) => act(() => api.move("subject", id, direction))}
              onNotes={openSubjectNotes}
            />
          )}
          {page === "notes" && (
            <Notes library={library} subjectId={notesFor?.id ?? ""} onSubject={setNotesSubject} onOpen={setOpenNote} reload={reload} say={say} />
          )}
        </div>
        )}
      </main>

      {editing?.kind === "semester" && (
        <SemesterEditor
          library={library}
          semester={editing.semester}
          onClose={() => setEditing(null)}
          onSave={(input) => act(() => api.saveSemester(input), "Semester saved")}
          onDelete={(id) => act(() => api.deleteSemester(id), "Semester deleted")}
        />
      )}

      {editing?.kind === "subject" && (
        <SubjectEditor
          library={library}
          subject={editing.subject}
          semesterId={editing.semesterId}
          reload={reload}
          say={say}
          onClose={() => setEditing(null)}
          onSave={(input) => act(() => api.saveSubject(input), "Subject saved")}
          onDelete={(id) => act(() => api.deleteSubject(id), "Subject moved to the trash")}
        />
      )}

      {toast && <Toast {...toast} />}
    </div>
  );
}

/* =========================================================
   Publishing: is the website up to date?
   Every change goes to GitHub a few seconds after it is made
   (see electron/services/publish.ts); Netlify then rebuilds
   the site. This says where that stands, and offers to send
   now or to stop sending by itself.
   ========================================================= */

const since = (iso: string | null, now: number) => {
  if (!iso) return "";
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

function PublishPanel() {
  const [status, setStatus] = useState<PublishStatus | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;

    const look = (fresh = false) =>
      api
        .publishStatus(fresh)
        .then((next) => alive && setStatus(next))
        .catch(() => {});

    look(true);

    const timer = setInterval(() => {
      look();
      setNow(Date.now());
    }, 2500);

    // Coming back to the window: something may have changed outside Studio.
    const onFocus = () => look(true);
    addEventListener("focus", onFocus);

    return () => {
      alive = false;
      clearInterval(timer);
      removeEventListener("focus", onFocus);
    };
  }, []);

  // The app's name in the sidebar shows it too: busy while publishing, one
  // pulse when it lands. `lastPublished` changes only when a publish
  // succeeds, so a quick one between two looks still counts, and a failed
  // one never does.
  const phase = status?.phase;
  const landed = status?.lastPublished;
  const seen = useRef<string | null | undefined>(undefined);

  useEffect(() => setLogoWorking(phase === "publishing"), [phase]);
  useEffect(() => {
    if (landed === undefined) return;
    if (seen.current !== undefined && landed && landed !== seen.current) pulseLogo();
    seen.current = landed;
  }, [landed]);

  if (!status) return null;

  const changes = `${status.pending} change${status.pending === 1 ? "" : "s"}`;

  const [tone, headline] = ((): ["ok" | "busy" | "quiet" | "bad", string] => {
    switch (status.phase) {
      case "checking":
        return ["quiet", "Checking…"];
      case "unavailable":
        return ["quiet", "Not linked to GitHub"];
      case "idle":
        return ["ok", status.lastPublished ? `Published ${since(status.lastPublished, now)}` : "Website is up to date"];
      case "pending":
        return ["quiet", `${changes} not published`];
      case "waiting":
        return ["busy", "Publishing in a moment…"];
      case "publishing":
        return ["busy", "Publishing…"];
      case "failed":
        return ["bad", `${changes} not published yet`];
    }
  })();

  const dot = { ok: "bg-success", busy: "bg-primary", quiet: "bg-line-strong", bad: "bg-danger" }[tone];
  const canPublish =
    status.phase !== "unavailable" && status.phase !== "publishing" && status.phase !== "checking" && status.pending > 0;

  const run = async (work: () => Promise<PublishStatus>) => {
    try {
      setStatus(await work());
    } catch {
      // The next look shows where things stand.
    }
  };

  return (
    <section className="space-y-2 border-t border-line p-3" aria-label="Publishing">
      <div className="flex items-start gap-2 px-1">
        <span className={`mt-[7px] size-2 flex-none rounded-full ${dot}`} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-meta font-medium text-fg" role="status">
            {headline}
          </p>
          {status.message && (
            <p className={`mt-0.5 text-xs leading-snug ${tone === "bad" ? "text-danger" : "text-fg-3"}`}>{status.message}</p>
          )}
          {status.phase === "idle" && status.lastPublished && (
            <p className="mt-0.5 text-xs leading-snug text-fg-3">The website updates a few minutes later.</p>
          )}
        </div>
      </div>

      {status.phase !== "unavailable" && (
        <>
          <button
            type="button"
            className="btn min-h-9 w-full px-3 text-meta"
            disabled={!canPublish}
            onClick={() => run(api.publishNow)}
          >
            <Line name="cloud" className="size-4" />
            Publish now
          </button>

          <label className="flex cursor-pointer items-center gap-2 px-1 text-meta text-fg-2">
            <input
              type="checkbox"
              className="size-4 accent-(--primary)"
              checked={status.auto}
              onChange={(event) => run(() => api.setAutoPublish(event.target.checked))}
            />
            Publish changes automatically
          </label>
        </>
      )}
    </section>
  );
}

function Toast({ text, bad }: { text: string; bad: boolean }) {
  return (
    <div
      role="status"
      className={`fixed right-6 bottom-6 z-[100] max-w-sm rounded-lg px-4 py-3 text-sm font-medium shadow-lg ${bad ? "bg-danger text-white" : "bg-fg text-bg"}`}
    >
      {text}
    </div>
  );
}

/* =========================================================
   First launch: choose the library
   ========================================================= */

function Welcome({ onChoose, toast }: { onChoose(): void; toast: { text: string; bad: boolean } | null }) {
  return (
    <div className="grid h-full place-items-center p-8">
      <div className="max-w-md text-center">
        <div className="mb-5 flex justify-center">
          <Logo size={72} motion={{ intro: true }} />
        </div>
        <h1 className="page-title">Choose your library</h1>
        <p className="mt-3 text-fg-2">
          Studio manages your NoteX library: the folder that holds your semesters, subjects and notes.
          Choose that folder to begin. Everything stays on this computer.
        </p>
        <button type="button" className="btn btn-primary mt-7 min-h-11 px-5" onClick={onChoose}>
          <Line name="folder" />
          Choose your library folder
        </button>
        <p className="mt-4 text-meta text-fg-3">It is the folder that has “content” and “assets” inside it.</p>
      </div>
      {toast && <Toast {...toast} />}
    </div>
  );
}

/* =========================================================
   Dashboard: where things stand, and what needs doing
   ========================================================= */

function Dashboard({
  library,
  go,
  newSemester,
  newSubject,
}: {
  library: Overview;
  go(page: Page): void;
  newSemester(): void;
  newSubject(semesterId: string): void;
}) {
  const current = library.semesters.find((semester) => semester.status === "active") ?? library.semesters.at(-1);
  const files = library.subjects.reduce((sum, subject) => sum + subject.files.length, 0);
  const videos = library.subjects.reduce((sum, subject) => sum + subject.videos.length, 0);

  const stats: [number | string, string][] = [
    [library.semesters.length, "Semesters"],
    [library.subjects.length, "Subjects"],
    [library.notes, "Notes"],
    [files, "Slides & files"],
    [videos, "Videos"],
    [megabytes(library.storage.documents + library.storage.images), "On disk"],
  ];

  const attention = library.problems.length + library.missing.length;

  return (
    <>
      <PageHead title="Dashboard" lede={current ? `${current.name} is the current semester` : "Start by creating your first semester"}>
        {current && (
          <button type="button" className="btn" onClick={() => newSubject(current.id)}>
            <Line name="plus" className="size-4" />
            New subject
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={newSemester}>
          <Line name="plus" className="size-4" />
          New semester
        </button>
      </PageHead>

      <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
        {stats.map(([value, label]) => (
          <li key={label} className="card p-4">
            <b className="block text-2xl leading-tight font-medium tabular-nums">{value}</b>
            <span className="text-meta text-fg-3">{label}</span>
          </li>
        ))}
      </ul>

      <section className="mt-10">
        <h2 className="section-title mb-4">Needs attention</h2>

        {attention === 0 ? (
          <p className="card flex items-center gap-3 p-4 text-fg-2">
            <span className="text-success">
              <Line name="check" />
            </span>
            Nothing. The library is valid and every listed file is present.
          </p>
        ) : (
          <ul className="rows">
            {library.problems.map((problem) => (
              <li key={problem.file + problem.message} className="row items-start">
                <span className="mt-0.5 text-danger">
                  <Line name="warning" />
                </span>
                <span className="min-w-0">
                  <b className="block font-medium">This stops the site from being published</b>
                  <span className="text-meta text-fg-3">
                    {problem.file}: {problem.message}
                  </span>
                </span>
              </li>
            ))}
            {library.missing.map((file) => (
              <li key={file.subject + file.path} className="row items-start">
                <span className="mt-0.5 text-fg-3">
                  <Line name="warning" />
                </span>
                <span className="min-w-0">
                  <b className="block font-medium">“{file.title}” is listed but its file isn't there</b>
                  <span className="text-meta text-fg-3">
                    {library.subjects.find((subject) => subject.id === file.subject)?.name ?? file.subject}. The site shows it as “Not uploaded yet”.
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="section-title mb-4">Go to</h2>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
          <button type="button" className="card cursor-pointer p-4 text-start" onClick={() => go("semesters")}>
            <b className="block font-medium">Semesters</b>
            <span className="text-meta text-fg-3">Add a semester, change its status or credits, reorder</span>
          </button>
          <button type="button" className="card cursor-pointer p-4 text-start" onClick={() => go("subjects")}>
            <b className="block font-medium">Subjects</b>
            <span className="text-meta text-fg-3">Add a subject, choose its icon, colour and cover</span>
          </button>
          <button type="button" className="card cursor-pointer p-4 text-start" onClick={() => go("notes")}>
            <b className="block font-medium">Content</b>
            <span className="text-meta text-fg-3">Write notes, add slides and files, add videos</span>
          </button>
        </div>
      </section>
    </>
  );
}

/* =========================================================
   Semesters
   ========================================================= */

function Semesters({
  library,
  onNew,
  onEdit,
  onMove,
}: {
  library: Overview;
  onNew(): void;
  onEdit(semester: Semester): void;
  onMove(id: string, direction: "up" | "down"): void;
}) {
  return (
    <>
      <PageHead title="Semesters" lede="In the order the site shows them">
        <button type="button" className="btn btn-primary" onClick={onNew}>
          <Line name="plus" className="size-4" />
          New semester
        </button>
      </PageHead>

      {library.semesters.length === 0 ? (
        <p className="empty">No semesters yet</p>
      ) : (
        <ul className="rows">
          {library.semesters.map((semester, at) => {
            const subjects = library.subjects.filter((subject) => subject.semesterId === semester.id);
            const notes = subjects.reduce((sum, subject) => sum + subject.notes, 0);

            return (
              <li key={semester.id} className="row">
                <span className="w-24 flex-none">
                  <span className={`badge ${semester.status === "active" ? "badge-primary" : ""}`}>{STATUS[semester.status]}</span>
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <b className="font-medium">{semester.name}</b>
                  <span className="text-meta text-fg-3 tabular-nums">
                    {plural(subjects.length, "subject")} · {plural(notes, "note")} · {semester.credits} credits
                  </span>
                </span>
                <MoveButtons first={at === 0} last={at === library.semesters.length - 1} onMove={(direction) => onMove(semester.id, direction)} />
                <button type="button" className="btn min-h-9" onClick={() => onEdit(semester)}>
                  <Line name="edit" className="size-4" />
                  Edit
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function SemesterEditor({
  library,
  semester,
  onClose,
  onSave,
  onDelete,
}: {
  library: Overview;
  semester?: Semester;
  onClose(): void;
  onSave(input: unknown): Promise<boolean>;
  onDelete(id: string): Promise<boolean>;
}) {
  const nextNumber = Math.max(0, ...library.semesters.map((item) => item.number)) + 1;
  const [form, setForm] = useState({
    name: semester?.name ?? `Semester ${nextNumber}`,
    number: semester?.number ?? nextNumber,
    status: semester?.status ?? "upcoming",
    credits: semester?.credits ?? 18,
    totalFee: semester?.totalFee ?? "",
    publishFee: semester?.publishFee ?? false,
  });
  const set = (changes: Partial<typeof form>) => setForm((current) => ({ ...current, ...changes }));

  const subjects = semester ? library.subjects.filter((subject) => subject.semesterId === semester.id).length : 0;

  return (
    <Modal title={semester ? `Edit ${semester.name}` : "New semester"} onClose={onClose}>
      <form
        className="contents"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await onSave({ ...form, id: semester?.id })) onClose();
        }}
      >
        <div className="grid flex-1 grid-cols-2 gap-4 overflow-y-auto px-6 py-5">
          <div className="col-span-2">
            <Field label="Name">
              <input className="input" required value={form.name} onChange={(event) => set({ name: event.target.value })} />
            </Field>
          </div>
          <Field label="Number">
            <input className="input" type="number" min="1" required value={form.number} onChange={(event) => set({ number: Number(event.target.value) })} />
          </Field>
          <Field label="Status">
            <select className="input" value={form.status} onChange={(event) => set({ status: event.target.value as typeof form.status })}>
              <option value="upcoming">Upcoming</option>
              <option value="active">Current (studying now)</option>
              <option value="completed">Completed</option>
            </select>
          </Field>
          <Field label="Credits">
            <input className="input" type="number" min="0" required value={form.credits} onChange={(event) => set({ credits: Number(event.target.value) })} />
          </Field>
          <Field label="Total fee (AFN)" hint="Optional">
            <input className="input" type="number" min="0" value={form.totalFee} onChange={(event) => set({ totalFee: event.target.value === "" ? "" : Number(event.target.value) })} />
          </Field>
          <label className="col-span-2 flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-(--primary)" checked={form.publishFee} onChange={(event) => set({ publishFee: event.target.checked })} />
            Show the fee on the public site
          </label>
        </div>

        <ModalActions>
          {semester && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={subjects > 0}
              title={subjects > 0 ? "Delete this semester's subjects first" : ""}
              onClick={async () => {
                if (confirm(`Delete ${semester.name}? It is moved to the library's trash.`) && (await onDelete(semester.id))) onClose();
              }}
            >
              <Line name="trash" className="size-4" />
              Delete
            </button>
          )}
          <span className="flex-1" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            {semester ? "Save" : "Create semester"}
          </button>
        </ModalActions>
      </form>
    </Modal>
  );
}

/* =========================================================
   Subjects
   ========================================================= */

function Subjects({
  library,
  onNew,
  onEdit,
  onMove,
  onNotes,
}: {
  library: Overview;
  onNew(semesterId: string): void;
  onEdit(subject: Subject): void;
  onMove(id: string, direction: "up" | "down"): void;
  onNotes(subjectId: string): void;
}) {
  const fallback = library.semesters.find((semester) => semester.status === "active") ?? library.semesters.at(-1);
  const [semesterId, setSemesterId] = useState(fallback?.id ?? "");
  const semester = library.semesters.find((item) => item.id === semesterId) ?? fallback;
  const subjects = library.subjects.filter((subject) => subject.semesterId === semester?.id);

  if (!semester) {
    return (
      <>
        <PageHead title="Subjects" lede="Subjects belong to a semester" />
        <p className="empty">Create a semester first</p>
      </>
    );
  }

  return (
    <>
      <PageHead title="Subjects" lede="Choose a semester, then add or edit its subjects">
        <button type="button" className="btn btn-primary" onClick={() => onNew(semester.id)}>
          <Line name="plus" className="size-4" />
          New subject
        </button>
      </PageHead>

      <div className="tabs mb-5" role="tablist" aria-label="Semester">
        {[...library.semesters].reverse().map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={item.id === semester.id} onClick={() => setSemesterId(item.id)}>
            {item.name}
            <span className="count">{library.subjects.filter((subject) => subject.semesterId === item.id).length}</span>
          </button>
        ))}
      </div>

      {subjects.length === 0 ? (
        <p className="empty">
          {semester.name} has no subjects yet
        </p>
      ) : (
        <ul className="rows">
          {subjects.map((subject, at) => (
            <li key={subject.id} className="row" style={subject.accentColor ? ({ "--accent": subject.accentColor } as React.CSSProperties) : undefined}>
              <span className="icon-chip size-10">
                <SubjectIcon icon={subject.icon} custom={library.customIcons} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="truncate font-medium">{subject.name}</b>
                <span className="truncate text-meta text-fg-3">
                  {[subject.teacher, plural(subject.notes, "note"), plural(subject.files.length, "file"), plural(subject.videos.length, "video")]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <MoveButtons first={at === 0} last={at === subjects.length - 1} onMove={(direction) => onMove(subject.id, direction)} />
              <button type="button" className="btn min-h-9" onClick={() => onNotes(subject.id)}>
                Content
              </button>
              <button type="button" className="btn min-h-9" onClick={() => onEdit(subject)}>
                <Line name="edit" className="size-4" />
                Edit
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function SubjectEditor({
  library,
  subject,
  semesterId,
  reload,
  say,
  onClose,
  onSave,
  onDelete,
}: {
  library: Overview;
  subject?: Subject;
  semesterId: string;
  reload(): Promise<void>;
  say(text: string, bad?: boolean): void;
  onClose(): void;
  onSave(input: unknown): Promise<boolean>;
  onDelete(id: string): Promise<boolean>;
}) {
  const [form, setForm] = useState({
    name: subject?.name ?? "",
    teacher: subject?.teacher ?? "",
    room: subject?.room ?? "",
    day: subject?.day ?? "",
    icon: subject?.icon ?? "lucide:book-open",
    accentColor: subject?.accentColor ?? "",
    coverName: subject?.coverName ?? library.covers[0] ?? "",
  });
  const set = (changes: Partial<typeof form>) => setForm((current) => ({ ...current, ...changes }));

  const semester = library.semesters.find((item) => item.id === semesterId);
  const fail = (message: string) => say(message, true);

  async function remove() {
    if (!subject) return;

    // Say exactly what goes with it before asking.
    const contents = await api.subjectContents(subject.id).catch(() => null);
    if (!contents) return;

    const what = [plural(contents.notes, "note"), plural(contents.files, "file"), plural(contents.videos, "video")].join(", ");

    if (confirm(`Delete ${subject.name}?\n\nIt has ${what}. Everything is moved to the library's trash folder (.notex/trash), not erased.`)) {
      if (await onDelete(subject.id)) onClose();
    }
  }

  return (
    <Modal title={subject ? `Edit ${subject.name}` : `New subject in ${semester?.name ?? ""}`} wide onClose={onClose}>
      <form
        className="contents"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await onSave({ ...form, id: subject?.id, semesterId })) onClose();
        }}
      >
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* How it will look on the site, as it is being made. */}
          <div
            className="card flex items-center gap-3 px-4 py-3"
            style={form.accentColor ? ({ "--accent": form.accentColor } as React.CSSProperties) : undefined}
          >
            <span className="icon-chip size-11">
              <SubjectIcon icon={form.icon} custom={library.customIcons} />
            </span>
            <span className="flex min-w-0 flex-col">
              <b className="truncate font-medium">{form.name || "Subject name"}</b>
              <span className="text-meta text-fg-3">This is how it appears on the site</span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <Field label="Name">
                <input className="input" required autoFocus={!subject} value={form.name} onChange={(event) => set({ name: event.target.value })} />
              </Field>
            </div>
            <Field label="Teacher">
              <input className="input" value={form.teacher} onChange={(event) => set({ teacher: event.target.value })} />
            </Field>
            <Field label="Room">
              <input className="input" placeholder="402" value={form.room} onChange={(event) => set({ room: event.target.value })} />
            </Field>
            <Field label="Day">
              <select className="input" value={form.day} onChange={(event) => set({ day: event.target.value })}>
                <option value="">Not set</option>
                {[...new Set([...DAYS, form.day].filter(Boolean))].map((day) => (
                  <option key={day}>{day}</option>
                ))}
              </select>
            </Field>
          </div>

          <div className="field">
            <span>Icon</span>
            <IconPicker value={form.icon} custom={library.customIcons} onChange={(icon) => set({ icon })} onImported={reload} onError={fail} />
          </div>

          <div className="field">
            <span>Colour</span>
            <ColourPicker value={form.accentColor} onChange={(accentColor) => set({ accentColor })} />
          </div>

          <div className="field">
            <span>Cover image</span>
            <CoverPicker value={form.coverName} covers={library.covers} onChange={(coverName) => set({ coverName })} onImported={reload} onError={fail} />
          </div>
        </div>

        <ModalActions>
          {subject && (
            <button type="button" className="btn btn-danger" onClick={remove}>
              <Line name="trash" className="size-4" />
              Delete
            </button>
          )}
          <span className="flex-1" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            {subject ? "Save" : "Create subject"}
          </button>
        </ModalActions>
      </form>
    </Modal>
  );
}
