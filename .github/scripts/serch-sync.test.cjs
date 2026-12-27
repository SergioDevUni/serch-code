const assert = require("node:assert/strict");
const { test } = require("node:test");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { releasePlan } = require("./serch-release.cjs");
const { releaseNotes, hasBuildChanges } = require("./serch-notes.cjs");
const { mergeCatalog, prepare } = require("./serch-source.cjs");
const { syncStatus } = require("./serch-status.cjs");

const stable = "v0.1.18";
const first = "v0.1.19-serch.0.1";
const second = "v0.1.19-serch.0.2";

test("the initial upgrade, a repeated scheduled run and a fork-only hotfix", () => {
  const releases = [{ tag_name: "v0.1.17" }];
  const tags = new Map();
  assert.equal(releasePlan(stable, "candidate", releases, tags).tag, first);
  tags.set(first, "candidate");
  releases.push({ tag_name: first });
  assert.equal(releasePlan(stable, "candidate", releases, tags), null);
  assert.equal(releasePlan(stable, "hotfix", releases, tags).tag, second);
  assert.equal(releasePlan("v0.1.19", "later", releases, tags).tag, "v0.1.19-serch.1");
  tags.set("v0.1.19-serch.1", "later");
  releases.push({ tag_name: "v0.1.19-serch.1" });
  assert.equal(releasePlan("v0.1.19", "next", releases, tags).tag, "v0.1.19-serch.2");
});

test("resumes matching drafts, skips older reservations and rejects retargeting or downgrades", () => {
  const tags = new Map([[first, "a"]]);
  const drafts = [{ tag_name: first, draft: true, target_commitish: "a" }];
  assert.deepEqual(releasePlan(stable, "a", drafts, tags), { tag: first, draft: true });
  assert.deepEqual(releasePlan(stable, "a", [], tags), { tag: first, draft: false });
  assert.deepEqual(releasePlan(stable, "b", drafts, tags), { tag: second, draft: false });
  assert.deepEqual(releasePlan(stable, "b", [], tags), { tag: second, draft: false });
  assert.throws(() => releasePlan(stable, "b", drafts, new Map([[first, "b"]])), /draft/);
  for (const tag_name of [stable, "v0.1.19-serch.1", "v0.10.1"]) {
    assert.throws(() => releasePlan(stable, "b", [{ tag_name }], tags), /downgrade/);
  }
});

const a = "aaaaaaaaaaaaaaaa";
const b = "bbbbbbbbbbbbbbbb";
const c = "cccccccccccccccc";
const json = (messages) => JSON.stringify(messages, null, 2);

test("keeps independent catalog edits, deletions and multiline values, while rejecting ambiguity", () => {
  const base = json({ [a]: "before", [b]: "delete" });
  const fork = json({ [a]: "before", [c]: ["new", ["name"]] });
  const upstream = json({ [a]: "after", [b]: "delete" });
  assert.deepEqual(JSON.parse(mergeCatalog(base, fork, upstream)), {
    [a]: "after",
    [c]: ["new", ["name"]],
  });
  assert.throws(
    () => mergeCatalog(base, fork, json({ [a]: "before", [b]: "edit" })),
    /Conflicting/,
  );
  assert.throws(() => mergeCatalog(base, json({ [a]: "fork" }), upstream), /Conflicting/);
  assert.throws(() => mergeCatalog(base, base.replace(b, a), upstream), /duplicate/);
  assert.throws(() => mergeCatalog(base, "invalid", upstream));
});

function initRepository(t) {
  const cwd = process.cwd();
  const root = mkdtempSync(join(tmpdir(), "serch-sync-"));
  t.after(() => {
    process.chdir(cwd);
    rmSync(root, { recursive: true, force: true });
  });
  process.chdir(root);
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  git("config", "user.name", "test");
  git("config", "user.email", "test@example.invalid");
  git("config", "commit.gpgsign", "false");
  git("config", "core.autocrlf", "false");
  git("config", "core.hooksPath", join(root, "no-hooks"));
  return git;
}

test("real Git merges are deterministic and never auto-resolve source conflicts or advance a branch", (t) => {
  const git = initRepository(t);
  const path = "apps/web/src/i18n/translations/en.json";
  mkdirSync("apps/web/src/i18n/translations", { recursive: true });
  const save = (source, messages) => {
    writeFileSync("source.ts", source + "\n");
    writeFileSync(path, json(messages) + "\n");
    git("add", ".");
    git("commit", "-qm", "fixture");
    return git("rev-parse", "HEAD");
  };
  const base = save("base", { [a]: "same" });
  git("checkout", "-qb", "custom");
  const fork = save("custom", { [a]: "same", [b]: "fork" });
  git("checkout", "-q", "main");
  const next = save("base", { [a]: "same", [c]: "upstream" });
  const result = prepare(fork, next, base);
  assert.deepEqual(result, prepare(fork, next, base));
  assert.equal(prepare(result.commit, next, next).commit, result.commit);
  assert.equal(git("show", result.commit + ":source.ts"), "custom");
  assert.deepEqual(JSON.parse(git("show", result.commit + ":" + path)), {
    [a]: "same",
    [b]: "fork",
    [c]: "upstream",
  });
  const conflicting = save("changed", { [a]: "same", [c]: "upstream" });
  assert.deepEqual(prepare(fork, conflicting, base).conflicts, ["source.ts"]);
  assert.throws(() => prepare(fork, base, next));
  assert.equal(git("rev-parse", "custom"), fork);
  assert.equal(git("status", "--porcelain"), "");
});

test("the updater shows only new fork and stable highlights across recovery tags and merges", (t) => {
  const git = initRepository(t);
  git("commit", "-q", "--allow-empty", "-m", "base");
  const base = git("rev-parse", "HEAD");
  git("commit", "-q", "--allow-empty", "-m", "feat: upstream subject");
  const next = git("rev-parse", "HEAD");
  git("checkout", "-qb", "custom", base);
  git("commit", "-q", "--allow-empty", "-m", "feat: previous feature");
  const fork = git("rev-parse", "HEAD");
  const snapshot = (head) =>
    git(
      "commit-tree",
      head + "^{tree}",
      "-p",
      base,
      "-m",
      "build: project Serch Code " + head + " onto v0.1.18",
    );
  const previous = snapshot(fork);
  mkdirSync(".github/scripts", { recursive: true });
  writeFileSync(".github/scripts/serch-notes.cjs", "// maintenance");
  mkdirSync(".github/workflows", { recursive: true });
  writeFileSync(".github/workflows/serch-compatibility.yml", "name: Mirror");
  writeFileSync("README.md", "Release status");
  mkdirSync("apps/desktop/src/updates", { recursive: true });
  writeFileSync("apps/desktop/src/updates/DesktopUpdates.test.ts", "// Windows feed");
  writeFileSync("apps/desktop/src/updates/updatesTestHarness.ts", "// updater fixtures");
  git("add", ".");
  git("commit", "-qm", "ci: update release notes and upstream mirror");
  assert.equal(hasBuildChanges(previous, snapshot(git("rev-parse", "HEAD"))), false);
  writeFileSync("source.ts", "new feature");
  git("add", ".");
  git(
    "commit",
    "-qam",
    "feat(web): internal title",
    "-m",
    "Release-note: Usage — See your session cost.",
  );
  git("commit", "-q", "--allow-empty", "-m", "fix(release): update workflow permissions");
  git("commit", "-q", "--allow-empty", "-m", "fix: keep the last tab open (#42)");
  const candidate = snapshot(git("rev-parse", "HEAD"));
  assert.equal(hasBuildChanges(previous, candidate), true);
  const range = { previous, candidate, stable, revision: base, main: next };
  const forkOnly = releaseNotes({ ...range, upstream: null });
  const recovery = { tag_name: first, body: forkOnly };
  assert.equal(syncStatus(recovery, base), "up to date");
  assert.equal(syncStatus(recovery, next), "pending");
  assert.equal(syncStatus({ body: "" }, base), "unverified");
  assert.match(
    forkOnly,
    /^- \*\*Serch Code\*\* — Keep the last tab open\.\n- \*\*Usage\*\* — See your session cost\./,
  );
  assert.doesNotMatch(forkOnly, /internal title|maintenance|#42|previous feature|permissions/);
  git(
    "merge",
    "-q",
    "main",
    "-m",
    "merge: integrate stable",
    "-m",
    "Release-note: Sync — Resume your session.",
  );
  const both = releaseNotes({
    ...range,
    candidate: git("rev-parse", "HEAD"),
    revision: next,
    upstream: "- **Tray.** Keep agents running.\n\n<details>\n- raw commit",
  });
  assert.match(
    both,
    /\*\*Tray\*\* — Keep agents running\.\n\n<details>\n<summary>Full changelog<\/summary>/,
  );
  assert.match(both, /\*\*Sync\*\* — Resume your session\./);
  assert.doesNotMatch(both, /raw commit|upstream subject|previous feature/);
});
