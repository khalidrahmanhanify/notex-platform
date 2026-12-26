import { useRef, useState } from "react";
import { api, toBase64, type Overview, type Subject } from "./api.ts";
import { Line } from "./icons.tsx";
import { ask, DateField, Hint } from "./ui.tsx";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

interface Props {
  library: Overview;
  subject: Subject;
  reload(): Promise<void>;
  say(text: string, bad?: boolean): void;
}

/** Swaps an item with its neighbour. */
const moved = <T,>(list: T[], at: number, direction: "up" | "down") => {
  const next = [...list];
  const to = at + (direction === "up" ? -1 : 1);

  [next[at], next[to]] = [next[to], next[at]];
  return next;
};

function RowTools({ first, last, what, onMove, onRemove }: { first: boolean; last: boolean; what: string; onMove(direction: "up" | "down"): void; onRemove(): void }) {
  return (
    <span className="flex flex-none items-center gap-1">
      <Hint text="Move up">
        <button type="button" className="icon-btn size-9" disabled={first} aria-label="Move up" onClick={() => onMove("up")}>
          <Line name="up" />
        </button>
      </Hint>
      <Hint text="Move down">
        <button type="button" className="icon-btn size-9" disabled={last} aria-label="Move down" onClick={() => onMove("down")}>
          <Line name="down" />
        </button>
      </Hint>
      <Hint text={`Remove ${what}`}>
        <button type="button" className="icon-btn size-9" aria-label={`Remove ${what}`} onClick={onRemove}>
          <Line name="trash" />
        </button>
      </Hint>
    </span>
  );
}

/* =========================================================
   Slides and other files
   ========================================================= */

export function SubjectFiles({ library, subject, reload, say }: Props) {
  const chooser = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState("");

  const files = subject.files;
  const missing = new Set(library.missing.filter((file) => file.subject === subject.id).map((file) => file.path));

  /** Saves the whole list, then reads the library again. */
  async function save(next: typeof files, done?: string) {
    try {
      await api.saveSubjectLists(subject.id, { files: next });
      await reload();
      if (done) say(done);
    } catch (error) {
      say((error as Error).message, true);
      await reload();
    }
  }

  async function add(chosen: File[]) {
    let added = 0;

    for (const file of chosen) {
      setBusy(`Adding ${file.name}…`);

      try {
        const result = await api.importDocument(subject.id, file.name, await toBase64(file));

        added++;
        if (result.large) say(`${file.name} is over 50 MB: GitHub warns about files this size.`, true);
      } catch (error) {
        say(`${file.name}: ${(error as Error).message}`, true);
      }
    }

    setBusy("");
    await reload();
    if (added > 0) say(`${plural(added, "file")} added`);
  }

  return (
    <>
      <div
        className={`mb-4 flex flex-col items-center gap-2 rounded-xl border border-dashed p-6 text-center transition-colors ${over ? "border-primary bg-primary-soft text-fg" : "border-line-strong bg-surface text-fg-2"}`}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          add([...event.dataTransfer.files]);
        }}
      >
        <Line name="upload" className="size-6 text-fg-3" />
        <p>{busy || "Drop slides, PDFs or other files here"}</p>
        <input
          ref={chooser}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            add([...(event.target.files ?? [])]);
            event.target.value = "";
          }}
        />
        <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => chooser.current?.click()}>
          Choose files
        </button>
      </div>

      {files.length === 0 ? (
        <p className="empty">{subject.name} has no files yet</p>
      ) : (
        <ul className="rows">
          {files.map((file, at) => (
            <li key={file.id} id={`row-${file.id}`} className="row">
              <span className="file-kind">
                {/\.([a-z0-9]+)$/i.exec(file.path)?.[1].toUpperCase() ?? "FILE"}
              </span>

              <input
                className="input min-w-0 flex-1"
                dir="auto"
                aria-label="Title"
                defaultValue={file.title}
                onBlur={(event) => {
                  const title = event.target.value.trim();

                  if (title && title !== file.title) save(files.map((item, index) => (index === at ? { ...item, title } : item)));
                  else event.target.value = file.title;
                }}
              />
              <div className="w-40 flex-none">
                <DateField
                  label="Date"
                  clearable
                  value={file.date ?? ""}
                  onChange={(date) => save(files.map((item, index) => (index === at ? { ...item, date: date || undefined } : item)))}
                />
              </div>

              {/* One slot on every row while any file is missing, so the fields stay in line. */}
              {missing.size > 0 && (
                <span className="w-28 flex-none">
                  {missing.has(file.path) && (
                    <Hint text="The file this entry points to isn't in the library">
                      <span className="badge" tabIndex={0}>
                        Not uploaded
                      </span>
                    </Hint>
                  )}
                </span>
              )}

              <RowTools
                first={at === 0}
                last={at === files.length - 1}
                what="file"
                onMove={(direction) => save(moved(files, at, direction))}
                onRemove={async () => {
                  const sure = await ask({
                    title: `Remove “${file.title}”?`,
                    body: "It is taken off the site. The file itself is moved to the library's trash, not erased.",
                    yes: "Remove",
                    danger: true,
                  });
                  if (sure) save(files.filter((_, index) => index !== at), "File removed");
                }}
              />
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3 text-meta text-fg-3">Titles and dates save as soon as you change them. Files are copied into the library, so the originals can be moved or deleted.</p>
    </>
  );
}

/* =========================================================
   Videos
   ========================================================= */

export function SubjectVideos({ subject, reload, say }: Props) {
  const [link, setLink] = useState("");
  const [title, setTitle] = useState("");
  const videos = subject.videos;

  async function save(next: { id?: string; title: string; youtubeId: string }[], done?: string) {
    try {
      await api.saveSubjectLists(subject.id, { videos: next });
      await reload();
      if (done) say(done);
      return true;
    } catch (error) {
      say((error as Error).message, true);
      return false;
    }
  }

  return (
    <>
      <form
        className="card mb-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-3 p-4 max-lg:grid-cols-1"
        onSubmit={async (event) => {
          event.preventDefault();

          if (!link.trim() || !title.trim()) return say("Add both the link and a title.", true);

          if (await save([...videos, { title, youtubeId: link }], "Video added")) {
            setLink("");
            setTitle("");
          }
        }}
      >
        <label className="field">
          <span>YouTube link</span>
          <input className="input" placeholder="https://www.youtube.com/watch?v=…" value={link} onChange={(event) => setLink(event.target.value)} />
        </label>
        <label className="field">
          <span>Title</span>
          <input className="input" dir="auto" placeholder="Shown under the video" value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <button type="submit" className="btn btn-primary">
          <Line name="plus" className="size-4" />
          Add video
        </button>
      </form>

      {videos.length === 0 ? (
        <p className="empty">{subject.name} has no videos yet</p>
      ) : (
        <ul className="rows">
          {videos.map((video, at) => (
            <li key={video.id} id={`row-${video.id}`} className="row">
              {/* The picture comes from YouTube, so it needs the internet; the rest doesn't. */}
              <img src={`https://i.ytimg.com/vi/${video.youtubeId}/mqdefault.jpg`} alt="" loading="lazy" className="aspect-video w-24 flex-none rounded-md bg-surface-2 object-cover" />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <input
                  className="input"
                  dir="auto"
                  aria-label="Title"
                  defaultValue={video.title}
                  onBlur={(event) => {
                    const next = event.target.value.trim();

                    if (next && next !== video.title) save(videos.map((item, index) => (index === at ? { ...item, title: next } : item)));
                    else event.target.value = video.title;
                  }}
                />
                <span className="font-mono text-xs text-fg-3">youtu.be/{video.youtubeId}</span>
              </span>
              <RowTools
                first={at === 0}
                last={at === videos.length - 1}
                what="video"
                onMove={(direction) => save(moved(videos, at, direction))}
                onRemove={async () => {
                  const sure = await ask({
                    title: `Remove “${video.title}”?`,
                    body: "It is taken off the subject's page. Nothing happens to it on YouTube.",
                    yes: "Remove",
                    danger: true,
                  });
                  if (sure) save(videos.filter((_, index) => index !== at), "Video removed");
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
