/**
 * The animated NoteX logo: notex-logo.riv, beside this file, drawn by the
 * Rive runtime on a canvas laid over the still logo (brand.js). Used by the
 * website's header and by NoteX Studio's Welcome screen and sidebar, so both
 * behave the same; each app wraps this thinly.
 *
 * The file's contract (the logo project's prompt.md): one state machine,
 * "Logo", on three artboards; one view model, "Logo", bound automatically.
 * Each artboard is the logo's own box with 60 units of room on every side,
 * because the motion overshoots the still drawing; at rest it is the same
 * picture as the SVG, pixel for pixel.
 *
 * Framework-free. The runtime is not imported here (this package has no
 * dependencies): each app passes `runtime`, a function that imports its own
 * copy of @rive-app/canvas-lite, so it is loaded lazily, once.
 */

export const LOGO_MOTION = {
  stateMachine: "Logo",
  /** Empty units around the logo, on every side of each artboard. */
  room: 60,
  boxHeight: 279,
  variants: {
    symbol: { artboard: "Mark", width: 471, height: 399, boxWidth: 351 },
    wordmark: { artboard: "NoteX", width: 1345, height: 399, boxWidth: 1225 },
    studioWordmark: { artboard: "NoteX Studio", width: 1206, height: 399, boxWidth: 1085.8 },
  },
};

/** Where the canvas sits, in percentages of the still logo's box: outside it by the artboard's room. */
export function logoCanvasBox(variant) {
  const spec = LOGO_MOTION.variants[variant];
  const percent = (fraction) => `${(fraction * 100).toFixed(4)}%`;

  return {
    left: percent(-LOGO_MOTION.room / spec.boxWidth),
    top: percent(-LOGO_MOTION.room / LOGO_MOTION.boxHeight),
    width: percent(spec.width / spec.boxWidth),
    height: percent(spec.height / LOGO_MOTION.boxHeight),
  };
}

/** No motion for people who asked for less of it, or for less data. */
export const wantsLogoMotion = () =>
  !matchMedia("(prefers-reduced-motion: reduce)").matches && !navigator.connection?.saveData;

/** One copy of the runtime and its wasm, however many logos. */
let loading;
const loadRuntime = (runtime, wasmUrl) =>
  (loading ??= runtime().then((rive) => {
    // Never the CDN: the site works offline, and Studio has no network to ask.
    rive.RuntimeLoader.setWasmUrl(wasmUrl);
    return rive;
  }));

/** Any CSS colour, as the browser resolves it, to [r, g, b]. */
function rgb(css) {
  const pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  pixel.fillStyle = css;
  pixel.fillRect(0, 0, 1, 1);
  return pixel.getImageData(0, 0, 1, 1).data;
}

/**
 * host: an element that holds the still <svg> and nothing else, sized by it.
 * intro: true  -> the animation IS the entrance: the still logo is hidden from the start.
 *        false -> the still logo stays; the canvas takes over, unseen until then, once
 *                 the logo is built and at rest (the same picture as the SVG).
 * idle:  false -> no idle moments: at rest the logo is still and nothing is drawn.
 * src or buffer: the .riv's address, or its bytes.
 * signal: aborting it while the logo is still loading puts the still logo back at once
 *         (once it has started, use the controller's destroy()).
 * Resolves to a controller, or null if it could not start (the still logo stays).
 */
export async function mountLogoMotion(host, { variant, src, buffer, wasmUrl, runtime, intro = false, idle = true, signal }) {
  const spec = LOGO_MOTION.variants[variant];
  const still = host.querySelector("svg");
  if (!spec || !still || signal?.aborted) return null;

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "absolute",
    ...logoCanvasBox(variant),
    opacity: intro ? "1" : "0",
    pointerEvents: intro ? "" : "none",
  });
  host.style.position = "relative";
  if (intro) still.style.visibility = "hidden";
  host.append(canvas);

  // Once only: by the time a cancelled mount finishes loading, another may be showing over the same still logo.
  let given = false;
  const giveUp = () => {
    if (!given) {
      given = true;
      still.style.visibility = "";
      canvas.remove();
    }
    return null;
  };
  signal?.addEventListener("abort", giveUp, { once: true });

  let rive;
  try {
    rive = await loadRuntime(runtime, wasmUrl);
  } catch {
    return giveUp();
  }

  if (given) return null;

  const { Rive, Layout, Fit, Alignment } = rive;

  return new Promise((resolve) => {
    const logo = new Rive({
      ...(buffer ? { buffer } : { src }),
      canvas,
      artboard: spec.artboard,
      stateMachine: LOGO_MOTION.stateMachine,
      autoplay: true,
      autoBind: true, // binds the Logo view model's default instance
      enableSettling: true, // no frames drawn while nothing moves
      isTouchScrollEnabled: true, // a finger on the logo still scrolls the page
      layout: new Layout({ fit: Fit.Contain, alignment: Alignment.Center }),
      onLoadError: () => resolve(giveUp()),
      onLoad: () => {
        const data = given ? null : logo.viewModelInstance;
        if (!data) {
          logo.cleanup();
          return resolve(giveUp());
        }
        logo.resizeDrawingSurfaceToCanvas();

        // The same two colours the SVG uses: the X in --brand-mark, the letters in the text colour.
        const syncColors = () => {
          const css = getComputedStyle(host);
          const mark = rgb(css.getPropertyValue("--brand-mark").trim() || "#7852EE");
          const word = rgb(css.color);
          data.color("markColor")?.rgb(mark[0], mark[1], mark[2]);
          data.color("wordColor")?.rgb(word[0], word[1], word[2]);
        };
        syncColors();

        const set = (name, on) => {
          const value = data.boolean(name);
          if (value) value.value = on;
        };
        set("idle", idle);

        const sized = new ResizeObserver(() => logo.resizeDrawingSurfaceToCanvas());
        sized.observe(canvas);

        // The canvas takes the still logo's place only when the two are the same picture.
        let shown = intro;
        const takeOver = () => {
          if (shown) return;
          shown = true;
          requestAnimationFrame(() => {
            canvas.style.opacity = "1";
            canvas.style.pointerEvents = "";
            still.style.visibility = "hidden";
            // No greeting to fire: the file sends its own glint across at this moment.
          });
        };
        data.trigger("introDone")?.on(takeOver);
        // In case the trigger is missed: later than the intro can end. The file
        // from Rive's free plan opens with Rive's splash screen (about 2.3 s,
        // black), before the intro; a shorter wait would uncover the splash.
        const fallback = setTimeout(takeOver, 8000);

        signal?.removeEventListener("abort", giveUp);
        resolve({
          pulse: () => data.trigger("pulse")?.trigger(),
          intro: () => data.trigger("intro")?.trigger(),
          shine: () => data.trigger("shine")?.trigger(),
          busy: (on) => set("busy", on),
          hover: (on) => set("hover", on),
          idle: (on) => set("idle", on),
          syncColors,
          /** The Rive instance, for checks from the console (`isSettled`). */
          instance: logo,
          destroy: () => {
            clearTimeout(fallback);
            sized.disconnect();
            logo.cleanup();
            giveUp();
          },
        });
      },
    });
  });
}
