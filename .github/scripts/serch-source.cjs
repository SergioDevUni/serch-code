const { execFileSync, spawnSync } = require("node:child_process");
const { mkdtempSync, rmSync, appendFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { isDeepStrictEqual } = require("node:util");

const stable18 = "54edf6af83e72fefa86c2977afdd762b9075101c";
const integrated18 = "89559876e06f3337036d60095b4a1de5dc2775e9";
const catalog = /^apps\/(?:web|mobile|desktop)\/src\/i18n\/translations\/[\w-]+\.json$/;
const gitOptions = { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 };

function git(args, options) {
  return execFileSync("git", args, { ...gitOptions, ...options }).trimEnd();
}

// Keep GT's original formatting, including multiline ICU messages. Decline unknown formats.
function entries(source) {
  const parsed = JSON.parse(source);
  const blocks = source.slice(2, -2).split(/,\n(?=  "[0-9a-f]{16}": )/);
  if (
    !source.startsWith("{\n") ||
    !source.endsWith("\n}") ||
    blocks.length !== Object.keys(parsed).length
  ) {
    throw new Error("Unexpected or duplicate catalog keys");
  }
  const result = new Map();
  for (const block of blocks) {
    const match = /^  "([0-9a-f]{16})": /.exec(block);
    const key = match?.[1];
    if (!key || result.has(key) || !Object.hasOwn(parsed, key))
      throw new Error("Invalid catalog entry");
    const value = JSON.parse(block.slice(match[0].length));
    if (!isDeepStrictEqual(value, parsed[key])) throw new Error("Invalid catalog value");
    result.set(key, { value, block });
  }
  return result;
}

function mergeCatalog(base, ours, theirs) {
  const [before, fork, upstream] = [base, ours, theirs].map((text) => entries(text.trimEnd()));
  const output = [];
  for (const key of new Set([...upstream.keys(), ...fork.keys()])) {
    const a = before.get(key);
    const b = fork.get(key);
    const c = upstream.get(key);
    let selected;
    if (isDeepStrictEqual(b?.value, c?.value) || isDeepStrictEqual(b?.value, a?.value)) {
      selected = c;
    } else if (isDeepStrictEqual(c?.value, a?.value)) {
      selected = b;
    } else {
      throw new Error("Conflicting translation for " + key);
    }
    if (selected) output.push(selected.block);
  }
  return "{\n" + output.join(",\n") + "\n}\n";
}

function changedCatalogs(base, ref) {
  return new Set(
    git([
      "diff",
      "--name-only",
      "--no-renames",
      "-z",
      base,
      ref,
      "--",
      "apps/*/src/i18n/translations/*.json",
    ])
      .split("\0")
      .filter((path) => catalog.test(path)),
  );
}

function replaceFiles(tree, files) {
  const dir = mkdtempSync(join(tmpdir(), "serch-index-"));
  const env = { ...process.env, GIT_INDEX_FILE: join(dir, "index") };
  try {
    git(["read-tree", tree], { env });
    for (const [path, content] of files) {
      const blob = git(["hash-object", "-w", "--stdin"], { input: content });
      git(["update-index", "--cacheinfo", "100644," + blob + "," + path], { env });
    }
    return git(["write-tree"], { env });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function commit(tree, parents, message, revision) {
  const date = git(["show", "-s", "--format=%cI", revision]);
  const env = { ...process.env };
  for (const role of ["AUTHOR", "COMMITTER"]) {
    env["GIT_" + role + "_NAME"] = "Serch Code";
    env["GIT_" + role + "_EMAIL"] = "41898282+github-actions[bot]@users.noreply.github.com";
    env["GIT_" + role + "_DATE"] = date;
  }
  return git(["commit-tree", tree, ...parents.flatMap((p) => ["-p", p]), "-m", message], { env });
}

// 0.1.18 predates a scan test in the 72 unreleased commits already merged into custom.
// Its mock gained one fork-only method. Exclude just that edit along with the absent test.
function recoveryBase() {
  const file = "apps/server/src/usage/UsageService.test.ts";
  const source = git(["show", integrated18 + ":" + file]);
  const needle = "Effect.suspend(() => otherSource),\n";
  if (source.split(needle).length !== 2) throw new Error("Unexpected scan fixture");
  const adjusted = source.replace(
    needle,
    needle + "            session: () => Effect.undefined,\n",
  );
  // Keep custom's release-note timeouts. Reverting them would require workflow
  // write permission just to tag the otherwise unrelated Windows snapshot.
  const workflow = ".github/workflows/release.yml";
  const tree = replaceFiles(integrated18, [
    [file, adjusted + "\n"],
    [workflow, git(["show", stable18 + ":" + workflow]) + "\n"],
  ]);
  return commit(tree, [integrated18], "0.1.18 projection base", stable18);
}

function prepare(head, revision, upstream) {
  const recovery = revision === stable18 && upstream === integrated18;
  if (upstream && !recovery) git(["merge-base", "--is-ancestor", upstream, revision]);
  if (!recovery && git(["merge-base", head, revision]) === revision) {
    return { commit: head, recovery, conflicts: [] };
  }
  const base = recovery ? recoveryBase() : git(["merge-base", head, revision]);
  const args = ["merge-tree", "--write-tree", "--name-only", "-z"];
  if (recovery) args.push("--merge-base=" + base);
  const result = spawnSync("git", [...args, head, revision], gitOptions);
  if (result.error) throw result.error;
  if (result.status !== 0 && result.status !== 1) throw new Error(result.stderr);
  const [tree, ...paths] = result.stdout.split("\0");
  const conflicts = [];
  const resolved = [];
  if (result.status === 1 && !paths[0]) throw new Error("Missing conflicting paths");
  const unresolved = new Set(paths.slice(0, paths.indexOf("")));
  // Git can merge different lines of the same ICU value without flagging a conflict.
  const upstreamCatalogs = changedCatalogs(base, revision);
  const shared = [...changedCatalogs(base, head)].filter((path) => upstreamCatalogs.has(path));
  for (const path of new Set([...unresolved, ...shared])) {
    if (!catalog.test(path)) {
      conflicts.push(path);
      continue;
    }
    try {
      const inputs = [base, head, revision].map((ref) => {
        if (!git(["ls-tree", ref, "--", path]).startsWith("100644 blob ")) {
          throw new Error("Expected an existing regular catalog");
        }
        return git(["show", ref + ":" + path]);
      });
      const merged = mergeCatalog(...inputs);
      if (unresolved.has(path)) {
        resolved.push([path, merged]);
      } else {
        const clean = git(["show", tree + ":" + path]);
        entries(clean);
        if (!isDeepStrictEqual(JSON.parse(clean), JSON.parse(merged))) {
          throw new Error("Text merge disagrees with the catalog keys");
        }
      }
    } catch (error) {
      console.error(path, error.message);
      conflicts.push(path);
    }
  }
  if (conflicts.length) return { recovery, conflicts };
  const merged = resolved.length ? replaceFiles(tree, resolved) : tree;
  const candidate = recovery
    ? commit(merged, [revision], "build: project Serch Code " + head + " onto v0.1.18", revision)
    : commit(merged, [head, revision], "merge: integrate upstream " + revision, revision);
  return { commit: candidate, recovery, conflicts };
}

if (require.main === module) {
  const {
    GITHUB_SHA: head,
    RELEASE_SHA: revision,
    UPSTREAM_MAIN: main,
    GITHUB_OUTPUT,
  } = process.env;
  for (const sha of [head, revision, ...(main ? [main] : [])]) {
    if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Invalid commit ID");
  }
  if (git(["rev-parse", "HEAD"]) !== head) throw new Error("Checkout changed");
  if (main) git(["merge-base", "--is-ancestor", revision, main]);
  const result = prepare(head, revision, main && git(["merge-base", head, main]));
  appendFileSync(GITHUB_OUTPUT, "recovery=" + result.recovery + "\n");
  if (result.conflicts.length) {
    console.error("Merge conflicts:", JSON.stringify(result.conflicts));
    appendFileSync(GITHUB_OUTPUT, "conflicts=" + JSON.stringify(result.conflicts) + "\n");
  } else {
    git(["checkout", "--detach", result.commit]);
    appendFileSync(GITHUB_OUTPUT, "commit=" + result.commit + "\n");
  }
}

module.exports = { mergeCatalog, prepare };
