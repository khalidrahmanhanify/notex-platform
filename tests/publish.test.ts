/**
 * Publishing from Studio: a change in the library reaches "GitHub", and
 * nothing else in the folder goes with it.
 *
 * "GitHub" here is a bare repository in a temporary folder, so these tests
 * never touch the network or the real repository.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { describeChanges, Publisher } from "../apps/studio/electron/services/publish.ts";

const scratch = mkdtempSync(path.join(tmpdir(), "notex-publish-"));
after(() => rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

const write = (root: string, file: string, text: string) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), text);
};

/** A library with one commit, linked to its own empty "GitHub". */
function makeLibrary(name: string) {
  const remote = path.join(scratch, `${name}-github.git`);
  const root = path.join(scratch, name);

  git(scratch, "init", "--quiet", "--bare", "--initial-branch=main", remote);
  mkdirSync(root);
  git(root, "init", "--quiet", "--initial-branch=main");
  git(root, "config", "user.name", "Test");
  git(root, "config", "user.email", "test@example.com");
  git(root, "config", "commit.gpgsign", "false");
  git(root, "remote", "add", "origin", remote);

  write(root, "content/semesters/semester-1.json", "{}\n");
  write(root, "README.md", "first\n");
  git(root, "add", "--all");
  git(root, "commit", "--quiet", "-m", "Start");
  git(root, "push", "--quiet", "--set-upstream", "origin", "main");

  return { root, remote };
}

test("a change is described in words", () => {
  assert.equal(
    describeChanges([["??", "content/resources/semester-4/web-technologies/lecture-12.md"]]),
    "Add note: semester-4/web-technologies/lecture-12",
  );
  assert.equal(describeChanges([[" M", "content/subjects/semester-4/dba.json"]]), "Update subject: semester-4/dba");

  const many = describeChanges([
    ["??", "content/resources/s/a/lecture-1.md"],
    ["??", "content/resources/s/a/lecture-2.md"],
    [" D", "assets/documents/s/a/old.pdf"],
  ]);
  assert.match(many, /^Update library: 2 notes added, 1 file removed\n\n- content\/resources\/s\/a\/lecture-1\.md/);
});

test("publishing sends the library's changes and leaves everything else alone", async () => {
  const { root, remote } = makeLibrary("library");
  const publisher = new Publisher(root, { auto: false });

  write(root, "content/resources/semester-1/maths/lecture-1.md", "---\ntitle: One\n---\n\nHello\n");
  write(root, "README.md", "changed by hand, not part of the library\n");
  git(root, "add", "README.md"); // even something already staged stays out

  const before = await publisher.refresh();
  assert.equal(before.phase, "pending");
  assert.equal(before.pending, 1);

  const after = await publisher.publishNow();
  assert.equal(after.phase, "idle", after.message);
  assert.ok(after.lastPublished);

  assert.equal(git(remote, "log", "-1", "--format=%s", "main"), "Add note: semester-1/maths/lecture-1");
  assert.deepEqual(git(remote, "show", "--name-only", "--format=", "main").split("\n"), [
    "content/resources/semester-1/maths/lecture-1.md",
  ]);

  // The hand-made change is untouched, and still staged.
  assert.equal(git(root, "status", "--porcelain", "README.md"), "M  README.md");
});

test("with publishing on, a burst of changes goes out as one update", async () => {
  const { root, remote } = makeLibrary("auto");
  const publisher = new Publisher(root, { auto: true, delayMs: 300 });

  const until = async (phase: string) => {
    for (let waited = 0; publisher.status().phase !== phase && waited < 10_000; waited += 25) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return publisher.status();
  };

  write(root, "content/semesters/semester-2.json", "{}\n");
  publisher.changed();
  write(root, "content/semesters/semester-3.json", "{}\n");
  publisher.changed();

  assert.equal((await until("waiting")).phase, "waiting");

  const done = await until("idle");
  assert.equal(done.phase, "idle", done.message);
  assert.equal(git(remote, "rev-list", "--count", "main"), "2");
  assert.equal(git(remote, "log", "-1", "--format=%s", "main"), "Update library: 2 semesters added");
});

test("changes made on GitHub meanwhile are brought in, not overwritten", async () => {
  const { root, remote } = makeLibrary("behind");

  // Another computer adds a semester and pushes it first.
  const other = path.join(scratch, "behind-other");
  git(scratch, "clone", "--quiet", remote, other);
  git(other, "config", "user.name", "Other");
  git(other, "config", "user.email", "other@example.com");
  write(other, "content/semesters/semester-9.json", "{}\n");
  git(other, "add", "--all");
  git(other, "commit", "--quiet", "-m", "From elsewhere");
  git(other, "push", "--quiet");

  write(root, "content/semesters/semester-2.json", "{}\n");
  const result = await new Publisher(root, { auto: false }).publishNow();

  assert.equal(result.phase, "idle", result.message);
  assert.equal(git(remote, "log", "--format=%s", "main"), "Add semester: semester-2\nFrom elsewhere\nStart");
});

test("a folder that can't publish says why, and sends nothing", async () => {
  const root = path.join(scratch, "not-a-repository");
  mkdirSync(path.join(root, "content", "semesters"), { recursive: true });

  const status = await new Publisher(root, { auto: true }).publishNow();
  assert.equal(status.phase, "unavailable");
  assert.match(status.message, /isn't a Git repository/);
});

test("on a branch the website isn't built from, nothing is sent and Studio says so", async () => {
  const { root, remote } = makeLibrary("elsewhere");
  git(root, "switch", "--quiet", "-c", "new-design");
  write(root, "content/semesters/semester-2.json", "{}\n");

  const publisher = new Publisher(root, { auto: true, delayMs: 50 });
  publisher.changed();
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const status = await publisher.publishNow();
  assert.equal(status.phase, "elsewhere");
  assert.equal(status.pending, 1);
  assert.match(status.message, /new-design/);
  assert.equal(status.lastPublished, null);
  assert.equal(git(remote, "branch", "--format=%(refname:short)"), "main");
  assert.equal(git(remote, "rev-list", "--count", "main"), "1");
  assert.match(git(root, "status", "--porcelain"), /semester-2/);

  // Back on the site's branch, it goes out as usual.
  git(root, "switch", "--quiet", "main");
  const after = await publisher.publishNow();
  assert.equal(after.phase, "idle", after.message);
  assert.equal(git(remote, "log", "-1", "--format=%s", "main"), "Add semester: semester-2");
});

/* ---------- Without internet ---------- */

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const sent = (remote: string) => Number(git(remote, "rev-list", "--count", "main"));

/** Waits until something is so (or ten seconds pass: Git can be slow to start on Windows). */
async function until(what: () => boolean) {
  for (const end = Date.now() + 10_000; !what() && Date.now() < end; ) await pause(25);
}

test("changes made without internet stay on this computer until Publish is pressed", async () => {
  const { root, remote } = makeLibrary("offline");
  let online = false;
  const publisher = new Publisher(root, { auto: true, delayMs: 50, retryMs: 50, online: () => online });

  write(root, "content/semesters/semester-2.json", "{}\n");
  publisher.changed();
  write(root, "content/semesters/semester-3.json", "{}\n");
  publisher.changed();
  await until(() => publisher.status().pending === 2);
  await pause(300);

  assert.equal(publisher.status().phase, "pending");
  assert.equal(publisher.status().pending, 2);
  assert.match(publisher.status().message, /No internet/);
  assert.equal(publisher.busy, false, "closing Studio has nothing to wait for");
  assert.equal(git(root, "rev-list", "--count", "HEAD"), "1", "nothing is even recorded yet");

  // The internet is back: still nothing by itself, not even after another change.
  online = true;
  assert.match(publisher.status().message, /Press Publish now/);
  write(root, "content/semesters/semester-4.json", "{}\n");
  publisher.changed();
  await until(() => publisher.status().pending === 3);
  await pause(300);
  assert.equal(sent(remote), 1);

  const done = await publisher.publishNow(true);
  assert.equal(done.phase, "idle", done.message);
  assert.equal(git(remote, "log", "-1", "--format=%s", "main"), "Update library: 3 semesters added");

  // From here on, changes go out by themselves again.
  write(root, "content/semesters/semester-5.json", "{}\n");
  publisher.changed();
  await until(() => sent(remote) === 3);
  assert.equal(git(remote, "log", "-1", "--format=%s", "main"), "Add semester: semester-5");
});

test("they still wait for Publish after Studio was closed and opened again", async () => {
  const { root, remote } = makeLibrary("offline-reopened");
  write(root, "content/semesters/semester-2.json", "{}\n");

  const publisher = new Publisher(root, { auto: true, delayMs: 50, retryMs: 50, online: () => true });
  await until(() => publisher.status().phase === "pending");
  await pause(1800);

  assert.equal(publisher.status().phase, "pending");
  assert.match(publisher.status().message, /Press Publish now/);
  assert.equal(sent(remote), 1);

  assert.equal((await publisher.publishNow(true)).phase, "idle");
  assert.equal(sent(remote), 2);
});

test("a computer that only seems connected: nothing is lost, and nothing is tried again by itself", async () => {
  const { root, remote } = makeLibrary("offline-seems-connected");
  const publisher = new Publisher(root, { auto: true, delayMs: 50, retryMs: 50, online: () => true });
  git(root, "remote", "set-url", "origin", "https://github.invalid/owner/library.git");

  write(root, "content/semesters/semester-2.json", "{}\n");
  write(root, "content/semesters/semester-3.json", "{}\n");
  publisher.changed();
  await until(() => publisher.status().phase === "publishing");
  await until(() => publisher.status().phase === "pending");

  assert.equal(publisher.status().phase, "pending");
  assert.match(publisher.status().message, /Couldn't reach GitHub/);
  assert.equal(publisher.status().pending, 2, "still counted as two changes, though recorded as one");
  await pause(300);
  assert.equal(publisher.status().phase, "pending");

  // Pressing Publish while it is still away says the same; once it's back, everything goes.
  assert.match((await publisher.publishNow(true)).message, /Couldn't reach GitHub/);
  git(root, "remote", "set-url", "origin", remote);
  assert.equal((await publisher.publishNow(true)).phase, "idle");
  assert.equal(git(remote, "log", "-1", "--format=%s", "main"), "Update library: 2 semesters added");
});

test("turning automatic publishing on sends what is waiting", async () => {
  const { root, remote } = makeLibrary("offline-auto-on");
  write(root, "content/semesters/semester-2.json", "{}\n");

  const publisher = new Publisher(root, { auto: false, delayMs: 50, online: () => true });
  await publisher.refresh();
  assert.equal(publisher.status().phase, "pending");

  publisher.setAuto(true);
  await until(() => sent(remote) === 2);
  assert.equal(sent(remote), 2);
});

test("the first try after the internet went away mid-wait keeps the changes here", async () => {
  const { root, remote } = makeLibrary("offline-mid-wait");
  let online = true;
  const publisher = new Publisher(root, { auto: true, delayMs: 400, retryMs: 50, online: () => online });

  write(root, "content/semesters/semester-2.json", "{}\n");
  publisher.changed();
  await until(() => publisher.status().phase === "waiting");
  online = false;
  await until(() => publisher.status().phase === "pending");
  await pause(200);

  assert.equal(publisher.status().phase, "pending");
  assert.match(publisher.status().message, /No internet/);
  assert.equal(git(root, "rev-list", "--count", "HEAD"), "1");
  assert.equal(sent(remote), 1);
});

test("a change made while the waiting ones are being published goes out right after them", async () => {
  const { root, remote } = makeLibrary("offline-during");
  // A slow "GitHub": it takes a moment to accept what is sent.
  writeFileSync(path.join(remote, "hooks", "pre-receive"), "#!/bin/sh\nsleep 2\n", { mode: 0o755 });
  write(root, "content/semesters/semester-2.json", "{}\n");

  const publisher = new Publisher(root, { auto: true, delayMs: 50, online: () => true });
  await until(() => /Press Publish now/.test(publisher.status().message));

  const publishing = publisher.publishNow(true);
  await until(() => git(root, "rev-list", "--count", "HEAD") === "2");
  write(root, "content/semesters/semester-3.json", "{}\n");
  publisher.changed();
  await pause(700);
  assert.equal(publisher.status().phase, "publishing", "still says so while it is");

  await publishing;
  await until(() => sent(remote) === 3);
  assert.equal(git(remote, "log", "-1", "--format=%s", "main"), "Add semester: semester-3");
});
