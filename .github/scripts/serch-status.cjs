const { execFileSync } = require("node:child_process");
const { writeFileSync } = require("node:fs");

function api(path) {
  return JSON.parse(execFileSync("gh", ["api", "repos/" + path], { encoding: "utf8" }));
}

function syncStatus(windows, revision) {
  // The recovery builds use a newer version prefix than their actual upstream base.
  const source = windows.body?.match(
    /\[Upstream source\]\(https:\/\/github\.com\/pingdotgg\/t3code\/commit\/([a-f0-9]{40})\)/,
  );
  if (!source || !revision) return "unverified";
  return source[1] === revision ? "up to date" : "pending";
}

function badge(file, label, value, color) {
  const left = label.length * 7 + 16;
  const right = value.length * 7 + 16;
  const width = left + right;
  writeFileSync(
    file,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="22" role="img" aria-label="${label}: ${value}">
  <rect width="${width}" height="22" rx="4" fill="${color}"/>
  <path fill="#303846" d="M4 0H${left}V22H4Q0 22 0 18V4Q0 0 4 0"/>
  <g fill="white" font-family="DejaVu Sans Mono,monospace" font-size="11" text-anchor="middle">
    <text x="${left / 2}" y="15">${label}</text>
    <text x="${left + right / 2}" y="15">${value}</text>
  </g>
</svg>\n`,
  );
}

if (require.main === module) {
  const stable = api("pingdotgg/t3code/releases/latest").tag_name;
  const windows = api("SergioDevUni/serch-code/releases/latest");
  if (
    !/^v\d+\.\d+\.\d+$/.test(stable) ||
    !/^v\d+\.\d+\.\d+-serch\.\d+(?:\.\d+)?$/.test(windows.tag_name)
  ) {
    throw new Error("Unexpected release tag");
  }
  const { sha } = api("pingdotgg/t3code/commits/" + stable);
  const { state } = api("SergioDevUni/serch-code/actions/workflows/serch-windows.yml");
  const status = syncStatus(windows, sha);
  const enabled = state === "active";
  badge("stable.svg", "T3 Code stable", stable, "#3561a5");
  badge("windows.svg", "Serch Code", windows.tag_name, "#5c47aa");
  badge("sync.svg", "Stable sync", status, status === "up to date" ? "#167453" : "#985510");
  badge(
    "updates.svg",
    "Auto updates",
    enabled ? "enabled" : "paused",
    enabled ? "#167453" : "#985510",
  );
}

module.exports = { syncStatus };
