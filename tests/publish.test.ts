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
