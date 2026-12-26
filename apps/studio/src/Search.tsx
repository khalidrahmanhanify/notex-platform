/**
 * Search everything in the library (Ctrl+K, or the box in the sidebar). The
 * searching is done by the app (electron/services/search.ts); this shows what
 * it found, best kind first, and hands the chosen one back to be opened.
 */

import { Autocomplete } from "@base-ui/react/autocomplete";
import { Dialog } from "@base-ui/react/dialog";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, type Found, type Hit, type Overview } from "./api.ts";
import { Line, SubjectIcon } from "./icons.tsx";
import { Scroll } from "./ui.tsx";

const KINDS: Record<Hit["kind"], string> = { semester: "Semesters", subject: "Subjects", note: "Notes", file: "Slides and files", video: "Videos" };

interface Group {
  kind: Hit["kind"];
  items: Hit[];
}

/** A text with the pieces that were asked for marked. */
function Marked({ text, marks }: { text: string; marks: [number, number][] }) {
  const parts: ReactNode[] = [];
  let at = 0;

  for (const [from, to] of marks) {
    parts.push(text.slice(at, from), <mark key={from}>{text.slice(from, to)}</mark>);
    at = to;
  }

  return (
    <>
      {parts}
      {text.slice(at)}
    </>
  );
}

/** What stands in front of a result: a note's lecture, a file's type, a subject's icon. */
function Lead({ hit, library }: { hit: Hit; library: Overview }) {
  if (hit.kind === "note") return <span className="lecture">{hit.label}</span>;
  if (hit.kind === "file") return <span className="file-kind">{hit.label}</span>;

  const subject = hit.kind === "subject" ? library.subjects.find((item) => item.id === hit.id) : undefined;

  return (
    <span className="found-icon" style={subject?.accentColor ? { color: subject.accentColor } : undefined}>
      {subject ? <SubjectIcon icon={subject.icon} custom={library.customIcons} /> : <Line name={hit.kind === "semester" ? "layers" : "play"} />}
    </span>
  );
}

const NOTHING: Found = { hits: [], counts: {}, guess: false };

export function Search({ library, open, onClose, onPick }: { library: Overview; open: boolean; onClose(): void; onPick(hit: Hit): void }) {
  const [query, setQuery] = useState("");
  /** What was found, and for which words. */
  const [found, setFound] = useState<Found & { for: string }>({ ...NOTHING, for: "" });
  const input = useRef<HTMLInputElement>(null);

  // The words of last time are still there, and chosen: typing replaces them.
  useEffect(() => {
    if (!open) return;
    api.search("").catch(() => {}); // the library is read while the first word is typed
    requestAnimationFrame(() => input.current?.select());
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (!query.trim()) return setFound({ ...NOTHING, for: "" });

    let wanted = true;
    const timer = setTimeout(() => {
      api
        .search(query)
        .then((next) => wanted && setFound({ ...next, for: query }))
        .catch(() => wanted && setFound({ ...NOTHING, for: query }));
    }, 80);

    return () => {
      wanted = false;
      clearTimeout(timer);
    };
  }, [query, open]);

  const groups = useMemo(() => {
    const byKind = new Map<Hit["kind"], Group>();
    for (const hit of found.hits) {
      if (!byKind.has(hit.kind)) byKind.set(hit.kind, { kind: hit.kind, items: [] });
      byKind.get(hit.kind)!.items.push(hit);
    }
    return [...byKind.values()];
  }, [found]);

  const typed = query.trim();
  const settled = found.for === query;

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="shade" />
        <Dialog.Viewport className="stage is-search">
          <Dialog.Popup className="sheet" style={{ width: 720 }} initialFocus={input}>
            <Dialog.Title className="sr-only">Search the library</Dialog.Title>
            <Autocomplete.Root
              inline
              open
              mode="none"
              items={groups}
              value={query}
              onValueChange={(value, details) => {
                // Choosing a result opens it; it doesn't become the words searched for.
                if (details.reason !== "item-press") setQuery(value);
              }}
              itemToStringValue={(hit: Hit) => hit.title}
              autoHighlight="always"
              keepHighlight
            >
              <div className="search-head">
                <Line name="search" />
                <Autocomplete.Input ref={input} className="search-input" placeholder="Search everything" aria-label="Search notes, subjects, files and videos" spellCheck={false} dir="auto" />
                <Dialog.Close className="search-close">Esc</Dialog.Close>
              </div>

              <p className="search-say" role="status">
                {!typed
                  ? "Any word: from a note, a title, a teacher, a room or a day."
                  : !settled
                    ? ""
                    : found.hits.length === 0
                      ? `Nothing has “${typed}” in it. The inside of PDF and PowerPoint files isn't searched.`
                      : found.guess
                        ? `Nothing has exactly “${typed}”. These come close:`
                        : ""}
              </p>

              {groups.length > 0 && (
                <Scroll className="min-h-0 flex-1" inside="p-2 pt-0">
                  <Autocomplete.List>
                    {(group: Group) => {
                      const all = found.counts[group.kind] ?? group.items.length;

                      return (
                        <Autocomplete.Group key={group.kind} items={group.items}>
                          <Autocomplete.GroupLabel className="found-group">
                            {KINDS[group.kind]}
                            <span className="count">{all > group.items.length ? `best ${group.items.length} of ${all}` : all}</span>
                          </Autocomplete.GroupLabel>
                          <Autocomplete.Collection>
                            {(hit: Hit) => (
                              <Autocomplete.Item key={`${hit.kind}:${hit.id}`} value={hit} className="found" onClick={() => onPick(hit)}>
                                <Lead hit={hit} library={library} />
                                <span className="min-w-0 flex-1">
                                  <span className="flex items-baseline gap-3">
                                    <span className="truncate text-body font-medium" dir="auto">
                                      <Marked text={hit.title} marks={hit.titleMarks} />
                                    </span>
                                    {hit.where && <span className="ms-auto flex-none truncate text-meta text-fg-3">{hit.where}</span>}
                                  </span>
                                  {hit.excerpt && (
                                    <span className="found-text" dir="auto">
                                      <Marked text={hit.excerpt} marks={hit.excerptMarks} />
                                    </span>
                                  )}
                                </span>
                              </Autocomplete.Item>
                            )}
                          </Autocomplete.Collection>
                        </Autocomplete.Group>
                      );
                    }}
                  </Autocomplete.List>
                </Scroll>
              )}
            </Autocomplete.Root>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
