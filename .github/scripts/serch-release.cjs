const { execFileSync } = require("node:child_process");
const { appendFileSync, writeFileSync } = require("node:fs");
const { releaseNotes, hasBuildChanges } = require("./serch-notes.cjs");

// Local installs already report 0.1.18. Reserve revision zero of 0.1.19 so
// the recovery build upgrades those installs and precedes 0.1.19-serch.1.
const recoveryPrefix = "v0.1.19-serch.0.";

function normalizeTag(tag) {
  return tag.startsWith(recoveryPrefix) ? "v0.1.18-serch." + tag.slice(recoveryPrefix.length) : tag;
}

function releasePlan(stable, candidate, releases, tags) {
  if (!/^v\d+\.\d+\.\d+$/.test(stable)) throw new Error("Invalid stable version");
  const prefix = stable === "v0.1.18" ? recoveryPrefix : stable + "-serch.";
  const versions = stable.slice(1).split(".").map(Number);
  let highest = 0;
  const drafts = new Set();
  const published = new Set();
  for (const tag of tags.keys()) {
    if (tag.startsWith(prefix) && /^[1-9]\d*$/.test(tag.slice(prefix.length))) {
      highest = Math.max(highest, Number(tag.slice(prefix.length)));
    }
  }
  for (const release of releases) {
    if (release.prerelease) continue;
    const tag = release.tag_name;
    const normalized = normalizeTag(tag);
    const match = /^v(\d+)\.(\d+)\.(\d+)(?:-serch\.([1-9]\d*))?$/.exec(normalized);
    if (!match) throw new Error("Unrecognized release: " + tag);
    const difference = versions.map((v, i) => v - Number(match[i + 1])).find((n) => n !== 0);
    if (difference < 0 || tag === stable) throw new Error("Refusing downgrade from " + tag);
    if (difference > 0) continue;
    if (!tags.has(tag)) throw new Error("Missing release tag " + tag);
    if (release.draft) {
      if (release.target_commitish !== tags.get(tag)) throw new Error("Review draft " + tag);
      drafts.add(tag);
    } else {
      published.add(tag);
    }
  }
  if ([...published].some((tag) => tags.get(tag) === candidate)) return null;
  if (!Number.isSafeInteger(highest + 1)) throw new Error("Invalid revision");
  // A newer custom commit may arrive after the previous run reserved a tag.
  const reserved = prefix + highest;
  if (highest && tags.get(reserved) === candidate) {
    return { tag: reserved, draft: drafts.has(reserved) };
  }
  return { tag: prefix + (highest + 1), draft: false };
}

if (require.main === module) {
  const { STABLE, EXPECTED, GITHUB_REPOSITORY, GITHUB_OUTPUT } = process.env;
  const run = (cmd, args) =>
    execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const releases = JSON.parse(
    run("gh", [
      "api",
      "repos/" + GITHUB_REPOSITORY + "/releases?per_page=100",
      "--paginate",
      "--slurp",
    ]),
  ).flat();
  const tags = new Map();
  for (const line of run("git", ["ls-remote", "--tags", "origin"]).split("\n")) {
    const match = /^([a-f0-9]{40})\s+refs\/tags\/(v[^{}^]+)(\^\{\})?$/.exec(line);
    if (match) tags.set(match[2], match[1]);
  }
  const plan = releasePlan(STABLE, EXPECTED, releases, tags);
  if (!plan) {
    console.log("Already published " + EXPECTED);
  } else {
    const last = releases
      .filter((release) => !release.prerelease && !release.draft)
      .sort((a, b) => b.published_at.localeCompare(a.published_at))[0];
    const previous = last && tags.get(last.tag_name);
    if (last && !previous) throw new Error("Missing release tag " + last.tag_name);
    const newStable = !last || normalizeTag(last.tag_name).split("-serch.")[0] !== STABLE;
    if (!newStable && !hasBuildChanges(previous, EXPECTED)) {
      console.log("Only release automation changed since " + last.tag_name);
    } else {
      const notes = releaseNotes({
        previous,
        candidate: EXPECTED,
        stable: STABLE,
        revision: process.env.REVISION,
        main: process.env.UPSTREAM_MAIN,
        upstream: newStable
          ? run("gh", ["api", "repos/pingdotgg/t3code/releases/tags/" + STABLE, "--jq", ".body"])
          : null,
      });
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, notes);
      if (process.argv[2]) writeFileSync(process.argv[2], notes);
      appendFileSync(GITHUB_OUTPUT, "tag=" + plan.tag + "\ndraft=" + plan.draft + "\n");
    }
  }
}

module.exports = { releasePlan };
