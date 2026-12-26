/**
 * Publishing: sending the library's changes to GitHub, from where Netlify
 * rebuilds the website.
 *
 * After anything in the library changes, Studio waits a few seconds (so a
 * burst of edits becomes one update), then records the change with Git and
 * pushes it. Only the library's own folders are ever included: content,
 * attachments and subject icons. Code, settings and anything else in the
 * folder are left exactly as they are, whatever state they are in.
 *
 * Without internet, changes stay on this computer (they are the library's own
 * files, saved as always) and nothing is sent by itself any more, not even
 * when the internet is back: they go when the person presses Publish. After
 * that, changes go out by themselves again.
 *
 * Plain Node, no Electron, like the library service: the desktop app and the
 * development server use the same publisher.
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

/** What Studio publishes: the library, and nothing else in the folder. */
export const LIBRARY_PATHS = ["content", "assets", "apps/web/src/icons"];

export type PublishPhase =
  | "checking" // looking at the folder
  | "unavailable" // can't publish from here (no Git, no repository, no GitHub link)
  | "elsewhere" // the folder is on a branch the website isn't built from
  | "idle" // nothing to send
  | "pending" // changes not sent, waiting for the Publish button (automatic publishing is off, or they were made offline)
  | "waiting" // changes will be sent in a moment
  | "publishing" // sending now
  | "failed"; // the last attempt didn't work; it will be tried again

export interface PublishStatus {
  phase: PublishPhase;
  /** A sentence for the person using the app, when there is something to say. */
  message: string;
  /** Whether changes are sent without asking. */
  auto: boolean;
  /** Changed files that aren't on GitHub yet. */
  pending: number;
  /** When the last change reached GitHub (ISO time), if Studio sent it. */
  lastPublished: string | null;
  /** The repository's page on GitHub, when the folder is linked to one. */
  repository: string | null;
}

class GitError extends Error {
  readonly output: string;

  constructor(message: string, output: string) {
    super(message);
    this.output = output;
  }
}

/* ---------- Describing a change in words ---------- */

const KINDS: [RegExp, string, string][] = [
  [/^content\/resources\/.+\.md$/, "note", "notes"],
  [/^content\/resources\//, "note picture", "note pictures"],
  [/^content\/subjects\//, "subject", "subjects"],
  [/^content\/semesters\//, "semester", "semesters"],
  [/^content\/settings\//, "setting", "settings"],
  [/^assets\/documents\//, "file", "files"],
  [/^assets\/images\/covers\//, "cover", "covers"],
  [/^apps\/web\/src\/icons\//, "icon", "icons"],
  [/^/, "file", "files"],
];

const kindOf = (file: string) => KINDS.find(([pattern]) => pattern.test(file))!;

/** The lines of `git status --porcelain -z`, as [what happened, file]. */
function parseStatus(output: string): [string, string][] {
  const entries = output.split("\0").filter(Boolean);
  const changes: [string, string][] = [];

  for (let at = 0; at < entries.length; at++) {
    const code = entries[at].slice(0, 2);
    const file = entries[at].slice(3);

    // A rename is followed by the name it had before: skip that.
    if (code.includes("R") || code.includes("C")) at++;
    changes.push([code, file]);
  }

  return changes;
}

/**
 * "Add note: semester-4/web-technologies/lecture-12", or for several at once
 * "Update library: 2 notes added, 1 subject changed", with every file listed
 * underneath.
 */
export function describeChanges(changes: [string, string][]) {
  const verb = (code: string) => (code.includes("?") || code.includes("A") ? "added" : code.includes("D") ? "removed" : "changed");
  const shortName = (file: string) =>
    file
      .replace(/^content\/(resources|subjects|semesters|settings)\//, "")
      .replace(/^assets\/(documents|images\/covers)\//, "")
      .replace(/^apps\/web\/src\/icons\//, "")
      .replace(/\.(md|json)$/, "");

  if (changes.length === 1) {
    const [code, file] = changes[0];
    const action = { added: "Add", removed: "Remove", changed: "Update" }[verb(code)];
    return `${action} ${kindOf(file)[1]}: ${shortName(file)}`;
  }

  const counts = new Map<string, number>();

  for (const [code, file] of changes) {
    const key = `${verb(code)}\0${kindOf(file)[1]}\0${kindOf(file)[2]}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const summary = [...counts]
    .map(([key, count]) => {
      const [how, one, many] = key.split("\0");
      return `${count} ${count === 1 ? one : many} ${how}`;
    })
    .join(", ");

  return `Update library: ${summary}\n\n${changes.map(([, file]) => `- ${file}`).join("\n")}`;
}

/* ---------- The publisher ---------- */

export interface PublisherOptions {
  /** Send changes without asking. */
  auto: boolean;
  /** How long to wait after the last change before sending. */
  delayMs?: number;
  /** How long to wait before trying again after a failure. */
  retryMs?: number;
  /** Whether this computer has a connection at all. */
  online?: () => boolean;
  /** Told whenever publishing is turned on or off, to remember it. */
  onAutoChange?: (auto: boolean) => void;
}

export class Publisher {
  readonly root: string;
  private readonly options: PublisherOptions;
  private state: PublishStatus;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<PublishStatus> | null = null;
  private again = false;
  /** Changes made offline, or left from last time: nothing goes by itself until Publish is pressed. */
  private held = false;
  /** Something was changed in this Studio: what is waiting isn't (only) left over from last time. */
  private changedSinceStart = false;
  private ready: Promise<void>;
  private readonly delayMs: number;
  private readonly retryMs: number;

  constructor(root: string, options: PublisherOptions) {
    this.root = root;
    this.options = options;
    this.delayMs = options.delayMs ?? 8000;
    this.retryMs = options.retryMs ?? 2 * 60 * 1000;
    this.state = {
      phase: "checking",
      message: "",
      auto: options.auto,
      pending: 0,
      lastPublished: null,
      repository: null,
    };

    // What is left over from last time was made offline (closing Studio
    // sends what can be sent): it waits for the Publish button.
    this.ready = this.refresh().then((status) => {
      if (status.pending > 0 && !this.changedSinceStart) this.held = true;
    });
  }

  /* ----- Asking Git ----- */

  private git(args: string[], timeout = 60_000) {
    return new Promise<string>((resolve, reject) => {
      execFile(
        "git",
        args,
        {
          cwd: this.root,
          timeout,
          windowsHide: true,
          maxBuffer: 16 * 1024 * 1024,
          // Never wait on a question typed in a terminal no one can see. (A
          // sign-in window from Git's credential manager still appears.)
          env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
        },
        (error, stdout, stderr) => {
          if (error) {
            const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
            reject(new GitError(missing ? "git-missing" : "git-failed", `${stdout}\n${stderr}`.trim()));
          } else {
            resolve(stdout);
          }
        },
      );
    });
  }

  private async tryGit(args: string[]) {
    try {
      return await this.git(args);
    } catch {
      return null;
    }
  }

  /**
   * The library's folders that Git can be asked about: ones on disk, or ones
   * it already knows (all of whose files were just removed). Git refuses a
   * folder that is neither.
   */
  private async libraryPaths() {
    const paths: string[] = [];

    for (const folder of LIBRARY_PATHS) {
      if (existsSync(path.join(this.root, folder)) || (await this.tryGit(["ls-files", "--", folder]))?.trim()) {
        paths.push(folder);
      }
    }

    return paths;
  }

  /** Changed library files not yet recorded. */
  private async changes() {
    const output = await this.git(["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", ...LIBRARY_PATHS]);
    return parseStatus(output);
  }

  /** Library files in recorded changes that aren't on GitHub yet. */
  private async unsentFiles() {
    const output = await this.tryGit(["diff", "--name-only", "--no-renames", "-z", "@{u}...HEAD", "--", ...LIBRARY_PATHS]);
    return output?.split("\0").filter(Boolean) ?? [];
  }

  /** How many changed files GitHub doesn't have, recorded or not: the same file changed twice counts once. */
  private async countPending() {
    const files = new Set([...(await this.changes()).map(([, file]) => file), ...(await this.unsentFiles())]);
    return files.size || (await this.unsent());
  }

  /** Recorded changes not yet on GitHub (0 when it can't tell). */
  private async unsent() {
    const upstream = await this.tryGit(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
    if (!upstream) return (await this.tryGit(["rev-parse", "--verify", "HEAD"])) ? 1 : 0;

    const count = await this.tryGit(["rev-list", "--count", "@{u}..HEAD"]);
    return Number(count?.trim()) || 0;
  }

  /**
   * The branch the website is built from: the one GitHub opens on, or "main".
   * Null when that can't be told (nothing sent yet, say).
   */
  private async siteBranch() {
    const opened = (await this.tryGit(["rev-parse", "--abbrev-ref", "origin/HEAD"]))?.trim();
    if (opened?.startsWith("origin/") && opened !== "origin/HEAD") return opened.slice("origin/".length);

    return (await this.tryGit(["rev-parse", "--verify", "--quiet", "refs/remotes/origin/main"])) ? "main" : null;
  }

  /** Looks at the folder again: can it publish, and is anything waiting? */
  async refresh() {
    const set = (patch: Partial<PublishStatus>) => (this.state = { ...this.state, ...patch });

    try {
      await this.git(["--version"]);
    } catch {
      set({
        phase: "unavailable",
        message: "Git isn't installed on this computer. Install it from git-scm.com, then open Studio again.",
      });
      return this.status();
    }

    if (!(await this.tryGit(["rev-parse", "--show-toplevel"]))) {
      set({
        phase: "unavailable",
        message: "This library folder isn't a Git repository yet, so it can't be published. See docs/DEPLOYMENT.md.",
      });
      return this.status();
    }

    const origin = (await this.tryGit(["remote", "get-url", "origin"]))?.trim();

    if (!origin) {
      set({
        phase: "unavailable",
        message: "This library isn't linked to a GitHub repository yet. See docs/DEPLOYMENT.md.",
      });
      return this.status();
    }

    // https://github.com/owner/name(.git) or git@github.com:owner/name(.git) → its page.
    const page = /github\.com[:/](.+?)(?:\.git)?$/.exec(origin);
    set({ repository: page ? `https://github.com/${page[1]}` : null });

    // Sending another branch would say "Published" and never change the website.
    const site = await this.siteBranch();
    const branch = (await this.tryGit(["branch", "--show-current"]))?.trim();

    if (site && branch !== site) {
      set({
        phase: "elsewhere",
        pending: (await this.changes().catch(() => [])).length,
        message: `This folder is on ${branch ? `“${branch}”` : "an older version"}, but the website is built from “${site}”. Your changes are safe here, and go out once the folder is back on “${site}”.`,
      });
      return this.status();
    }

    if (this.state.phase === "elsewhere") set({ phase: "checking", message: "" });

    try {
      const pending = await this.countPending();
      const busy = this.state.phase === "publishing" || this.state.phase === "waiting" || this.state.phase === "failed";

      set({ pending });
      // "waiting" is only ever set by schedule(), which also starts the timer.
      if (!busy || (this.state.phase === "failed" && pending === 0)) {
        // Why the last try didn't get through stays until the next one.
        set({ phase: pending === 0 ? "idle" : "pending", message: pending > 0 && this.state.phase === "pending" ? this.state.message : "" });
      }
    } catch (error) {
      set({ phase: "failed", message: explain(error) });
    }

    return this.status();
  }

  /* ----- What the app calls ----- */

  status(): PublishStatus {
    if (this.state.phase !== "pending" || this.state.message) return { ...this.state };

    // Said as things are now: the connection comes and goes while Studio is open.
    const message = !this.online
      ? "No internet. They are saved on this computer: press Publish now when you're connected."
      : this.held && this.state.auto
        ? "They are saved on this computer. Press Publish now to put them on the website."
        : "";
    return { ...this.state, message };
  }

  private get online() {
    return this.options.online?.() ?? true;
  }

  /** Whether changes are about to be sent (or are being sent) right now. */
  get busy() {
    return this.state.phase === "waiting" || this.state.phase === "publishing";
  }

  /** Whether this folder's changes would reach the website at all. */
  private get canPublish() {
    return this.state.phase !== "unavailable" && this.state.phase !== "elsewhere";
  }

  /** Something in the library changed: send it soon, if publishing automatically and nothing is waiting for the button. */
  changed() {
    this.changedSinceStart = true;
    // Noted now: by the time Git has answered, the connection may be another.
    if (!this.online) this.held = true;

    void this.ready.then(async () => {
      await this.refresh();
      if (!this.state.auto || !this.canPublish) return;

      // While sending: right after, if that gets through (publishNow).
      if (this.running) this.again = true;
      else if (this.held) this.hold(this.state.phase === "pending" ? this.state.message : "");
      else this.schedule(this.delayMs);
    });
  }

  /** Leaves the changes here until the person presses Publish. `why`: what the last try ran into. */
  private hold(why = "") {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.held = true;
    this.state = { ...this.state, phase: "pending", message: why };
  }

  setAuto(auto: boolean) {
    this.state = { ...this.state, auto };
    this.options.onAutoChange?.(auto);

    if (!auto && this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
      if (this.state.phase === "waiting") this.state = { ...this.state, phase: "pending" };
    }

    // Turning it on is asking for what is waiting to go.
    if (auto) {
      void this.ready.then(() => {
        this.held = false;
        this.changed();
      });
    }
    return this.status();
  }

  private schedule(delay: number) {
    if (this.timer) clearTimeout(this.timer);
    if (this.state.phase !== "publishing") this.state = { ...this.state, phase: "waiting", message: "" };

    this.timer = setTimeout(() => {
      this.timer = null;
      void this.publishNow();
    }, delay);
  }

  /** Records and sends everything waiting now. `asked`: the person pressed Publish, so it is tried whatever the connection looks like. */
  publishNow(asked = false): Promise<PublishStatus> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    // One at a time: a change made while sending goes out right after.
    if (this.running) {
      this.again = true;
      return this.running;
    }

    this.running = this.send(asked).finally(() => {
      this.running = null;

      if (this.again) {
        this.again = false;
        if (this.state.auto && !this.held) this.schedule(1000);
      }
    });

    return this.running;
  }

  private async send(asked: boolean): Promise<PublishStatus> {
    await this.ready;
    await this.refresh();

    if (!this.canPublish) return this.status();

    if (!asked && !this.online) {
      this.hold();
      return this.status();
    }

    this.state = { ...this.state, phase: "publishing", message: "" };

    try {
      const changes = await this.changes();

      if (changes.length > 0) {
        const paths = await this.libraryPaths();

        await this.git(["add", "--all", "--", ...paths]);
        // Only the library's paths: anything else that happens to be staged stays staged.
        await this.git(["commit", "--quiet", "-m", describeChanges(changes), "--", ...paths]);
      }

      if ((await this.unsent()) > 0) await this.push();

      this.held = false;
      this.state = {
        ...this.state,
        phase: "idle",
        message: "",
        pending: 0,
        lastPublished: new Date().toISOString(),
      };

      await this.refresh();
    } catch (error) {
      this.state = { ...this.state, phase: "failed", message: explain(error) };
      await this.refresh();

      if (unreachable(error)) this.hold(this.online ? explain(error) : "");
      else if (this.state.auto) this.retryLater();
    }

    return this.status();
  }

  private retryLater() {
    if (this.timer) clearTimeout(this.timer);

    this.timer = setTimeout(() => {
      this.timer = null;
      void this.publishNow();
    }, this.retryMs);
  }

  private async push() {
    const upstream = await this.tryGit(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);

    /*
     * Made for slow connections: the whole upload is sent in one piece (a
     * big slide file sent in small chunks is what GitHub cut off with
     * "HTTP 408"), a slow upload is not given up on unless it stalls below
     * 1 KB/s for five minutes, and Studio waits up to 20 minutes.
     */
    const slowNetwork = ["-c", "http.postBuffer=524288000", "-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=300"];
    const push = [...slowNetwork, "push", "--quiet", ...(upstream ? [] : ["--set-upstream", "origin", "HEAD"])];
    const WAIT = 20 * 60_000;

    const send = async () => {
      try {
        await this.git(push, WAIT);
      } catch (error) {
        // The connection dropped part-way: once more before giving up.
        const output = error instanceof GitError ? error.output : "";
        if (!/RPC failed|hung up|408|unexpected disconnect|early EOF|timed out/i.test(output)) throw error;
        await this.git(push, WAIT);
      }
    };

    try {
      await send();
    } catch (error) {
      const output = error instanceof GitError ? error.output : "";

      // GitHub has changes this computer doesn't (made on another computer,
      // or on github.com): bring them in under this one's, then send again.
      if (!/\b(rejected|fetch first|non-fast-forward)\b/i.test(output)) throw error;

      try {
        await this.git([...slowNetwork, "pull", "--rebase", "--autostash", "--quiet"], WAIT);
      } catch (pullError) {
        await this.tryGit(["rebase", "--abort"]);
        throw new GitError("conflict", pullError instanceof GitError ? pullError.output : "");
      }

      await send();
    }
  }
}

/* ---------- The door the screens use ---------- */

export const PUBLISH_METHODS = new Set(["publishStatus", "publishNow", "setAutoPublish"]);

/** Runs one publishing request from the screens (see PUBLISH_METHODS). */
export function handlePublish(publisher: Publisher, method: string, args: unknown[]) {
  if (method === "publishStatus") return args[0] === true ? publisher.refresh() : Promise.resolve(publisher.status());
  if (method === "publishNow") return publisher.publishNow(true);
  if (method === "setAutoPublish") return Promise.resolve(publisher.setAuto(args[0] === true));
  throw new Error(`Unknown publishing request: ${method}`);
}

/** Whether GitHub couldn't be reached at all (no internet), as opposed to refusing, or a connection dropped part-way. */
function unreachable(error: unknown) {
  if (!(error instanceof GitError) || error.message === "conflict") return false;
  if (/authentication|error: 40[13]|RPC failed|hung up|408|unexpected disconnect|early EOF/i.test(error.output)) return false;
  return /could not resolve|couldn't connect|failed to connect|timed out|unreachable|connection (refused|reset|was aborted)|no route to host/i.test(error.output);
}

/** Git's own words, turned into what the person using Studio needs to know. */
function explain(error: unknown): string {
  if (!(error instanceof GitError)) return "Publishing stopped because of an error inside Studio.";

  const output = error.output;

  if (error.message === "conflict") {
    return "GitHub has changes to the same files that this computer doesn't. Nothing was lost: open the folder in a terminal and run “git pull”, then publish again.";
  }

  if (/authentication|permission denied|error: 40[13]|could not read username|terminal prompts disabled|denied/i.test(output)) {
    return "GitHub didn't accept this computer's sign-in. Sign in to GitHub in Git once (for example with “git push” in a terminal), then publish again.";
  }

  if (/RPC failed|hung up|408|unexpected disconnect|early EOF/i.test(output)) {
    return "The connection to GitHub dropped part-way (a slow or unsteady connection). Your changes are saved here and Studio will try again by itself.";
  }

  if (/could not resolve host|unable to access|timed out|network|connection/i.test(output)) {
    return "Couldn't reach GitHub (no internet?). Your changes are saved on this computer: press Publish now when you're connected.";
  }

  if (/please tell me who you are|user\.email|user\.name/i.test(output)) {
    return "Git needs your name and email before it can record changes. In a terminal, run git config --global user.name \"Your Name\" and git config --global user.email \"you@example.com\".";
  }

  const firstLine = output.split("\n").find((line) => line.trim()) ?? "";
  return `Publishing didn't work: ${firstLine.replace(/^(fatal|error):\s*/i, "")}`.trim();
}
