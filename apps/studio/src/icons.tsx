import { useEffect, useRef, useState } from "react";
import { brand, type BrandDrawing } from "@notex/design-tokens/brand.js";
import { mountLogoMotion, wantsLogoMotion, type LogoMotion, type LogoVariant } from "@notex/design-tokens/logo-motion.js";
import logoFile from "@notex/design-tokens/notex-logo.riv?url";
import playerWasm from "@rive-app/canvas-lite/rive.wasm?url";
import { blades, letters } from "./logo-pieces.ts";

/* ---------- The app's own line icons ---------- */

const PATHS = {
  home: "M4 11l8-7 8 7M6 10v9h12v-9",
  layers: "M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5",
  book: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4zM5 17a3 3 0 0 1 3-3h11",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  calendar: "M5 5.5h14a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1zM8 3v4M16 3v4M4 10.5h16",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  edit: "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3",
  upload: "M12 16V5M7 9l5-5 5 5M5 20h14",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5",
  play: "M8 5.5v13l10.5-6.5L8 5.5z",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z",
  warning: "M12 4l9 16H3L12 4zM12 10v4M12 17.5v.5",
  check: "M5 12.5l4.5 4.5L19 7.5",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
  cloud: "M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9a4 4 0 0 1-.5 9.5M12 13v7M9 16l3-3 3 3",
} as const;

export function Line({ name, className = "" }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg className={`line-icon ${className}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/* ---------- The brand (assets/branding, drawn from @notex/design-tokens/brand.js) ---------- */

/** `intro`: the logo builds itself as its entrance, from the first moment. `idle: false`: completely still when left alone. */
export interface Motion {
  intro?: boolean;
  idle?: boolean;
}

/** The animated logos on screen, so other parts of the app can tell them something. */
const animated = new Set<LogoMotion>();
let working = false;

/** "Working on it" (publishing): the logo's pieces take turns while on. */
export function setLogoWorking(on: boolean) {
  working = on;
  for (const logo of animated) logo.busy(on);
}

/** "Done": one pulse. */
export function pulseLogo() {
  for (const logo of animated) logo.pulse();
}

/** How long the entrance takes (controls.css), and a little rest after it. */
const ENTRANCE = 1200;

/**
 * Lays the animated logo (notex-logo.riv, logo-motion.js) over the still one
 * inside; without motion, or if it can't start, the still one stays.
 *
 * With `intro` the still logo makes the entrance itself (BrandDrawing), and
 * the file is loaded after it. The file's own build-up is never shown here:
 * it can only follow Rive's splash screen, a black box for about 2.3 s, so it
 * plays unseen and the canvas takes over once it is at rest, as on the website.
 */
function Animated({ variant, motion, children }: { variant: LogoVariant; motion: Motion; children: React.ReactNode }) {
  const host = useRef<HTMLSpanElement>(null);
  const { intro = false, idle = true } = motion;

  useEffect(() => {
    if (!host.current || !wantsLogoMotion()) return;

    const over = host.current;
    const loading = new AbortController();
    let logo: LogoMotion | null = null;
    const theme = new MutationObserver(() => logo?.syncColors());

    const start = async () => {
      const started = await mountLogoMotion(over, {
        variant,
        src: logoFile,
        wasmUrl: playerWasm,
        runtime: () => import("@rive-app/canvas-lite"),
        idle,
        signal: loading.signal,
      });

      if (!started) return;
      if (loading.signal.aborted) return started.destroy();

      logo = started;
      animated.add(started);
      if (working) started.busy(true);
      theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    };

    const waiting = setTimeout(start, intro ? ENTRANCE : 0);

    return () => {
      clearTimeout(waiting);
      loading.abort();
      theme.disconnect();
      if (!logo) return;
      animated.delete(logo);
      logo.destroy();
    };
  }, [variant, intro, idle]);

  return (
    <span ref={host} className="relative inline-block flex-none leading-none">
      {children}
    </span>
  );
}

/** A piece of the logo that makes its own entrance: the way it moves, and its turn among its kind. */
function Piece({ move, turn = 0, children }: { move: "top" | "bottom" | "wing" | "letter" | "small-letter"; turn?: number; children: React.ReactNode }) {
  return (
    <g className={`logo-in logo-in-${move}`} style={{ "--turn": turn } as React.CSSProperties}>
      {children}
    </g>
  );
}

/** `entrance`: the drawing comes in piece by piece when it first appears. At rest the two are the same picture. */
function BrandDrawing({ drawing, height, label, entrance = false }: { drawing: BrandDrawing; height: number; label?: string; entrance?: boolean }) {
  const [, , w, h] = drawing.viewBox.split(" ").map(Number);
  const mark = { fill: "var(--brand-mark)", fillRule: "evenodd", transform: drawing.mark.transform || undefined } as const;

  return (
    <svg
      className={`brand-logo flex-none ${entrance ? "overflow-visible" : ""}`}
      viewBox={drawing.viewBox}
      height={height}
      width={Math.round((height * w) / h)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {/* The X in the brand violet (--brand-mark); the letters in the text colour. */}
      {entrance
        ? Object.entries(blades(drawing.mark.d)).map(([name, d]) => (
            <Piece key={name} move={name as "top" | "bottom" | "wing"}>
              <path {...mark} d={d} />
            </Piece>
          ))
        : <path {...mark} d={drawing.mark.d} />}
      {drawing.word.map((part, word) =>
        (entrance ? letters(part.d) : [part.d]).map((d, at) => {
          const letter = <path key={`${word}-${at}`} fill="currentColor" fillRule="evenodd" d={d} transform={part.transform || undefined} />;
          // "NoteX", then "Studio", more quietly.
          return entrance ? <Piece key={`${word}-${at}`} move={word === 0 ? "letter" : "small-letter"} turn={at}>{letter}</Piece> : letter;
        }),
      )}
    </svg>
  );
}

/** The NoteX X alone: for small places. `motion` animates it. */
export function Logo({ size = 28, motion }: { size?: number; motion?: Motion }) {
  const drawing = <BrandDrawing drawing={brand.symbol} height={Math.round((size * 279) / 351)} entrance={motion?.intro} />;
  return motion ? <Animated variant="symbol" motion={motion}>{drawing}</Animated> : drawing;
}

/** "NoteX Studio", the app's name as the brand kit draws it. `motion` animates it. */
export function StudioWordmark({ height = 26, motion }: { height?: number; motion?: Motion }) {
  const drawing = <BrandDrawing drawing={brand.studioWordmark} height={height} label="NoteX Studio" entrance={motion?.intro} />;
  return motion ? <Animated variant="studioWordmark" motion={motion}>{drawing}</Animated> : drawing;
}

/* ---------- The Lucide library: about 1,500 icons, bundled with the app ---------- */

export type IconLibrary = Record<string, string>;

let library: Promise<IconLibrary> | undefined;

/** The icon library's drawings by name. Loaded once, the first time it's needed. */
export const loadIconLibrary = () =>
  (library ??= import("@iconify-json/lucide/icons.json").then((data) => {
    const icons = (data.default ?? data).icons as Record<string, { body: string }>;

    return Object.fromEntries(Object.entries(icons).map(([name, icon]) => [name, icon.body]));
  }));

export function useIconLibrary() {
  const [icons, setIcons] = useState<IconLibrary | null>(null);

  useEffect(() => {
    loadIconLibrary().then(setIcons);
  }, []);

  return icons;
}

export interface CustomIcon {
  name: string;
  svg: string;
}

/**
 * A subject's icon, as the site draws it: one from the library
 * ("lucide:database") or one of the owner's own ("javascript").
 * Both are drawings that come with the app or were checked when imported.
 */
export function SubjectIcon({ icon, custom }: { icon: string; custom: CustomIcon[] }) {
  const lucide = useIconLibrary();

  if (icon.startsWith("lucide:")) {
    const body = lucide?.[icon.slice("lucide:".length)];

    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: body ?? "" }} />
    );
  }

  const own = custom.find((item) => item.name === icon);

  return (
    <span
      className="contents [&>svg]:fill-current"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: own ? still(own.svg) : "" }}
    />
  );
}

/**
 * Many of the owner's icons draw themselves in with an animation. Here they
 * are shown as they end up: each animation is replaced by its last value.
 */
function still(svg: string) {
  const drawing = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  if (drawing.nodeName !== "svg") return "";

  drawing.querySelectorAll("animate, set").forEach((step) => {
    const attribute = step.getAttribute("attributeName");
    const last = step.getAttribute("to") ?? step.getAttribute("values")?.split(";").pop()?.trim();

    if (attribute && last != null) step.parentElement?.setAttribute(attribute, last);
    step.remove();
  });

  drawing.removeAttribute("width");
  drawing.removeAttribute("height");

  return drawing.outerHTML;
}
