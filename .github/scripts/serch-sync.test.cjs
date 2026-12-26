const assert = require("node:assert/strict");
const { test } = require("node:test");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { releasePlan } = require("./serch-release.cjs");
const { mergeCatalog, prepare } = require("./serch-source.cjs");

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

test("real Git merges are deterministic and never auto-resolve source conflicts or advance a branch", (t) => {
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
