import { useMemo, useRef, useState } from "react";
import { api, toBase64 } from "./api.ts";
import { Line, SubjectIcon, useIconLibrary, type CustomIcon } from "./icons.tsx";

/* =========================================================
   Choosing an icon: the library, or one of your own
   ========================================================= */

interface IconPickerProps {
  value: string;
  custom: CustomIcon[];
  onChange(icon: string): void;
  /** Called after an icon is imported, so the list of own icons is read again. */
  onImported(): Promise<void>;
  onError(message: string): void;
}

export function IconPicker({ value, custom, onChange, onImported, onError }: IconPickerProps) {
  const library = useIconLibrary();
  const [tab, setTab] = useState<"library" | "own">(value.startsWith("lucide:") ? "library" : "own");
  const [query, setQuery] = useState("");
  const chooser = useRef<HTMLInputElement>(null);

  const names = useMemo(() => Object.keys(library ?? {}), [library]);

  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const found = words.length === 0 ? names : names.filter((name) => words.every((word) => name.includes(word)));

    // Enough to choose from without drawing fifteen hundred icons at once.
    return found.slice(0, 96);
  }, [names, query]);

  async function importIcon(file: File | undefined) {
    if (!file) return;

    try {
      const { name } = await api.importIcon(file.name, await file.text());

      await onImported();
      onChange(name);
      setTab("own");
    } catch (error) {
      onError((error as Error).message);
    }
  }

  const cell = (icon: string, label: string) => (
    <button
      key={icon}
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={icon === value}
      onClick={() => onChange(icon)}
      className="grid aspect-square place-items-center rounded-lg border-2 border-transparent bg-surface-2 p-2 [&_svg]:size-full text-fg-2 hover:border-line-strong aria-pressed:border-primary aria-pressed:text-fg"
    >
      <SubjectIcon icon={icon} custom={custom} />
    </button>
  );

  return (
    <div className="rounded-xl border border-line-strong">
      <div className="flex items-center gap-1 border-b border-line p-2">
        {(
          [
            ["library", `Library${names.length ? ` (${names.length})` : ""}`],
            ["own", `My icons (${custom.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-fg-2 aria-pressed:bg-surface-2 aria-pressed:text-fg"
          >
            {label}
          </button>
        ))}

        {tab === "library" ? (
          <label className="ml-auto flex items-center gap-2 px-2 text-fg-3">
            <Line name="search" className="size-4" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search icons"
              aria-label="Search icons"
              className="w-56 bg-transparent py-1 text-sm text-fg outline-none placeholder:text-fg-3"
            />
          </label>
        ) : (
          <>
            <input
              ref={chooser}
              type="file"
              accept=".svg,image/svg+xml"
              hidden
              onChange={(event) => {
                importIcon(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <button type="button" className="btn ml-auto min-h-8 px-3 text-meta" onClick={() => chooser.current?.click()}>
              <Line name="upload" className="size-4" />
              Add an SVG
            </button>
          </>
        )}
      </div>

      <div className="grid max-h-52 grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-2 overflow-y-auto p-2">
        {tab === "library"
          ? matches.map((name) => cell(`lucide:${name}`, name))
          : custom.map((icon) => cell(icon.name, icon.name))}
      </div>

      <p className="border-t border-line px-3 py-2 text-meta text-fg-3">
        {tab === "library"
          ? !library
            ? "Loading the icon library…"
            : matches.length === 0
              ? `No icon is called “${query}”. Try another word, or add your own under My icons.`
              : names.length > matches.length && !query
                ? "Showing the first 96. Search to find any of the rest."
                : `${matches.length} shown`
          : custom.length === 0
            ? "No icons of your own yet. Add an SVG file to use it here."
            : "Your own SVG files. They take the colour you choose below."}
      </p>
    </div>
  );
}

/* =========================================================
   Choosing a colour
   ========================================================= */

const SWATCHES = [
  "#7960EF",
  "#3B82F6",
  "#0EA5E9",
  "#14B8A6",
  "#22C55E",
  "#EAB308",
  "#F97316",
  "#EF4444",
  "#EC4899",
  "#64748B",
];

export function ColourPicker({ value, onChange }: { value: string; onChange(colour: string): void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-pressed={!value}
        onClick={() => onChange("")}
        className="btn min-h-9 px-3 text-meta aria-pressed:border-primary aria-pressed:text-fg"
      >
        No colour
      </button>

      {SWATCHES.map((colour) => (
        <button
          key={colour}
          type="button"
          title={colour}
          aria-label={`Colour ${colour}`}
          aria-pressed={value.toUpperCase() === colour}
          onClick={() => onChange(colour)}
          style={{ background: colour }}
          className="grid size-9 place-items-center rounded-full text-white ring-offset-2 ring-offset-surface aria-pressed:ring-2 aria-pressed:ring-fg"
        >
          {value.toUpperCase() === colour && <Line name="check" className="size-4" />}
        </button>
      ))}

      <label className="btn min-h-9 cursor-pointer gap-2 px-3 text-meta">
        <input
          type="color"
          value={value || "#7960EF"}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          className="size-5 cursor-pointer rounded border-0 bg-transparent p-0"
          aria-label="Any colour"
        />
        Any colour
      </label>

      {value && <code className="font-mono text-meta text-fg-3">{value}</code>}
    </div>
  );
}

/* =========================================================
   Choosing a cover image
   ========================================================= */

interface CoverPickerProps {
  value: string;
  covers: string[];
  onChange(name: string): void;
  onImported(): Promise<void>;
  onError(message: string): void;
}

export function CoverPicker({ value, covers, onChange, onImported, onError }: CoverPickerProps) {
  const chooser = useRef<HTMLInputElement>(null);

  async function importCover(file: File | undefined) {
    if (!file) return;

    try {
      const { name } = await api.importCover(file.name, await toBase64(file));

      await onImported();
      onChange(name);
    } catch (error) {
      onError((error as Error).message);
    }
  }

  return (
    <div className="rounded-xl border border-line-strong">
      <div className="grid max-h-56 grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-2 overflow-y-auto p-2">
        {covers.map((cover) => (
          <button
            key={cover}
            type="button"
            title={cover}
            aria-label={cover}
            aria-pressed={cover === value}
            onClick={() => onChange(cover)}
            className="aspect-[5/3] overflow-hidden rounded-lg border-2 border-transparent bg-surface-2 hover:border-line-strong aria-pressed:border-primary"
          >
            <img src={api.coverUrl(cover)} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
          </button>
        ))}
      </div>

      <div className="flex items-center gap-3 border-t border-line px-3 py-2">
        <input
          ref={chooser}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,.avif"
          hidden
          onChange={(event) => {
            importCover(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <button type="button" className="btn min-h-8 px-3 text-meta" onClick={() => chooser.current?.click()}>
          <Line name="upload" className="size-4" />
          Add an image
        </button>
        <span className="text-meta text-fg-3">Shown on the semester's page. JPG, PNG, WebP or AVIF.</span>
      </div>
    </div>
  );
}
