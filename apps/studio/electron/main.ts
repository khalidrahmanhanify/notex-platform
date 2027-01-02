/**
 * NoteX Studio's main process: the only part with access to the disk.
 *
 * The window it opens is locked down (no Node, isolated, sandboxed) and can
 * ask for exactly two kinds of thing through the preload script: a named
 * library operation (see services/library.ts, and services/publish.ts for
 * sending changes to GitHub), or a workspace action (choose a folder). It can
 * also say which of the two themes is on.
 * Nothing the window sends is ever used as a path.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, net, protocol, shell } from "electron";
import { CHANGING_METHODS, coverFile, handle, inspectWorkspace, noteImageFile, Problem } from "./services/library.ts";
import { handlePublish, PUBLISH_METHODS, Publisher } from "./services/publish.ts";

const DEV_URL = process.env.NOTEX_STUDIO_DEV_URL;

/** `--smoke=<file.png>`: open, take a picture of the window, and quit. For tests. */
const smoke = process.argv.find((arg) => arg.startsWith("--smoke="))?.slice("--smoke=".length);
/** `--workspace=<folder>`: open this library, without asking. */
const givenWorkspace = process.argv.find((arg) => arg.startsWith("--workspace="))?.slice("--workspace=".length);

/* ---------- What the app remembers: kept outside any library ---------- */

const settingsFile = () => path.join(app.getPath("userData"), "settings.json");

interface Settings {
  workspace?: string;
  /** Send changes to GitHub without asking. On unless turned off. */
  autoPublish?: boolean;
  /** The colours Studio had last, so the window opens in them. */
  theme?: "dark" | "light";
}

function readSettings(): Settings {
  try {
    return JSON.parse(readFileSync(settingsFile(), "utf8"));
  } catch {
    return {};
  }
}

function writeSettings(settings: Settings) {
  mkdirSync(path.dirname(settingsFile()), { recursive: true });
  writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
}

let workspace: string | null = null;
let publisher: Publisher | null = null;

function openWorkspace(folder: string) {
  const state = inspectWorkspace(folder);

  if (state.valid) {
    workspace = folder;
    if (!givenWorkspace) writeSettings({ ...readSettings(), workspace: folder });

    // `--no-publish` (for tests) never sends anything anywhere.
    publisher = process.argv.includes("--no-publish")
      ? null
      : new Publisher(folder, {
          auto: readSettings().autoPublish ?? true,
          online: () => net.isOnline(),
          onAutoChange: (autoPublish) => writeSettings({ ...readSettings(), autoPublish }),
        });
  }

  return state;
}

/* ---------- The window ---------- */

// Cover images are shown through an address of their own, notex://cover/<name>,
// which can only ever reach the open library's covers folder.
protocol.registerSchemesAsPrivileged([
  { scheme: "notex", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 860,
    minHeight: 560,
    show: !smoke,
    // The page's own background (--bg in ui.css), so the window doesn't change colour as it opens.
    backgroundColor: (readSettings().theme ?? (nativeTheme.shouldUseDarkColors ? "dark" : "light")) === "dark" ? "#1e1e1e" : "#ffffff",
    title: "NoteX Studio",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // The window shows the app and nothing else: links open in the browser.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  window.webContents.on("will-navigate", (event, url) => {
    const own = DEV_URL ? url.startsWith(DEV_URL) : url.startsWith("file://");
    if (!own) event.preventDefault();
  });

  // Closing with a note that isn't saved: ask, instead of the window just
  // refusing to close (which is all Electron does by itself).
  window.webContents.on("will-prevent-unload", (event) => {
    const answer = dialog.showMessageBoxSync(window, {
      type: "question",
      title: "NoteX Studio",
      message: "This note has changes that haven't been saved.",
      detail: "Close anyway? What you typed is kept on this computer and offered back next time.",
      buttons: ["Keep writing", "Close anyway"],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });

    if (answer === 1) event.preventDefault(); // prevents the refusal: the window closes
  });

  // --at=note/<semester>/<subject>/<note id> opens straight into a note.
  const at = process.argv.find((arg) => arg.startsWith("--at="))?.slice("--at=".length) ?? "";

  const loading = DEV_URL
    ? window.loadURL(at ? DEV_URL + "#" + at : DEV_URL)
    : window.loadFile(path.join(__dirname, "..", "dist", "index.html"), at ? { hash: at } : undefined);

  void loading.catch((error) => {
    if (window.isDestroyed()) return;
    console.error("Studio failed to load", error);
    if (!smoke) {
      const help = app.isPackaged
        ? "Reinstall NoteX Studio and try again."
        : "Run npm start from apps/studio to rebuild and reopen Studio.";
      dialog.showErrorBox("Could not open NoteX Studio", help + "\n\n" + error.message);
    }
    app.exit(1);
  });

  if (smoke) {
    window.webContents.once("did-finish-load", () => {
      setTimeout(async () => {
        const picture = await window.webContents.capturePage();

        writeFileSync(smoke, picture.toPNG());
        app.quit();
      }, 2500);
    });
  }
}

/* ---------- What the window may ask for ---------- */

/**
 * The library, read while Windows is still starting the window's process
 * (most of the wait when Studio opens), so it is there the moment the window
 * asks. For its first request only: after that, the library is read afresh.
 */
let readAhead: { value: unknown } | null = null;

function readLibraryAhead() {
  try {
    if (workspace) readAhead = { value: handle(workspace, "overview", []) };
  } catch {
    // The window asks for itself, and says what is wrong.
  }
}

ipcMain.handle("notex:workspace", () => ({
  path: workspace,
  name: workspace ? path.basename(workspace) : null,
}));

ipcMain.on("notex:theme", (_event, theme: unknown) => {
  const settings = readSettings();
  if ((theme === "dark" || theme === "light") && settings.theme !== theme) writeSettings({ ...settings, theme });
});

ipcMain.handle("notex:choose-workspace", async () => {
  const result = await dialog.showOpenDialog({
    title: "Choose your NoteX library folder",
    properties: ["openDirectory"],
  });

  if (result.canceled || !result.filePaths[0]) return { chosen: false, valid: false, reason: "" };

  return { chosen: true, ...openWorkspace(result.filePaths[0]) };
});

ipcMain.handle("notex:call", async (_event, method: unknown, args: unknown) => {
  try {
    if (!workspace) throw new Problem("No library is open.");
    if (typeof method !== "string" || !Array.isArray(args)) throw new Problem("That request is malformed.");

    if (PUBLISH_METHODS.has(method)) {
      if (!publisher) throw new Problem("Publishing is turned off for this window.");
      return { ok: true, value: await handlePublish(publisher, method, args) };
    }

    const ready = method === "overview" ? readAhead : null;
    readAhead = null;

    const value = ready ? ready.value : handle(workspace, method, args);

    // Something changed: it goes to GitHub shortly (see services/publish.ts).
    if (CHANGING_METHODS.has(method)) publisher?.changed();

    return { ok: true, value };
  } catch (error) {
    // A Problem's message is written for the person using the app; anything
    // else is a fault, logged here and reported plainly.
    if (!(error instanceof Problem)) console.error(error);

    return {
      ok: false,
      error: error instanceof Problem ? error.message : "Something went wrong inside Studio.",
    };
  }
});

// One Studio at a time: two would both publish the same folder. Opening it
// again brings the open one forward.
const only = Boolean(smoke) || app.requestSingleInstanceLock();
if (!only) app.quit();

app.on("second-instance", () => {
  const [window] = BrowserWindow.getAllWindows();
  if (window?.isMinimized()) window.restore();
  window?.focus();
});

app.whenReady().then(() => {
  if (!only) return;

  protocol.handle("notex", (request) => {
    const url = new URL(request.url);
    const rest = decodeURIComponent(url.pathname.slice(1));

    // notex://cover/<name>, or notex://note-image/<semester>/<subject>/<path under images/>
    const file = !workspace
      ? null
      : url.hostname === "cover"
        ? coverFile(workspace, rest)
        : url.hostname === "note-image"
          ? noteImageFile(workspace, rest.split("/").slice(0, 2).join("/"), rest.split("/").slice(2).join("/"))
          : null;

    return file ? net.fetch(pathToFileURL(file).toString()) : new Response("Not found", { status: 404 });
  });

  // The library given on the command line, or the one open last time.
  const remembered = givenWorkspace ?? readSettings().workspace;
  if (remembered && existsSync(remembered)) openWorkspace(remembered);

  createWindow();
  setTimeout(readLibraryAhead, 0);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Closing Studio just after a change: send it first (for up to 20 seconds)
// rather than leave it for next time.
let leaving = false;

app.on("before-quit", (event) => {
  if (leaving || !publisher?.busy) return;

  event.preventDefault();
  leaving = true;

  const stop = new Promise((resolve) => setTimeout(resolve, 20_000));
  void Promise.race([publisher.publishNow(), stop]).finally(() => app.quit());
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
