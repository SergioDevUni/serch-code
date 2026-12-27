const { execFileSync } = require("node:child_process");

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).trimEnd();
}

function hasBuildChanges(previous, candidate) {
  return Boolean(
    git(
      "diff",
      "--name-only",
      previous,
      candidate,
      "--",
      ".",
      ":(exclude).github/scripts/serch-*.cjs",
      ":(exclude).github/workflows/serch-compatibility.yml",
      ":(exclude).github/workflows/serch-windows.yml",
      ":(exclude)README.md",
      ":(exclude)apps/desktop/src/updates/DesktopUpdates.test.ts",
      ":(exclude)apps/desktop/src/updates/updatesTestHarness.ts",
      ":(exclude)docs/operations/fork-updates.md",
    ),
  );
}

// Recovery tags are snapshots parented to upstream. Compare their original
// custom commits to avoid repeating the entire fork history on every release.
function forkSource(commit) {
  const subject = git("show", "-s", "--format=%s", commit);
  return /^build: project Serch Code ([a-f0-9]{40}) onto v0\.1\.18$/.exec(subject)?.[1] ?? commit;
}

function plain(text) {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+by @\S+ in https?:\/\/\S+$/, "")
    .replace(/\s*\(#\d+\)$/, "")
    .replace(/https?:\/\/\S+|[<>\x60*\\[\]#]/g, "")
    .replace(/@/g, "@\u200b")
    .replace(/\s+/g, " ")
    .trim();
}

function highlight(text, fallback) {
  const parts = /^(?:\*\*([^*]+)\*\*|(.{1,55}?) —)\s+(.+)$/.exec(text.trim());
  const label = plain(parts?.[1] ?? parts?.[2] ?? fallback)
    .replace(/[.:]$/, "")
    .slice(0, 55);
  const detail = plain(parts?.[3] ?? text).replace(/^—\s*/, "");
  if (!detail) return "";
  const sentence = detail[0].toUpperCase() + detail.slice(1);
  const body = sentence.length > 150 ? sentence.slice(0, 147).trimEnd() + "…" : sentence;
  return "- **" + (label || fallback) + "** — " + body + (/[.!?…]$/.test(body) ? "" : ".");
}

function customHighlights(entry) {
  const [subject, ...notes] = entry.split("\n").filter(Boolean);
  if (notes.length) return notes.map((line) => highlight(line, "Serch Code"));
  const match = /^(?:feat|fix|perf|revert)(?:\(([^)]+)\))?!?:\s*(.+)$/i.exec(subject);
  if (!match || /^(build|ci|deps|release|scripts|test)$/i.test(match[1])) return [];
  if (/\b(?:refactor|helpers?|fixtures?|typecheck|workflows?)\b/i.test(match[2])) return [];
  return [highlight(match[2], "Serch Code")];
}

function releaseNotes({ previous, candidate, stable, revision, main, upstream }) {
  const head = forkSource(candidate);
  const base = previous && forkSource(previous);
  const history = git(
    "log",
    "-z",
    "--format=%s%n%(trailers:key=Release-note,valueonly)",
    head,
    "^" + main,
    ...(base ? ["^" + base] : []),
  );
  const custom = [...new Set(history.split("\0").flatMap(customHighlights).filter(Boolean))];
  const official = new Set();
  if (upstream !== null) {
    const summary = upstream.split(/<details\b|^##\s+(?:what's changed|full changelog)/im)[0];
    for (const line of summary.split(/\r?\n/)) {
      const item = /^[-*]\s+(.+)/.exec(line.trim());
      if (!item) continue;
      const note = highlight(item[1], "T3 Code");
      if (note && !custom.includes(note)) official.add(note);
    }
    if (!official.size) {
      official.add(
        highlight("Includes the latest stable changes from T3 Code " + stable, "T3 Code"),
      );
    }
  }
  const items = custom.slice(0, 7 - Math.min(3, official.size));
  items.push(...[...official].slice(0, 7 - items.length));
  if (!items.length)
    items.push(highlight("Updated the Windows build based on T3 Code " + stable, "Serch Code"));

  const fork = "https://github.com/SergioDevUni/serch-code";
  const t3 = "https://github.com/pingdotgg/t3code";
  // Desktop shows only the bullets preceding this exact disclosure.
  return [
    ...items,
    "",
    "<details>",
    "<summary>Full changelog</summary>",
    "",
    ...(base && base !== head
      ? ["- [Serch Code changes](" + fork + "/compare/" + base + "..." + head + ")"]
      : []),
    "- [T3 Code " + stable + "](" + t3 + "/releases/tag/" + stable + ")",
    "- [Windows build source](" +
      fork +
      "/commit/" +
      candidate +
      ") · [Upstream source](" +
      t3 +
      "/commit/" +
      revision +
      ")",
    "",
    "Unofficial Windows x64 fork. The installer is unsigned.",
    "",
    "</details>",
    "",
  ].join("\n");
}

module.exports = { releaseNotes, hasBuildChanges };
