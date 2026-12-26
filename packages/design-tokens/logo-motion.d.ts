/** The animated NoteX logo (notex-logo.riv): see logo-motion.js. */

export type LogoVariant = "symbol" | "wordmark" | "studioWordmark";

export interface LogoMotionVariant {
  artboard: string;
  width: number;
  height: number;
  boxWidth: number;
}

export declare const LOGO_MOTION: {
  stateMachine: string;
  room: number;
  boxHeight: number;
  variants: Record<LogoVariant, LogoMotionVariant>;
};

/** Where the canvas sits, in percentages of the still logo's box. */
export declare function logoCanvasBox(variant: LogoVariant): { left: string; top: string; width: string; height: string };

/** False for reduced motion or Data Saver: then no canvas and no runtime at all. */
export declare const wantsLogoMotion: () => boolean;

export interface LogoMotion {
  /** Pieces draw apart, snap back, the X bumps: "done", "hello", "got it". */
  pulse(): void;
  /** Build the logo again from nothing (about 1 s). */
  intro(): void;
  /** A glint across the logo. */
  shine(): void;
  /** "Working on it": the pieces dim and shrink in turn while on. */
  busy(on: boolean): void;
  /** As if the pointer were over it (for keyboard focus). */
  hover(on: boolean): void;
  /** Small moments every few seconds while on; completely still while off. */
  idle(on: boolean): void;
  /** Read the colours again from the page (after a theme change). */
  syncColors(): void;
  /** The Rive instance, for checks from the console. */
  instance: { isSettled?: boolean } & Record<string, unknown>;
  /** Stop, free the canvas, and show the still logo again. */
  destroy(): void;
}

export interface MountOptions {
  variant: LogoVariant;
  /** The .riv's address… */
  src?: string;
  /** …or its bytes. */
  buffer?: ArrayBuffer;
  /** The runtime's wasm, bundled (never the CDN). */
  wasmUrl: string;
  /** Imports the app's own copy of the runtime: () => import("@rive-app/canvas-lite"). */
  runtime: () => Promise<unknown>;
  /** True: the animation is the entrance (the still logo is hidden at once). */
  intro?: boolean;
  /** False: no idle moments. */
  idle?: boolean;
  /** Aborted while the logo is still loading: the still logo is put back at once. */
  signal?: AbortSignal;
}

/** Lays the animated logo over the still <svg> inside `host`; null if it couldn't start (the still logo stays). */
export declare function mountLogoMotion(host: HTMLElement, options: MountOptions): Promise<LogoMotion | null>;
