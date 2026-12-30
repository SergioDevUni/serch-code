#!/usr/bin/env node
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeModule from "node:module";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_SETTLE_MS = 350;
const DEFAULT_VIEWPORT = { width: 1280, height: 800 };

const THEME_STORAGE_KEY = "t3code:theme";
const THEME_APPEARANCE_MODE_STORAGE_KEY = "t3code:theme-appearance-mode";
const THEME_FOLLOW_SYSTEM_STORAGE_KEY = "t3code:theme-follow-system";
const THEME_HALVES_STORAGE_KEY = "t3code:theme-halves:v1";
const PRIORITY_SIDEBAR_STORAGE_KEY = "serch-code:priority-sidebar";

function loadPlaywright() {
  const req = NodeModule.createRequire(
    new URL("../../../../apps/web/package.json", import.meta.url),
  );
  return req("playwright");
}

function shouldDisableSandbox() {
  // oxlint-disable-next-line t3code/no-global-process-runtime -- standalone skill CLI outside Effect runtime
  return NodeOS.platform() === "win32" || process.env.T3CODE_SERVER_BROWSER_SANDBOX === "0";
}

function sanitizeFileSegment(name) {
  const cleaned = String(name ?? "shot")
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "shot";
}

function redactUrl(raw) {
  if (!raw) return raw;
  try {
    const parsed = new URL(raw);
    const sensitive = /(?:^|[?&#])(token|pair|auth|code)=/i.test(raw) || parsed.hash.length > 1;
    if (sensitive || parsed.search.length > 0) {
      return `${parsed.origin}${parsed.pathname}${parsed.search ? "?<redacted>" : ""}`;
    }
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return String(raw)
      .replace(/([?&#](?:token|pair|auth|code)=)[^&#\s]+/gi, "$1<redacted>")
      .replace(/#.*$/, "");
  }
}

function buildThemeStorageEntries(theme, mode, prioritySidebar) {
  const entries = {
    [THEME_FOLLOW_SYSTEM_STORAGE_KEY]: "false",
    [THEME_HALVES_STORAGE_KEY]: null,
  };

  if (mode === "light" || mode === "dark") {
    entries[THEME_APPEARANCE_MODE_STORAGE_KEY] = mode;
  }

  if (theme === "default") {
    entries[THEME_STORAGE_KEY] = mode === "dark" ? "dark" : "light";
  } else if (typeof theme === "string" && theme.length > 0) {
    entries[THEME_STORAGE_KEY] = theme;
  }

  if (typeof prioritySidebar === "boolean") {
    entries[PRIORITY_SIDEBAR_STORAGE_KEY] = String(prioritySidebar);
  }

  return entries;
}

function expandPreset(presetName) {
  const themes = [
    { theme: "default", labelPrefix: "Default" },
    { theme: "serch-horizon", labelPrefix: "Horizon" },
    { theme: "serch-horizon-planet", labelPrefix: "Horizon Planet" },
  ];
  const modes = ["light", "dark"];

  const themeShots = [];
  for (const { theme, labelPrefix } of themes) {
    for (const mode of modes) {
      themeShots.push({
        name: `${theme}-${mode}`,
        label: `${labelPrefix} · ${mode}`,
        theme,
        mode,
        viewport: { width: 1280, height: 800 },
      });
    }
  }

  const responsiveShots = [
    {
      name: "serch-horizon-planet-dark-1280",
      label: "Horizon Planet · dark · 1280px",
      theme: "serch-horizon-planet",
      mode: "dark",
      viewport: { width: 1280, height: 800 },
    },
    {
      name: "serch-horizon-planet-dark-375",
      label: "Horizon Planet · dark · 375px",
      theme: "serch-horizon-planet",
      mode: "dark",
      viewport: { width: 375, height: 812 },
    },
    {
      name: "serch-horizon-planet-dark-320",
      label: "Horizon Planet · dark · 320px",
      theme: "serch-horizon-planet",
      mode: "dark",
      viewport: { width: 320, height: 800 },
    },
  ];

  if (presetName === "themes") return themeShots;
  if (presetName === "responsive") return responsiveShots;
  if (presetName === "full") {
    return [...themeShots, responsiveShots[1], responsiveShots[2]];
  }
  throw new Error(`Unknown preset "${presetName}". Expected themes, responsive, or full.`);
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      positionals.push(token);
      continue;
    }
    const eqIdx = token.indexOf("=");
    if (eqIdx !== -1) {
      flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      continue;
    }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[key] = next;
      i++;
    } else {
      flags[key] = true;
    }
  }
  return { positionals, flags };
}

function parseOptionalBool(value) {
  if (value === undefined) return undefined;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  throw new Error(`Invalid boolean value: ${value}`);
}

function parsePositiveInt(value, fallback) {
  if (value === undefined) return fallback;
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Expected positive integer, got: ${value}`);
  }
  return parsed;
}

function parsePositiveFloat(value, fallback) {
  if (value === undefined) return fallback;
  const parsed = Number.parseFloat(String(value));
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Expected positive number, got: ${value}`);
  }
  return parsed;
}

function parseSize(raw, fallback = { width: 720, height: 720 }) {
  if (raw === undefined) return fallback;
  const match = /^\s*(\d+)x(\d+)\s*$/i.exec(String(raw));
  if (!match) {
    throw new Error(`Expected WxH size (e.g. 720x720), got: ${raw}`);
  }
  const width = Number.parseInt(match[1], 10);
  const height = Number.parseInt(match[2], 10);
  if (width <= 0 || height <= 0 || width % 2 !== 0 || height % 2 !== 0) {
    throw new Error(`Size must be positive even integers for yuv420p, got: ${raw}`);
  }
  return { width, height };
}

function parseProbeTimes(raw) {
  if (raw === undefined || raw === false || raw === true) return [];
  return String(raw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const n = Number.parseFloat(s);
      if (!Number.isFinite(n) || n < 0) {
        throw new Error(`Invalid probe timestamp: ${s}`);
      }
      return n;
    });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function waitForUiSettle(page, settleMs) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const finish = () => requestAnimationFrame(() => requestAnimationFrame(resolve));
        if (document.fonts?.ready) {
          void document.fonts.ready.then(finish, finish);
        } else {
          finish();
        }
      }),
  );
  if (settleMs > 0) {
    await page.waitForTimeout(settleMs);
  }
}

async function waitForNetworkQuiet(page, timeoutMs) {
  try {
    await page.waitForLoadState("networkidle", { timeout: Math.min(timeoutMs, 2500) });
  } catch {
    // Dev servers keep WebSocket/HMR connections open; fall through after brief quiet window.
  }
}

async function runStep(page, step, defaultTimeoutMs) {
  const timeout = step.timeoutMs ?? defaultTimeoutMs;
  switch (step.action) {
    case "click":
      await page
        .locator(step.selector)
        .first()
        .click({
          timeout,
          force: Boolean(step.force),
        });
      return;
    case "fill":
      await page
        .locator(step.selector)
        .first()
        .fill(String(step.value ?? ""), { timeout });
      return;
    case "press":
      if (step.selector) {
        await page.locator(step.selector).first().press(step.key, { timeout });
      } else {
        await page.keyboard.press(step.key);
      }
      return;
    case "hover":
      await page.locator(step.selector).first().hover({ timeout });
      return;
    case "wait":
      await page.waitForTimeout(step.ms ?? 250);
      return;
    case "waitFor":
      await page
        .locator(step.selector)
        .first()
        .waitFor({
          state: step.state ?? "visible",
          timeout,
        });
      return;
    case "eval":
      await page.evaluate((expr) => {
        return new Function(`return (${expr})`)();
      }, step.expression);
      return;
    default:
      throw new Error(`Unsupported step action: ${step.action}`);
  }
}

async function launchBrowser() {
  const { chromium } = loadPlaywright();
  return chromium.launch({
    headless: true,
    chromiumSandbox: !shouldDisableSandbox(),
  });
}

async function renderContactSheet({
  outPath,
  files,
  cols = 4,
  tileWidth = 360,
  title = "UI Proof Sheet",
}) {
  if (!files || files.length === 0) {
    throw new Error("No PNG files provided for contact sheet.");
  }
  NodeFS.mkdirSync(NodePath.dirname(outPath), { recursive: true });

  const tiles = files.map((item) => {
    const filePath = typeof item === "string" ? item : item.path;
    const label =
      typeof item === "string"
        ? NodePath.basename(item)
        : item.label || NodePath.basename(filePath);
    const bytes = NodeFS.readFileSync(filePath);
    return {
      label,
      dataUrl: `data:image/png;base64,${bytes.toString("base64")}`,
    };
  });

  const gridCols = Math.max(1, Math.min(cols, tiles.length));
  const width = Math.max(640, gridCols * tileWidth + (gridCols + 1) * 16 + 32);

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 16px;
    background: #0d1016;
    color: #e6ebf2;
    font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 12px;
    font-size: 13px;
    color: #9ba7b8;
  }
  h1 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: #f3f6fa;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(${gridCols}, minmax(0, 1fr));
    gap: 14px;
    align-items: start;
  }
  figure {
    margin: 0;
    background: #151a24;
    border: 1px solid #263042;
    border-radius: 8px;
    overflow: hidden;
  }
  img {
    display: block;
    width: 100%;
    height: auto;
    background: #0a0c10;
  }
  figcaption {
    padding: 7px 10px;
    font-size: 12px;
    line-height: 1.35;
    border-top: 1px solid #263042;
    word-break: break-word;
  }
</style>
</head>
<body>
  <header>
    <h1>${escapeHtml(title)}</h1>
    <span>${tiles.length} capture${tiles.length === 1 ? "" : "s"}</span>
  </header>
  <div class="grid">
    ${tiles
      .map(
        (t) => `<figure>
      <img src="${t.dataUrl}" alt="${escapeHtml(t.label)}" />
      <figcaption>${escapeHtml(t.label)}</figcaption>
    </figure>`,
      )
      .join("\n")}
  </div>
</body>
</html>`;

  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() =>
      Promise.all([...document.images].map((img) => img.decode().catch(() => {}))),
    );
    await page.screenshot({ path: outPath, fullPage: true });
  } finally {
    await browser.close();
  }

  const stat = NodeFS.statSync(outPath);
  return {
    out: outPath,
    count: tiles.length,
    cols: gridCols,
    tileWidth,
    bytes: stat.size,
  };
}

function mediaKindForFile(fileName) {
  const lower = String(fileName ?? "").toLowerCase();
  if (lower.endsWith(".mp4")) return "video";
  if (lower.endsWith(".gif")) return "gif";
  if (lower.endsWith(".png")) return "image";
  return null;
}

function mimeTypeForFile(fileName) {
  const lower = String(fileName ?? "").toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".gif")) return "image/gif";
  return "image/png";
}

function fileStem(fileName) {
  return String(fileName ?? "").replace(/\.(png|mp4|gif)$/i, "");
}

function loadCaptureSide(dirPath) {
  if (!dirPath) return [];
  if (!NodeFS.existsSync(dirPath)) {
    throw new Error(`Capture directory does not exist: ${dirPath}`);
  }

  const items = [];
  const seenFiles = new Set();
  const byLowerStem = new Map();

  const manifestPath = NodePath.join(dirPath, "manifest.json");
  if (NodeFS.existsSync(manifestPath)) {
    const manifest = JSON.parse(NodeFS.readFileSync(manifestPath, "utf8"));
    if (Array.isArray(manifest.shots)) {
      for (const shot of manifest.shots) {
        const file = String(shot.file || `${sanitizeFileSegment(shot.name)}.png`);
        const filePath = NodePath.join(dirPath, file);
        const kind = mediaKindForFile(file);
        if (!kind || !NodeFS.existsSync(filePath)) continue;
        const name = String(shot.name || fileStem(file));
        const entry = {
          name,
          label: String(shot.label || name),
          file,
          path: filePath,
          kind,
          companionGif: null,
          theme: shot.theme ?? null,
          mode: shot.mode ?? null,
          viewport: shot.viewport ?? null,
        };
        items.push(entry);
        seenFiles.add(file.toLowerCase());
        byLowerStem.set(fileStem(file).toLowerCase(), entry);
      }
    }
  }

  const extraByStem = new Map();
  for (const file of NodeFS.readdirSync(dirPath).sort()) {
    const lower = file.toLowerCase();
    if (seenFiles.has(lower)) continue;
    const kind = mediaKindForFile(file);
    if (!kind) continue;
    if (lower === "proof-sheet.png" || lower.startsWith("compare")) continue;
    const stem = fileStem(file);
    const lowerStem = stem.toLowerCase();

    const existing = byLowerStem.get(lowerStem);
    if (existing && existing.kind === "video" && kind === "gif" && !existing.companionGif) {
      existing.companionGif = NodePath.join(dirPath, file);
      continue;
    }

    const group = extraByStem.get(lowerStem) ?? { stem, png: null, mp4: null, gif: null };
    if (kind === "image") group.png = file;
    else if (kind === "video") group.mp4 = file;
    else if (kind === "gif") group.gif = file;
    extraByStem.set(lowerStem, group);
  }

  for (const group of extraByStem.values()) {
    if (group.mp4) {
      items.push({
        name: group.stem,
        label: group.stem,
        file: group.mp4,
        path: NodePath.join(dirPath, group.mp4),
        kind: "video",
        companionGif: group.gif ? NodePath.join(dirPath, group.gif) : null,
        theme: null,
        mode: null,
        viewport: null,
      });
    } else if (group.gif) {
      items.push({
        name: group.stem,
        label: group.stem,
        file: group.gif,
        path: NodePath.join(dirPath, group.gif),
        kind: "gif",
        companionGif: null,
        theme: null,
        mode: null,
        viewport: null,
      });
    }
    if (group.png) {
      items.push({
        name: group.stem,
        label: group.stem,
        file: group.png,
        path: NodePath.join(dirPath, group.png),
        kind: "image",
        companionGif: null,
        theme: null,
        mode: null,
        viewport: null,
      });
    }
  }

  return items;
}

function pairComparisonShots(beforeShots, afterShots) {
  const afterByKey = new Map();
  for (const shot of afterShots) {
    afterByKey.set(shot.name, shot);
    const lowerStem = fileStem(shot.file).toLowerCase();
    if (!afterByKey.has(lowerStem)) {
      afterByKey.set(lowerStem, shot);
    }
  }

  const usedAfter = new Set();
  const pairs = [];

  for (const before of beforeShots) {
    const lowerStem = fileStem(before.file).toLowerCase();
    const match = afterByKey.get(before.name) ?? afterByKey.get(lowerStem) ?? null;
    if (match) usedAfter.add(match);
    const meta = match ?? before;
    pairs.push({
      name: meta.name,
      label: meta.label,
      before,
      after: match,
      status: match ? "matched" : "before-only",
      theme: meta.theme ?? before.theme ?? null,
      mode: meta.mode ?? before.mode ?? null,
      viewport: meta.viewport ?? before.viewport ?? null,
    });
  }

  for (const after of afterShots) {
    if (usedAfter.has(after)) continue;
    pairs.push({
      name: after.name,
      label: after.label,
      before: null,
      after,
      status: "after-only",
      theme: after.theme ?? null,
      mode: after.mode ?? null,
      viewport: after.viewport ?? null,
    });
  }

  return pairs;
}

function formatMediaSrc(filePath, outDir, embed) {
  if (embed) {
    const bytes = NodeFS.readFileSync(filePath);
    return `data:${mimeTypeForFile(filePath)};base64,${bytes.toString("base64")}`;
  }
  return NodePath.relative(outDir, filePath).replaceAll("\\", "/");
}

function generateCompareGallery({
  beforeDir,
  afterDir,
  outPath,
  title = "Before / After Comparison",
  summary = "",
  embed = false,
}) {
  if (!outPath) throw new Error("--out is required for compare");
  if (!beforeDir && !afterDir) {
    throw new Error("At least one of --before or --after is required");
  }

  const beforeShots = loadCaptureSide(beforeDir);
  const afterShots = loadCaptureSide(afterDir);
  const pairs = pairComparisonShots(beforeShots, afterShots);
  if (pairs.length === 0) {
    throw new Error("No PNG, MP4, or GIF captures found to compare.");
  }

  const outDir = NodePath.dirname(outPath);
  NodeFS.mkdirSync(outDir, { recursive: true });

  const serializedShots = pairs.map((pair, idx) => ({
    id: idx,
    name: pair.name,
    label: pair.label,
    status: pair.status,
    theme: pair.theme,
    mode: pair.mode,
    viewport:
      pair.viewport && pair.viewport.width && pair.viewport.height
        ? `${pair.viewport.width}x${pair.viewport.height}`
        : null,
    beforeSrc: pair.before ? formatMediaSrc(pair.before.path, outDir, embed) : null,
    afterSrc: pair.after ? formatMediaSrc(pair.after.path, outDir, embed) : null,
    beforeRel: pair.before
      ? NodePath.relative(outDir, pair.before.path).replaceAll("\\", "/")
      : null,
    afterRel: pair.after ? NodePath.relative(outDir, pair.after.path).replaceAll("\\", "/") : null,
    beforeKind: pair.before ? pair.before.kind : null,
    afterKind: pair.after ? pair.after.kind : null,
    beforeGifRel: pair.before?.companionGif
      ? NodePath.relative(outDir, pair.before.companionGif).replaceAll("\\", "/")
      : null,
    afterGifRel: pair.after?.companionGif
      ? NodePath.relative(outDir, pair.after.companionGif).replaceAll("\\", "/")
      : null,
  }));

  const counts = {
    total: serializedShots.length,
    matched: serializedShots.filter((s) => s.status === "matched").length,
    beforeOnly: serializedShots.filter((s) => s.status === "before-only").length,
    afterOnly: serializedShots.filter((s) => s.status === "after-only").length,
  };

  const countParts = [`${counts.matched} matched`];
  if (counts.afterOnly > 0) countParts.push(`${counts.afterOnly} new`);
  if (counts.beforeOnly > 0) countParts.push(`${counts.beforeOnly} removed`);

  const payloadJson = JSON.stringify({
    title,
    summary,
    shots: serializedShots,
  }).replaceAll("<", "\\u003c");

  const html = `<!doctype html>
<html lang="en" data-viewer-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  :root {
    --bg: #0c0e13;
    --surface: #141821;
    --surface-2: #1b212d;
    --border: #273041;
    --text: #eef2f8;
    --muted: #93a0b4;
    --accent: #4c8dff;
    --new-bg: rgba(34, 197, 94, 0.14);
    --new-fg: #4ade80;
    --removed-bg: rgba(245, 158, 11, 0.15);
    --removed-fg: #fbbf24;
  }
  [data-viewer-theme="light"] {
    --bg: #f4f6f9;
    --surface: #ffffff;
    --surface-2: #eef2f6;
    --border: #d7dee8;
    --text: #111827;
    --muted: #526075;
    --accent: #2563eb;
    --new-bg: rgba(22, 163, 74, 0.12);
    --new-fg: #15803d;
    --removed-bg: rgba(217, 119, 6, 0.12);
    --removed-fg: #b45309;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif;
    line-height: 1.45;
  }
  .topbar {
    position: sticky;
    top: 0;
    z-index: 10;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    padding: 14px 20px;
  }
  .topbar-row {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }
  h1 { margin: 0; font-size: 16px; font-weight: 600; }
  .summary { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
  .meta-line { font-size: 12px; color: var(--muted); margin-top: 2px; }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-top: 10px;
  }
  .seg {
    display: inline-flex;
    border: 1px solid var(--border);
    border-radius: 7px;
    overflow: hidden;
    background: var(--surface-2);
  }
  button {
    font: inherit;
    font-size: 12px;
    color: var(--text);
    background: transparent;
    border: 0;
    padding: 6px 10px;
    cursor: pointer;
  }
  .seg button + button { border-left: 1px solid var(--border); }
  .seg button[aria-pressed="true"] {
    background: var(--accent);
    color: #fff;
    font-weight: 500;
  }
  .btn {
    border: 1px solid var(--border);
    border-radius: 7px;
    background: var(--surface-2);
    padding: 6px 10px;
  }
  .btn:hover, button:hover { opacity: 0.92; }
  .filters { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .chip {
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 4px 10px;
    font-size: 12px;
    background: var(--surface-2);
  }
  .chip[aria-pressed="true"] {
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }
  main { padding: 18px 20px 40px; max-width: 1480px; margin: 0 auto; }
  .cards { display: grid; gap: 18px; }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    overflow: hidden;
  }
  .card-head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
    border-bottom: 1px solid var(--border);
  }
  .card-title { font-size: 14px; font-weight: 600; }
  .pills { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .pill {
    font-size: 11px;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--muted);
  }
  .pill.new { background: var(--new-bg); color: var(--new-fg); border-color: transparent; }
  .pill.removed { background: var(--removed-bg); color: var(--removed-fg); border-color: transparent; }
  .card-body { padding: 14px; }
  .pair-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  @media (max-width: 820px) {
    .pair-grid { grid-template-columns: 1fr; }
  }
  .pane {
    margin: 0;
    border: 1px solid var(--border);
    border-radius: 8px;
    overflow: hidden;
    background: var(--surface-2);
  }
  .pane-head {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    font-size: 11px;
    color: var(--muted);
    border-bottom: 1px solid var(--border);
  }
  .pane-head code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
  .img-btn {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: #090b0f;
    cursor: zoom-in;
  }
  .img-btn img { display: block; width: 100%; height: auto; }
  .video-frame { background: #090b0f; }
  .video-frame video { display: block; width: 100%; height: auto; }
  .zoom-pill {
    font-size: 11px;
    padding: 1px 7px;
    border-radius: 5px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
  }
  .gif-note {
    padding: 5px 10px;
    font-size: 11px;
    color: var(--muted);
    border-top: 1px solid var(--border);
  }
  .gif-note code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
  .missing-side {
    padding: 36px 16px;
    text-align: center;
    font-size: 12px;
    color: var(--muted);
  }
  .slider-wrap {
    position: relative;
    border: 1px solid var(--border);
    border-radius: 8px;
    overflow: hidden;
    background: #090b0f;
  }
  .slider-wrap img { display: block; width: 100%; height: auto; user-select: none; }
  .slider-top {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
  .slider-bar {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 8px;
    font-size: 12px;
    color: var(--muted);
  }
  .slider-bar input[type="range"] { flex: 1; }
  .notes { padding: 0 14px 12px; }
  .notes summary { font-size: 12px; color: var(--muted); cursor: pointer; }
  .notes textarea {
    width: 100%;
    margin-top: 8px;
    padding: 8px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: 12px;
    resize: vertical;
  }
  dialog {
    max-width: min(94vw, 1360px);
    width: 100%;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--surface);
    color: var(--text);
  }
  dialog::backdrop { background: rgba(0, 0, 0, 0.72); }
  .dlg-head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
    border-bottom: 1px solid var(--border);
  }
  .dlg-body { padding: 12px; text-align: center; background: #090b0f; }
  .dlg-body img, .dlg-body video { max-width: 100%; max-height: 78vh; height: auto; border-radius: 4px; }
  .export-box { padding: 14px; }
  .export-box textarea {
    width: 100%;
    min-height: 220px;
    padding: 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface-2);
    color: var(--text);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
  }
  @media (prefers-reduced-motion: reduce) {
    * { scroll-behavior: auto !important; transition: none !important; }
  }
</style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-row">
      <div>
        <h1>${escapeHtml(title)}</h1>
        ${summary ? `<p class="summary">${escapeHtml(summary)}</p>` : ""}
        <div class="meta-line">${escapeHtml(countParts.join(" · "))} (${counts.total} total)</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <button type="button" class="btn" id="theme-toggle">Light theme</button>
        <button type="button" class="btn" id="copy-notes">Copy notes (Markdown)</button>
      </div>
    </div>
    <div class="controls">
      <div class="seg" role="group" aria-label="View mode" id="mode-seg">
        <button type="button" data-mode="side" aria-pressed="true">Side by side</button>
        <button type="button" data-mode="slider" aria-pressed="false">Slider</button>
        <button type="button" data-mode="before" aria-pressed="false">Before</button>
        <button type="button" data-mode="after" aria-pressed="false">After</button>
      </div>
      <div class="filters" id="filters"></div>
    </div>
  </header>
  <main>
    <div class="cards" id="cards"></div>
  </main>
  <dialog id="lightbox" aria-label="Zoomed capture">
    <div class="dlg-head">
      <strong id="lb-title"></strong>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
        <div class="seg" role="group" aria-label="Lightbox side">
          <button type="button" id="lb-before" aria-pressed="false">Before (B)</button>
          <button type="button" id="lb-after" aria-pressed="true">After (A)</button>
        </div>
        <button type="button" class="btn" id="lb-prev">Prev</button>
        <button type="button" class="btn" id="lb-next">Next</button>
        <button type="button" class="btn" id="lb-close">Close</button>
      </div>
    </div>
    <div class="dlg-body"><img id="lb-img" alt="" /><video id="lb-video" autoplay loop muted playsinline controls hidden></video></div>
  </dialog>
  <dialog id="export-dialog" aria-label="Review notes">
    <div class="dlg-head">
      <strong>Review notes (Markdown)</strong>
      <button type="button" class="btn" id="export-close">Close</button>
    </div>
    <div class="export-box">
      <textarea id="export-text" readonly></textarea>
    </div>
  </dialog>
  <script id="compare-data" type="application/json">${payloadJson}</script>
  <script>
    const DATA = JSON.parse(document.getElementById("compare-data").textContent);
    const STORAGE_KEY = "serch-compare:" + DATA.title + ":" + location.pathname;
    let notes = {};
    try {
      notes = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch {}
    function saveNotes() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(notes)); } catch {}
    }

    let viewMode = "side";
    let activeThemeFilter = "all";
    let activeModeFilter = "all";
    let activeViewportFilter = "all";
    let lbIndex = -1;
    let lbSide = "after";

    function esc(s) {
      return String(s ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
    }

    function uniqueValues(key) {
      return [...new Set(DATA.shots.map((s) => s[key]).filter(Boolean))];
    }

    function visibleShots() {
      return DATA.shots.filter((s) => {
        if (activeThemeFilter !== "all" && s.theme !== activeThemeFilter) return false;
        if (activeModeFilter !== "all" && s.mode !== activeModeFilter) return false;
        if (activeViewportFilter !== "all" && s.viewport !== activeViewportFilter) return false;
        return true;
      });
    }

    function renderFilters() {
      const el = document.getElementById("filters");
      const groups = [
        ["theme", activeThemeFilter, (v) => { activeThemeFilter = v; renderCards(); }],
        ["mode", activeModeFilter, (v) => { activeModeFilter = v; renderCards(); }],
        ["viewport", activeViewportFilter, (v) => { activeViewportFilter = v; renderCards(); }],
      ];
      el.innerHTML = "";
      for (const [key, current, setter] of groups) {
        const vals = uniqueValues(key);
        if (vals.length <= 1) continue;
        const allBtn = document.createElement("button");
        allBtn.type = "button";
        allBtn.className = "chip";
        allBtn.textContent = "All " + key + "s";
        allBtn.setAttribute("aria-pressed", String(current === "all"));
        allBtn.onclick = () => { setter("all"); renderFilters(); };
        el.appendChild(allBtn);
        for (const val of vals) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "chip";
          b.textContent = val;
          b.setAttribute("aria-pressed", String(current === val));
          b.onclick = () => { setter(val); renderFilters(); };
          el.appendChild(b);
        }
      }
    }

    function paneHtml(shot, side, idx) {
      const src = side === "before" ? shot.beforeSrc : shot.afterSrc;
      const rel = side === "before" ? shot.beforeRel : shot.afterRel;
      const kind = side === "before" ? shot.beforeKind : shot.afterKind;
      const gifRel = side === "before" ? shot.beforeGifRel : shot.afterGifRel;
      const heading = side === "before" ? "Before" : "After";
      if (!src) {
        return '<div class="pane"><div class="pane-head"><span>' + heading + '</span></div><div class="missing-side">Not captured in ' + heading.toLowerCase() + '</div></div>';
      }
      if (kind === "video") {
        return '<figure class="pane"><figcaption class="pane-head"><span>' + heading + '</span>' +
          '<span style="display:flex;gap:6px;align-items:center;">' +
          (rel ? '<code>' + esc(rel) + '</code>' : '') +
          '<button type="button" class="zoom-pill" data-zoom="' + idx + '" data-side="' + side + '">Zoom</button>' +
          '</span></figcaption>' +
          '<div class="video-frame"><video src="' + esc(src) + '" autoplay loop muted playsinline controls preload="metadata"></video></div>' +
          (gifRel ? '<div class="gif-note">GIF: <code>' + esc(gifRel) + '</code></div>' : '') +
          '</figure>';
      }
      return '<figure class="pane"><figcaption class="pane-head"><span>' + heading + '</span>' +
        (rel ? '<code>' + esc(rel) + '</code>' : '') +
        '</figcaption><button type="button" class="img-btn" data-zoom="' + idx + '" data-side="' + side + '" aria-label="Zoom ' + esc(shot.label) + ' ' + heading + '"><img src="' + esc(src) + '" alt="' + esc(shot.label + ' ' + heading) + '" loading="lazy" /></button></figure>';
    }

    function cardBodyHtml(shot, idx) {
      if (viewMode === "before") return paneHtml(shot, "before", idx);
      if (viewMode === "after") return paneHtml(shot, "after", idx);
      if (viewMode === "slider" && shot.beforeSrc && shot.afterSrc && shot.beforeKind !== "video" && shot.afterKind !== "video") {
        return '<div class="slider-box" data-slider="' + idx + '">' +
          '<div class="slider-wrap">' +
          '<img src="' + esc(shot.beforeSrc) + '" alt="' + esc(shot.label + ' Before') + '" />' +
          '<div class="slider-top" style="clip-path:inset(0 0 0 50%);"><img src="' + esc(shot.afterSrc) + '" alt="' + esc(shot.label + ' After') + '" /></div>' +
          '</div>' +
          '<div class="slider-bar"><span>Before</span><input type="range" min="0" max="100" value="50" aria-label="Compare slider for ' + esc(shot.label) + '" /><span>After</span></div>' +
          '</div>';
      }
      return '<div class="pair-grid">' + paneHtml(shot, "before", idx) + paneHtml(shot, "after", idx) + '</div>';
    }

    function renderCards() {
      const list = visibleShots();
      const container = document.getElementById("cards");
      if (list.length === 0) {
        container.innerHTML = '<div class="card"><div class="card-body">No captures match the active filters.</div></div>';
        return;
      }
      container.innerHTML = list.map((shot, idx) => {
        const pills = [];
        if (shot.status === "after-only") pills.push('<span class="pill new">New</span>');
        if (shot.status === "before-only") pills.push('<span class="pill removed">Removed</span>');
        if (shot.beforeKind === "video" || shot.afterKind === "video") pills.push('<span class="pill">Video</span>');
        else if (shot.beforeKind === "gif" || shot.afterKind === "gif") pills.push('<span class="pill">GIF</span>');
        if (shot.theme) pills.push('<span class="pill">' + esc(shot.theme) + '</span>');
        if (shot.mode) pills.push('<span class="pill">' + esc(shot.mode) + '</span>');
        if (shot.viewport) pills.push('<span class="pill">' + esc(shot.viewport) + '</span>');
        const syncBtn = shot.beforeKind === "video" && shot.afterKind === "video" && viewMode === "side"
          ? '<button type="button" class="zoom-pill" data-sync-video>Replay synced</button>'
          : '';
        const noteVal = notes[shot.name] || "";
        return '<section class="card" data-shot="' + esc(shot.name) + '">' +
          '<div class="card-head"><span class="card-title">' + esc(shot.label) + '</span><div class="pills">' + syncBtn + pills.join("") + '</div></div>' +
          '<div class="card-body">' + cardBodyHtml(shot, idx) + '</div>' +
          '<details class="notes"' + (noteVal ? ' open' : '') + '><summary>Note</summary>' +
          '<textarea data-note="' + esc(shot.name) + '" rows="2" placeholder="Add review or marketing note...">' + esc(noteVal) + '</textarea></details>' +
          '</section>';
      }).join("");

      container.querySelectorAll("[data-zoom]").forEach((btn) => {
        btn.onclick = () => openLightbox(Number(btn.dataset.zoom), btn.dataset.side);
      });
      container.querySelectorAll("[data-sync-video]").forEach((btn) => {
        btn.onclick = () => {
          const card = btn.closest(".card");
          if (!card) return;
          card.querySelectorAll("video").forEach((v) => {
            try { v.currentTime = 0; } catch {}
            v.play().catch(() => {});
          });
        };
      });
      container.querySelectorAll("[data-slider]").forEach((box) => {
        const range = box.querySelector('input[type="range"]');
        const top = box.querySelector(".slider-top");
        range.oninput = () => {
          top.style.clipPath = "inset(0 0 0 " + range.value + "%)";
        };
      });
      container.querySelectorAll("textarea[data-note]").forEach((ta) => {
        ta.oninput = () => {
          const val = ta.value;
          if (val.trim()) notes[ta.dataset.note] = val;
          else delete notes[ta.dataset.note];
          saveNotes();
        };
      });
    }

    function updateLightbox() {
      const list = visibleShots();
      const shot = list[lbIndex];
      if (!shot) return;
      if (lbSide === "after" && !shot.afterSrc && shot.beforeSrc) lbSide = "before";
      if (lbSide === "before" && !shot.beforeSrc && shot.afterSrc) lbSide = "after";
      const src = lbSide === "before" ? shot.beforeSrc : shot.afterSrc;
      const kind = lbSide === "before" ? shot.beforeKind : shot.afterKind;
      document.getElementById("lb-title").textContent = shot.label + " · " + (lbSide === "before" ? "Before" : "After");
      const img = document.getElementById("lb-img");
      const video = document.getElementById("lb-video");
      if (kind === "video") {
        img.hidden = true;
        img.removeAttribute("src");
        video.hidden = false;
        video.src = src || "";
        video.play().catch(() => {});
      } else {
        video.pause();
        video.hidden = true;
        video.removeAttribute("src");
        img.hidden = false;
        img.src = src || "";
        img.alt = shot.label + " " + lbSide;
      }
      const bBtn = document.getElementById("lb-before");
      const aBtn = document.getElementById("lb-after");
      bBtn.disabled = !shot.beforeSrc;
      aBtn.disabled = !shot.afterSrc;
      bBtn.setAttribute("aria-pressed", String(lbSide === "before"));
      aBtn.setAttribute("aria-pressed", String(lbSide === "after"));
    }

    function openLightbox(idx, side) {
      lbIndex = idx;
      lbSide = side || "after";
      updateLightbox();
      const dlg = document.getElementById("lightbox");
      if (!dlg.open) dlg.showModal();
    }

    document.getElementById("mode-seg").querySelectorAll("button").forEach((btn) => {
      btn.onclick = () => {
        viewMode = btn.dataset.mode;
        document.getElementById("mode-seg").querySelectorAll("button").forEach((b) => {
          b.setAttribute("aria-pressed", String(b === btn));
        });
        renderCards();
      };
    });

    document.getElementById("theme-toggle").onclick = (e) => {
      const root = document.documentElement;
      const next = root.getAttribute("data-viewer-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-viewer-theme", next);
      e.target.textContent = next === "dark" ? "Light theme" : "Dark theme";
    };

    document.getElementById("lb-before").onclick = () => { lbSide = "before"; updateLightbox(); };
    document.getElementById("lb-after").onclick = () => { lbSide = "after"; updateLightbox(); };
    document.getElementById("lb-prev").onclick = () => {
      const n = visibleShots().length;
      if (n > 0) { lbIndex = (lbIndex - 1 + n) % n; updateLightbox(); }
    };
    document.getElementById("lb-next").onclick = () => {
      const n = visibleShots().length;
      if (n > 0) { lbIndex = (lbIndex + 1) % n; updateLightbox(); }
    };
    document.getElementById("lb-close").onclick = () => document.getElementById("lightbox").close();
    document.getElementById("lightbox").addEventListener("close", () => {
      const video = document.getElementById("lb-video");
      video.pause();
      video.removeAttribute("src");
    });
    document.getElementById("export-close").onclick = () => document.getElementById("export-dialog").close();

    document.addEventListener("keydown", (e) => {
      const dlg = document.getElementById("lightbox");
      if (!dlg.open) return;
      if (e.key === "ArrowLeft") document.getElementById("lb-prev").click();
      else if (e.key === "ArrowRight") document.getElementById("lb-next").click();
      else if (e.key === "b" || e.key === "B") { lbSide = "before"; updateLightbox(); }
      else if (e.key === "a" || e.key === "A") { lbSide = "after"; updateLightbox(); }
    });

    document.getElementById("copy-notes").onclick = async () => {
      const lines = ["# " + DATA.title, ""];
      if (DATA.summary) lines.push(DATA.summary, "");
      for (const s of DATA.shots) {
        const note = (notes[s.name] || "").trim();
        if (!note) continue;
        lines.push("- **" + s.label + "** (" + s.status + "): " + note);
      }
      if (lines.length <= 3) lines.push("_No notes recorded._");
      const md = lines.join("\\n");
      let copied = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(md);
          copied = true;
        }
      } catch {}
      if (copied) {
        const btn = document.getElementById("copy-notes");
        const prev = btn.textContent;
        btn.textContent = "Copied!";
        setTimeout(() => { btn.textContent = prev; }, 1400);
      } else {
        document.getElementById("export-text").value = md;
        document.getElementById("export-dialog").showModal();
      }
    };

    renderFilters();
    renderCards();
  </script>
</body>
</html>`;

  NodeFS.writeFileSync(outPath, html, "utf8");
  const stat = NodeFS.statSync(outPath);
  return {
    out: outPath,
    ...counts,
    embed,
    bytes: stat.size,
  };
}

async function runBatch(options) {
  const {
    url,
    outDir,
    shots,
    defaults = {},
    cols = 3,
    tileWidth = 420,
    makeSheet = true,
    title = "Serch UI Batch Capture",
  } = options;

  if (!url) throw new Error("--url is required (either via CLI or manifest.url)");
  if (!outDir) throw new Error("--out is required");
  if (!Array.isArray(shots) || shots.length === 0) {
    throw new Error("No shots configured to capture.");
  }

  NodeFS.mkdirSync(outDir, { recursive: true });
  const baseUrl = new URL(url);
  const timeoutMs = defaults.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const defaultSettleMs = defaults.settleMs ?? DEFAULT_SETTLE_MS;
  const results = [];

  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      viewport: defaults.viewport ?? DEFAULT_VIEWPORT,
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(timeoutMs);

    await page.goto(url, { waitUntil: "domcontentloaded", timeout: Math.max(timeoutMs, 15000) });
    await waitForNetworkQuiet(page, timeoutMs);

    for (const shot of shots) {
      const viewport = shot.viewport ?? defaults.viewport ?? DEFAULT_VIEWPORT;
      await page.setViewportSize(viewport);

      if (shot.mode === "light" || shot.mode === "dark") {
        await page.emulateMedia({ colorScheme: shot.mode });
      }

      if (shot.path) {
        const targetUrl = new URL(shot.path, baseUrl.origin).toString();
        await page.goto(targetUrl, {
          waitUntil: "domcontentloaded",
          timeout: Math.max(timeoutMs, 15000),
        });
        await waitForNetworkQuiet(page, timeoutMs);
      }

      const storageUpdates = {
        ...buildThemeStorageEntries(
          shot.theme,
          shot.mode,
          shot.prioritySidebar ?? defaults.prioritySidebar,
        ),
        ...shot.localStorage,
      };

      const changed = await page.evaluate((updates) => {
        let dirty = false;
        for (const [key, value] of Object.entries(updates)) {
          if (value === null || value === undefined) {
            if (window.localStorage.getItem(key) !== null) {
              window.localStorage.removeItem(key);
              dirty = true;
            }
          } else {
            const nextVal = String(value);
            if (window.localStorage.getItem(key) !== nextVal) {
              window.localStorage.setItem(key, nextVal);
              dirty = true;
            }
          }
        }
        return dirty;
      }, storageUpdates);

      if (changed) {
        await page.reload({ waitUntil: "domcontentloaded", timeout: Math.max(timeoutMs, 15000) });
        await waitForNetworkQuiet(page, timeoutMs);
      }

      const waitForSelector = shot.waitForSelector ?? defaults.waitForSelector;
      if (waitForSelector) {
        await page
          .locator(waitForSelector)
          .first()
          .waitFor({ state: "visible", timeout: timeoutMs });
      }

      if (Array.isArray(shot.steps)) {
        for (const step of shot.steps) {
          await runStep(page, step, timeoutMs);
        }
      }

      await waitForUiSettle(page, shot.settleMs ?? defaultSettleMs);

      const fileName = `${sanitizeFileSegment(shot.name)}.png`;
      const filePath = NodePath.join(outDir, fileName);

      if (shot.selector) {
        await page
          .locator(shot.selector)
          .first()
          .screenshot({ path: filePath, timeout: timeoutMs });
      } else {
        await page.screenshot({
          path: filePath,
          fullPage: Boolean(shot.fullPage),
          clip: shot.clip,
          timeout: timeoutMs,
        });
      }

      const stat = NodeFS.statSync(filePath);
      results.push({
        name: shot.name,
        label: shot.label ?? shot.name,
        file: fileName,
        path: filePath,
        theme: shot.theme ?? null,
        mode: shot.mode ?? null,
        viewport,
        bytes: stat.size,
      });
    }
  } finally {
    await browser.close();
  }

  let sheet = null;
  if (makeSheet) {
    const sheetPath = NodePath.join(outDir, "proof-sheet.png");
    sheet = await renderContactSheet({
      outPath: sheetPath,
      files: results.map((r) => ({ path: r.path, label: r.label })),
      cols,
      tileWidth,
      title,
    });
  }

  const manifestPath = NodePath.join(outDir, "manifest.json");
  const manifest = {
    url: redactUrl(url),
    capturedAt: new Date().toISOString(),
    shots: results.map(({ path: _path, ...rest }) => rest),
    sheet: sheet
      ? { file: NodePath.basename(sheet.out), bytes: sheet.bytes, count: sheet.count }
      : null,
  };
  NodeFS.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  return {
    outDir,
    manifest: manifestPath,
    count: results.length,
    shots: manifest.shots,
    sheet,
  };
}

function assert(cond, message) {
  if (!cond) throw new Error(`Assertion failed: ${message}`);
}

function assertPngMagic(filePath) {
  const buf = NodeFS.readFileSync(filePath);
  assert(
    buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47,
    `Expected PNG magic bytes in ${filePath}`,
  );
}

async function runSelfTest() {
  const defLight = buildThemeStorageEntries("default", "light");
  assert(defLight[THEME_STORAGE_KEY] === "light", "default light theme key");
  assert(defLight[THEME_APPEARANCE_MODE_STORAGE_KEY] === "light", "default light mode key");
  assert(defLight[THEME_FOLLOW_SYSTEM_STORAGE_KEY] === "false", "follow system disabled");
  assert(defLight[THEME_HALVES_STORAGE_KEY] === null, "theme halves cleared");

  const planetDark = buildThemeStorageEntries("serch-horizon-planet", "dark", true);
  assert(planetDark[THEME_STORAGE_KEY] === "serch-horizon-planet", "planet theme key");
  assert(planetDark[THEME_APPEARANCE_MODE_STORAGE_KEY] === "dark", "planet dark mode key");
  assert(planetDark[PRIORITY_SIDEBAR_STORAGE_KEY] === "true", "priority sidebar enabled");

  assert(
    redactUrl("http://127.0.0.1:16242/pair?token=secret123#frag") ===
      "http://127.0.0.1:16242/pair?<redacted>",
    "redactUrl strips token and hash",
  );
  assert(expandPreset("themes").length === 6, "themes preset has 6 shots");
  assert(expandPreset("responsive").length === 3, "responsive preset has 3 shots");
  assert(expandPreset("full").length === 8, "full preset has 8 shots");

  const tempDir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "serch-capture-test-"));
  const server = NodeHttp.createServer((req, res) => {
    if (req.url?.startsWith("/pair")) {
      res.writeHead(302, { Location: "/" });
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html>
<html>
<body style="margin:0;padding:24px;font-family:sans-serif;background:#111;color:#eee;">
  <div id="state"></div>
  <button id="toggle" onclick="document.getElementById('clicked').textContent='yes'">Click me</button>
  <span id="clicked">no</span>
  <script>
    document.getElementById('state').textContent =
      (localStorage.getItem('t3code:theme') || 'none') + ':' +
      (localStorage.getItem('t3code:theme-appearance-mode') || 'none');
  </script>
</body>
</html>`);
  });

  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    const url = `http://127.0.0.1:${addr.port}/pair?token=secret123`;

    const summary = await runBatch({
      url,
      outDir: tempDir,
      shots: [
        {
          name: "default-light",
          label: "Default light",
          theme: "default",
          mode: "light",
          settleMs: 10,
        },
        {
          name: "planet-dark",
          label: "Planet dark",
          theme: "serch-horizon-planet",
          mode: "dark",
          settleMs: 10,
          steps: [{ action: "click", selector: "#toggle" }],
        },
      ],
      cols: 2,
      tileWidth: 320,
    });

    assert(summary.count === 2, "expected 2 captured shots");
    const shot1 = NodePath.join(tempDir, "default-light.png");
    const shot2 = NodePath.join(tempDir, "planet-dark.png");
    const sheet1 = NodePath.join(tempDir, "proof-sheet.png");
    assertPngMagic(shot1);
    assertPngMagic(shot2);
    assertPngMagic(sheet1);

    const manifest = JSON.parse(
      NodeFS.readFileSync(NodePath.join(tempDir, "manifest.json"), "utf8"),
    );
    assert(!JSON.stringify(manifest).includes("secret123"), "manifest must redact pairing token");

    const sheet2Path = NodePath.join(tempDir, "custom-sheet.png");
    await renderContactSheet({
      outPath: sheet2Path,
      files: [shot1, shot2],
      cols: 2,
      tileWidth: 300,
    });
    assertPngMagic(sheet2Path);

    const cmpBeforeDir = NodePath.join(tempDir, "cmp-before");
    const cmpAfterDir = NodePath.join(tempDir, "cmp-after");
    NodeFS.mkdirSync(cmpBeforeDir, { recursive: true });
    NodeFS.mkdirSync(cmpAfterDir, { recursive: true });
    NodeFS.copyFileSync(shot1, NodePath.join(cmpBeforeDir, "matched.png"));
    NodeFS.copyFileSync(shot2, NodePath.join(cmpBeforeDir, "removed-shot.png"));
    NodeFS.copyFileSync(shot1, NodePath.join(cmpAfterDir, "matched.png"));
    NodeFS.copyFileSync(shot2, NodePath.join(cmpAfterDir, "new-shot.png"));
    NodeFS.writeFileSync(
      NodePath.join(cmpBeforeDir, "manifest.json"),
      JSON.stringify({
        shots: [
          {
            name: "matched",
            label: "Matched Shot",
            file: "matched.png",
            theme: "default",
            mode: "light",
            viewport: { width: 1280, height: 800 },
          },
          {
            name: "removed-shot",
            label: "Removed Shot",
            file: "removed-shot.png",
            theme: "default",
            mode: "dark",
            viewport: { width: 1280, height: 800 },
          },
        ],
      }),
    );
    NodeFS.writeFileSync(
      NodePath.join(cmpAfterDir, "manifest.json"),
      JSON.stringify({
        shots: [
          {
            name: "matched",
            label: "Matched Shot",
            file: "matched.png",
            theme: "serch-horizon",
            mode: "light",
            viewport: { width: 1280, height: 800 },
          },
          {
            name: "new-shot",
            label: "New Shot",
            file: "new-shot.png",
            theme: "serch-horizon",
            mode: "dark",
            viewport: { width: 375, height: 812 },
          },
        ],
      }),
    );

    NodeFS.writeFileSync(
      NodePath.join(cmpBeforeDir, "drag-motion.mp4"),
      Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]),
    );
    NodeFS.writeFileSync(NodePath.join(cmpBeforeDir, "drag-motion.gif"), Buffer.from("GIF89a"));
    NodeFS.writeFileSync(
      NodePath.join(cmpAfterDir, "drag-motion.mp4"),
      Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]),
    );
    NodeFS.writeFileSync(NodePath.join(cmpAfterDir, "drag-motion.gif"), Buffer.from("GIF89a"));

    const xssTitle = "Test <script>alert(1)</script>";
    const compareOutPath = NodePath.join(tempDir, "index.html");
    const cmpRel = generateCompareGallery({
      beforeDir: cmpBeforeDir,
      afterDir: cmpAfterDir,
      outPath: compareOutPath,
      title: xssTitle,
      embed: false,
    });
    assert(cmpRel.total === 4, "expected 4 comparison cards");
    assert(cmpRel.matched === 2, "expected 2 matched cards");
    assert(cmpRel.beforeOnly === 1, "expected 1 beforeOnly card");
    assert(cmpRel.afterOnly === 1, "expected 1 afterOnly card");
    const relHtml = NodeFS.readFileSync(compareOutPath, "utf8");
    assert(relHtml.includes("cmp-before/matched.png"), "relative before path present");
    assert(relHtml.includes("cmp-after/new-shot.png"), "relative after path present");
    assert(relHtml.includes("cmp-before/drag-motion.mp4"), "relative before mp4 present");
    assert(relHtml.includes("cmp-after/drag-motion.mp4"), "relative after mp4 present");
    assert(relHtml.includes("cmp-after/drag-motion.gif"), "companion after gif present");
    assert(!relHtml.includes("<script>alert(1)</script>"), "raw script tag escaped in HTML");

    const compareEmbedPath = NodePath.join(tempDir, "embed.html");
    generateCompareGallery({
      beforeDir: cmpBeforeDir,
      afterDir: cmpAfterDir,
      outPath: compareEmbedPath,
      title: xssTitle,
      embed: true,
    });
    const embedHtml = NodeFS.readFileSync(compareEmbedPath, "utf8");
    assert(embedHtml.includes("data:image/png;base64,"), "embedded base64 PNG present");

    const browser = await launchBrowser();
    try {
      const page = await browser.newPage();
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));
      await page.goto(NodeURL.pathToFileURL(compareOutPath).href, { waitUntil: "load" });
      const cardCount = await page.locator(".card").count();
      assert(cardCount === 4, `expected 4 rendered cards, got ${cardCount}`);
      const videoCount = await page.locator(".card video").count();
      assert(videoCount === 2, `expected 2 rendered videos, got ${videoCount}`);
      await page.locator("[data-sync-video]").first().click();
      for (const mode of ["slider", "before", "after", "side"]) {
        await page.locator(`#mode-seg button[data-mode="${mode}"]`).click();
      }
      await page.locator("[data-zoom]").first().click();
      await page.locator("#lightbox[open]").waitFor({ state: "visible" });
      await page.keyboard.press("Escape");
      await page.locator("#lightbox").waitFor({ state: "hidden" });
      await page.locator(".zoom-pill[data-zoom]").first().click();
      await page.locator("#lightbox[open]").waitFor({ state: "visible" });
      await page.keyboard.press("Escape");
      await page.locator("#lightbox").waitFor({ state: "hidden" });
      assert(pageErrors.length === 0, `unexpected page errors: ${pageErrors.join("; ")}`);
    } finally {
      await browser.close();
    }

    assert(parseSize("720x720").width === 720, "parseSize parses 720x720");
    let oddSizeThrew = false;
    try {
      parseSize("721x720");
    } catch {
      oddSizeThrew = true;
    }
    assert(oddSizeThrew, "parseSize rejects odd dimensions");

    const templatePath = new URL("../templates/spec-morph.html", import.meta.url);
    const motionMp4 = NodePath.join(tempDir, "motion-smoke.mp4");
    const motionSheet = NodePath.join(tempDir, "motion-probe.png");
    const motionRes = await renderMotionVideo({
      htmlPath: NodeURL.fileURLToPath(templatePath),
      outPath: motionMp4,
      width: 160,
      height: 160,
      fps: 10,
      duration: 0.4,
      dpr: 1,
      makeGif: true,
      gifWidth: 160,
      gifFps: 10,
      probeTimes: [0, 0.2],
      sheetPath: motionSheet,
    });
    assert(motionRes.frames === 4, "expected 4 motion frames");
    const mp4Buf = NodeFS.readFileSync(motionMp4);
    assert(mp4Buf.length > 100 && mp4Buf.includes("ftyp"), "expected valid MP4 output");
    const gifBuf = NodeFS.readFileSync(motionRes.gif.out);
    assert(gifBuf.subarray(0, 6).toString("ascii") === "GIF89a", "expected GIF89a output");
    assertPngMagic(motionSheet);

    const freezeOutPath = NodePath.join(tempDir, "frozen-beat.html");
    const freezeRes = await freezeDomBeat({
      url,
      outPath: freezeOutPath,
      selector: "#toggle",
      measure: ["#toggle"],
      settleMs: 10,
    });
    assert(NodeFS.existsSync(freezeOutPath), "expected frozen beat HTML");
    const frozenHtml = NodeFS.readFileSync(freezeOutPath, "utf8");
    assert(!frozenHtml.includes("localStorage.getItem"), "frozen beat strips scripts");
    assert(frozenHtml.includes("Click me"), "frozen beat keeps target content");
    assert(
      freezeRes.measurements.length === 1 && freezeRes.measurements[0].width > 0,
      "expected measured selector dimensions",
    );

    const scaledOutPath = NodePath.join(tempDir, "frozen-scaled.html");
    const scaledServer = NodeHttp.createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        `<!doctype html><html><body style="margin:0"><div style="transform:scale(0.5);transform-origin:0 0;width:400px;height:200px"><div id="box" style="width:400px;height:200px;position:relative"><div id="inner" style="position:absolute;left:20px;top:40px;width:120px;height:60px">Scaled</div></div></div></body></html>`,
      );
    });
    await new Promise((resolve) => scaledServer.listen(0, "127.0.0.1", resolve));
    try {
      const scaledAddr = scaledServer.address();
      const scaledRes = await freezeDomBeat({
        url: `http://127.0.0.1:${scaledAddr.port}/`,
        outPath: scaledOutPath,
        selector: "#box",
        measure: ["#inner"],
        settleMs: 10,
      });
      assert(
        Math.abs(scaledRes.targetSize.width - 400) <= 2 &&
          Math.abs(scaledRes.targetSize.height - 200) <= 2,
        `expected 1:1 targetSize 400x200, got ${JSON.stringify(scaledRes.targetSize)}`,
      );
      assert(
        Math.abs(scaledRes.measurements[0].x - 20) <= 2 &&
          Math.abs(scaledRes.measurements[0].y - 40) <= 2 &&
          Math.abs(scaledRes.measurements[0].width - 120) <= 2 &&
          Math.abs(scaledRes.measurements[0].height - 60) <= 2,
        `expected 1:1 measurement (20,40,120,60), got ${JSON.stringify(scaledRes.measurements[0])}`,
      );
    } finally {
      await new Promise((resolve) => scaledServer.close(resolve));
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    NodeFS.rmSync(tempDir, { recursive: true, force: true });
  }

  console.log("capture.mjs self-test: ok");
  process.exit(0);
}

function resolveInputUrl(raw) {
  const input = String(raw ?? "").trim();
  if (!input) throw new Error("--url is required");
  if (/^(?:https?|file|data):/i.test(input)) return input;
  const hashIdx = input.indexOf("#");
  const filePart = hashIdx === -1 ? input : input.slice(0, hashIdx);
  const hashPart = hashIdx === -1 ? "" : input.slice(hashIdx);
  return NodeURL.pathToFileURL(NodePath.resolve(filePart)).href + hashPart;
}

const STATIC_MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".mp4": "video/mp4",
};

async function startStaticServer(rootDir) {
  const resolvedRoot = NodePath.resolve(rootDir);
  const server = NodeHttp.createServer((req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    const relPath = decodeURIComponent(urlPath).replace(/^\/+/, "");
    const candidate = NodePath.resolve(resolvedRoot, relPath || "index.html");
    const rel = NodePath.relative(resolvedRoot, candidate);
    if (rel.startsWith("..") || NodePath.isAbsolute(rel)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    if (!NodeFS.existsSync(candidate) || NodeFS.statSync(candidate).isDirectory()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = NodePath.extname(candidate).toLowerCase();
    res.writeHead(200, { "Content-Type": STATIC_MIME_TYPES[ext] || "application/octet-stream" });
    NodeFS.createReadStream(candidate).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  return { server, origin: `http://127.0.0.1:${addr.port}`, root: resolvedRoot };
}

async function freezeDomBeat(options) {
  const {
    url,
    outPath,
    selector = "",
    theme,
    mode,
    prioritySidebar,
    viewport = { width: 1280, height: 800 },
    steps = [],
    settleMs = DEFAULT_SETTLE_MS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    measure = [],
  } = options;

  if (!outPath) throw new Error("--out is required for freeze");
  const targetUrl = resolveInputUrl(url);
  const resolvedOut = NodePath.resolve(outPath);
  const outDir = NodePath.dirname(resolvedOut);
  const assetsDir = NodePath.join(outDir, "assets");
  NodeFS.mkdirSync(assetsDir, { recursive: true });
  const knownAssets = NodeFS.readdirSync(assetsDir).map((f) => `assets/${f}`);

  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.setDefaultTimeout(timeoutMs);

    if (mode === "light" || mode === "dark") {
      await page.emulateMedia({ colorScheme: mode });
    }

    await page.goto(targetUrl, {
      waitUntil: "domcontentloaded",
      timeout: Math.max(timeoutMs, 15000),
    });
    await waitForNetworkQuiet(page, timeoutMs);

    if (theme !== undefined || mode !== undefined || prioritySidebar !== undefined) {
      const storageUpdates = buildThemeStorageEntries(theme, mode, prioritySidebar);
      const changed = await page.evaluate((updates) => {
        let dirty = false;
        for (const [key, value] of Object.entries(updates)) {
          if (value === null || value === undefined) {
            if (window.localStorage.getItem(key) !== null) {
              window.localStorage.removeItem(key);
              dirty = true;
            }
          } else if (window.localStorage.getItem(key) !== String(value)) {
            window.localStorage.setItem(key, String(value));
            dirty = true;
          }
        }
        return dirty;
      }, storageUpdates);
      if (changed) {
        await page.reload({
          waitUntil: "domcontentloaded",
          timeout: Math.max(timeoutMs, 15000),
        });
        await waitForNetworkQuiet(page, timeoutMs);
      }
    }

    for (const step of steps) {
      await runStep(page, step, timeoutMs);
    }
    await waitForUiSettle(page, settleMs);

    const frozen = await page.evaluate(
      async ({ targetSelector, known, measureSelectors }) => {
        const hash = (s) => {
          let h1 = 0xdeadbeef;
          let h2 = 0x41c6ce57;
          for (let i = 0; i < s.length; i++) {
            const c = s.charCodeAt(i);
            h1 = Math.imul(h1 ^ c, 2654435761);
            h2 = Math.imul(h2 ^ c, 1597334677);
          }
          h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
          h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
          return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
        };

        const assets = {};
        const localAsset = (raw, base) => {
          if (!raw || raw.startsWith("data:") || raw.startsWith("#")) return raw;
          let resolved;
          try {
            resolved = new URL(raw, base).href;
          } catch {
            return raw;
          }
          const ext = (new URL(resolved).pathname.match(/\.[a-z0-9]{1,6}$/i) ?? [""])[0];
          const name = `assets/${hash(resolved)}${ext}`;
          assets[name] = resolved;
          return name;
        };

        const urlPattern = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
        const rewriteCss = (cssText, base) =>
          cssText.replace(urlPattern, (_, __, u) => `url("${localAsset(u, base)}")`);

        let css = "";
        for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) {
          let rules;
          try {
            rules = [...sheet.cssRules];
          } catch {
            continue;
          }
          css += `${rewriteCss(rules.map((r) => r.cssText).join("\n"), sheet.href ?? location.href)}\n`;
        }

        const rootTarget = targetSelector
          ? document.querySelector(targetSelector)
          : document.documentElement;
        if (!rootTarget) {
          throw new Error(`Selector not found: ${targetSelector}`);
        }
        const targetRect = rootTarget.getBoundingClientRect();
        const naturalW =
          rootTarget instanceof HTMLElement && rootTarget.offsetWidth > 0
            ? rootTarget.offsetWidth
            : Math.round(targetRect.width);
        const naturalH =
          rootTarget instanceof HTMLElement && rootTarget.offsetHeight > 0
            ? rootTarget.offsetHeight
            : Math.round(targetRect.height);
        const scaleX = naturalW > 0 && targetRect.width > 0 ? targetRect.width / naturalW : 1;
        const scaleY = naturalH > 0 && targetRect.height > 0 ? targetRect.height / naturalH : 1;

        const measurements = [];
        for (const sel of measureSelectors) {
          const found = document.querySelector(sel);
          if (!found) continue;
          const r = found.getBoundingClientRect();
          measurements.push({
            selector: sel,
            x: Math.round(((r.left - (targetSelector ? targetRect.left : 0)) / scaleX) * 10) / 10,
            y: Math.round(((r.top - (targetSelector ? targetRect.top : 0)) / scaleY) * 10) / 10,
            width: Math.round((r.width / scaleX) * 10) / 10,
            height: Math.round((r.height / scaleY) * 10) / 10,
          });
        }

        const syncFormAndMedia = (srcRoot, dstRoot) => {
          const srcAll = [srcRoot, ...srcRoot.querySelectorAll("*")];
          const dstAll = [dstRoot, ...dstRoot.querySelectorAll("*")];
          srcAll.forEach((el, idx) => {
            const copy = dstAll[idx];
            if (!copy) return;
            if (el.scrollTop || el.scrollLeft) {
              copy.setAttribute("data-freeze-scroll", `${el.scrollLeft},${el.scrollTop}`);
            }
            if (el instanceof HTMLTextAreaElement) copy.textContent = el.value;
            else if (el instanceof HTMLInputElement) {
              if (el.type === "hidden" || el.getAttribute("aria-hidden") === "true") {
                copy.removeAttribute("value");
                return;
              }
              copy.setAttribute("value", el.value);
              if (el.checked) copy.setAttribute("checked", "");
            } else if (el instanceof HTMLImageElement) {
              copy.removeAttribute("srcset");
              copy.setAttribute("src", localAsset(el.currentSrc || el.src, location.href));
            } else if (el instanceof HTMLCanvasElement) {
              const img = document.createElement("img");
              for (const a of el.attributes) img.setAttribute(a.name, a.value);
              try {
                img.src = el.toDataURL();
              } catch {}
              img.style.width = `${el.clientWidth}px`;
              img.style.height = `${el.clientHeight}px`;
              copy.replaceWith(img);
            }
            const inlineStyle = copy.getAttribute?.("style");
            if (inlineStyle?.includes("url(")) {
              copy.setAttribute("style", rewriteCss(inlineStyle, location.href));
            }
          });
        };

        let docClone;
        if (!targetSelector || rootTarget === document.documentElement) {
          docClone = document.documentElement.cloneNode(true);
          syncFormAndMedia(document.documentElement, docClone);
        } else {
          docClone = document.createElement("html");
          for (const attr of document.documentElement.attributes) {
            docClone.setAttribute(attr.name, attr.value);
          }
          const head = document.createElement("head");
          const body = document.createElement("body");
          body.style.cssText = "margin:0;padding:0;background:transparent;overflow:hidden;";
          docClone.append(head, body);

          const ancestors = [];
          let cur = rootTarget.parentElement;
          while (cur && cur !== document.body && cur !== document.documentElement) {
            ancestors.unshift(cur);
            cur = cur.parentElement;
          }

          let host = body;
          for (const anc of ancestors) {
            const shell = document.createElement(anc.tagName.toLowerCase());
            if (anc.id) shell.id = anc.id;
            if (anc.className && typeof anc.className === "string") {
              shell.className = anc.className;
            }
            for (const attr of anc.attributes) {
              if (attr.name.startsWith("data-")) shell.setAttribute(attr.name, attr.value);
            }
            shell.style.cssText =
              "margin:0;padding:0;border:0;background:transparent;box-shadow:none;position:static;width:auto;height:auto;max-width:none;min-width:0;display:block;transform:none;zoom:1;";
            host.append(shell);
            host = shell;
          }

          const targetClone = rootTarget.cloneNode(true);
          syncFormAndMedia(rootTarget, targetClone);
          if (targetClone instanceof HTMLElement) {
            targetClone.style.width = `${naturalW}px`;
            targetClone.style.height = `${naturalH}px`;
            targetClone.style.transform = "none";
            targetClone.style.zoom = "1";
          }
          host.append(targetClone);
        }

        for (const el of docClone.querySelectorAll("script, noscript, style, link, base")) {
          el.remove();
        }
        const headEl =
          docClone.querySelector("head") ||
          docClone.insertBefore(document.createElement("head"), docClone.firstChild);
        const charsetMeta = document.createElement("meta");
        charsetMeta.setAttribute("charset", "utf-8");
        const styleEl = document.createElement("style");
        styleEl.textContent = css;
        headEl.append(charsetMeta, styleEl);

        const bodyEl = docClone.querySelector("body");
        if (bodyEl) {
          const scrollScript = document.createElement("script");
          scrollScript.textContent =
            'for (const el of document.querySelectorAll("[data-freeze-scroll]")) { const [x, y] = el.dataset.freezeScroll.split(",").map(Number); el.scrollLeft = x; el.scrollTop = y; }';
          bodyEl.append(scrollScript);
        }

        const fetched = {};
        for (const [name, assetUrl] of Object.entries(assets)) {
          if (known.includes(name)) continue;
          try {
            const buf = new Uint8Array(await (await fetch(assetUrl)).arrayBuffer());
            let bin = "";
            for (let i = 0; i < buf.length; i += 0x8000) {
              bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
            }
            fetched[name] = btoa(bin);
          } catch {}
        }

        return {
          html: `<!doctype html>\n${docClone.outerHTML}`,
          assets: fetched,
          targetSize: {
            width: naturalW,
            height: naturalH,
          },
          measurements,
        };
      },
      { targetSelector: selector, known: knownAssets, measureSelectors: measure },
    );

    for (const [relFile, base64] of Object.entries(frozen.assets)) {
      NodeFS.writeFileSync(NodePath.join(outDir, relFile), Buffer.from(base64, "base64"));
    }
    NodeFS.writeFileSync(resolvedOut, frozen.html, "utf8");

    return {
      out: resolvedOut,
      assetsCount: Object.keys(frozen.assets).length,
      viewport,
      targetSize: frozen.targetSize,
      measurements: frozen.measurements,
    };
  } finally {
    await browser.close();
  }
}

async function renderMotionVideo(options) {
  const {
    htmlPath,
    outPath = "",
    rootDir = "",
    width = 720,
    height = 720,
    fps = 60,
    duration,
    dpr = 2,
    crf = 15,
    makeGif = false,
    gifWidth = 480,
    gifFps = 25,
    probeTimes = [],
    sheetPath = "",
  } = options;

  if (!htmlPath) throw new Error("--html is required for motion");
  const resolvedHtml = NodePath.resolve(htmlPath);
  if (!NodeFS.existsSync(resolvedHtml)) {
    throw new Error(`Motion HTML file does not exist: ${resolvedHtml}`);
  }
  if (!outPath && probeTimes.length === 0) {
    throw new Error("Provide --out <file.mp4> and/or --probe <t1,t2,...> for motion.");
  }

  const serveRoot = NodePath.resolve(rootDir || NodePath.dirname(resolvedHtml));
  const relHtml = NodePath.relative(serveRoot, resolvedHtml).replaceAll("\\", "/");
  if (relHtml.startsWith("..") || NodePath.isAbsolute(relHtml)) {
    throw new Error(`--html must live inside --root (${serveRoot})`);
  }

  const staticSrv = await startStaticServer(serveRoot);
  const browser = await launchBrowser();
  let probeResult = null;
  let effectiveDuration = duration;

  try {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: dpr,
    });
    const page = await context.newPage();
    await page.goto(`${staticSrv.origin}/${relHtml}`, { waitUntil: "load" });
    await page.evaluate(async () => {
      if (document.fonts) await document.fonts.ready;
      const frames = [...document.querySelectorAll("iframe")];
      await Promise.all(
        frames.map(
          (frame) =>
            new Promise((resolve) => {
              const finish = () => {
                const f = frame.contentDocument?.fonts;
                if (f) void f.ready.then(resolve, resolve);
                else resolve();
              };
              if (frame.contentDocument?.readyState === "complete") finish();
              else {
                frame.addEventListener("load", finish, { once: true });
                frame.addEventListener("error", resolve, { once: true });
              }
            }),
        ),
      );
    });

    const hasSetTime = await page.evaluate(() => typeof window.setTime === "function");
    if (!hasSetTime) {
      throw new Error(`Motion HTML must define window.setTime(t): ${resolvedHtml}`);
    }

    if (effectiveDuration === undefined) {
      const htmlDuration = await page.evaluate(() => Number(window.__MOTION_DURATION__) || 0);
      effectiveDuration = htmlDuration;
    }

    if (probeTimes.length > 0) {
      const probeDir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "serch-motion-probe-"));
      try {
        const probeFiles = [];
        for (let idx = 0; idx < probeTimes.length; idx++) {
          const t = probeTimes[idx];
          await page.evaluate(
            (time) =>
              new Promise((resolve) => {
                window.setTime(time);
                requestAnimationFrame(() => requestAnimationFrame(resolve));
              }),
            t,
          );
          const pngPath = NodePath.join(probeDir, `probe-${String(idx).padStart(2, "0")}.png`);
          await page.screenshot({ path: pngPath, type: "png" });
          probeFiles.push({ path: pngPath, label: `t = ${t.toFixed(2)}s` });
        }
        const resolvedSheet =
          sheetPath ||
          (outPath
            ? NodePath.join(NodePath.dirname(outPath), "probe-sheet.png")
            : NodePath.join(NodePath.dirname(resolvedHtml), "probe-sheet.png"));
        probeResult = await renderContactSheet({
          outPath: resolvedSheet,
          files: probeFiles,
          cols: Math.min(4, probeFiles.length),
          tileWidth: 360,
          title: `Motion Probe · ${NodePath.basename(resolvedHtml)}`,
        });
      } finally {
        NodeFS.rmSync(probeDir, { recursive: true, force: true });
      }
    }

    if (!outPath) {
      return {
        mode: "probe",
        html: resolvedHtml,
        probe: probeResult,
      };
    }

    if (!Number.isFinite(effectiveDuration) || effectiveDuration <= 0) {
      throw new Error(
        "Motion duration must be > 0 (pass --duration or set window.__MOTION_DURATION__).",
      );
    }

    const resolvedOut = NodePath.resolve(outPath);
    NodeFS.mkdirSync(NodePath.dirname(resolvedOut), { recursive: true });
    const totalFrames = Math.max(1, Math.round(effectiveDuration * fps));

    const ffmpegArgs = [
      "-v",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-vcodec",
      "png",
      "-r",
      String(fps),
      "-i",
      "pipe:0",
    ];
    if (dpr !== 1) {
      ffmpegArgs.push("-vf", `scale=${width}:${height}:flags=lanczos`);
    }
    ffmpegArgs.push(
      "-c:v",
      "libx264",
      "-profile:v",
      "high",
      "-crf",
      String(crf),
      "-preset",
      "veryfast",
      "-pix_fmt",
      "yuv420p",
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-movflags",
      "+faststart",
      resolvedOut,
    );

    const proc = NodeChildProcess.spawn("ffmpeg", ffmpegArgs, {
      stdio: ["pipe", "ignore", "pipe"],
    });
    let stderr = "";
    proc.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    const procExit = new Promise((resolve, reject) => {
      proc.on("error", reject);
      proc.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.trim()}`));
      });
    });

    for (let frame = 0; frame < totalFrames; frame++) {
      const t = frame / fps;
      await page.evaluate(
        (time) =>
          new Promise((resolve) => {
            window.setTime(time);
            requestAnimationFrame(() => requestAnimationFrame(resolve));
          }),
        t,
      );
      const png = await page.screenshot({ type: "png" });
      if (!proc.stdin.write(png)) {
        await new Promise((resolve) => proc.stdin.once("drain", resolve));
      }
    }
    proc.stdin.end();
    await procExit;

    let gifInfo = null;
    if (makeGif) {
      const gifPath = `${resolvedOut.replace(/\.mp4$/i, "")}.gif`;
      NodeChildProcess.execFileSync(
        "ffmpeg",
        [
          "-v",
          "error",
          "-y",
          "-i",
          resolvedOut,
          "-filter_complex",
          `fps=${gifFps},scale=${gifWidth}:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
          "-loop",
          "0",
          gifPath,
        ],
        { stdio: "pipe" },
      );
      gifInfo = { out: gifPath, bytes: NodeFS.statSync(gifPath).size };
    }

    return {
      out: resolvedOut,
      width,
      height,
      fps,
      dpr,
      duration: effectiveDuration,
      frames: totalFrames,
      bytes: NodeFS.statSync(resolvedOut).size,
      gif: gifInfo,
      probe: probeResult,
    };
  } finally {
    await browser.close();
    await new Promise((resolve) => staticSrv.server.close(resolve));
  }
}

function printHelp() {
  console.log(`Usage:
  node .agents/skills/serch-ui-design/scripts/capture.mjs batch --url <url> --out <dir> [options]
  node .agents/skills/serch-ui-design/scripts/capture.mjs sheet --out <file.png> (--dir <dir> | --files a.png,b.png) [options]
  node .agents/skills/serch-ui-design/scripts/capture.mjs compare --before <dir> --after <dir> --out <file.html> [options]
  node .agents/skills/serch-ui-design/scripts/capture.mjs freeze --url <url-or-file> --out <beat.html> [options]
  node .agents/skills/serch-ui-design/scripts/capture.mjs motion --html <scene.html> (--out <file.mp4> | --probe <t1,t2,...>) [options]
  node .agents/skills/serch-ui-design/scripts/capture.mjs --self-test

Batch options:
  --preset themes|responsive|full   Built-in shot preset (default: themes)
  --manifest <file.json|->          JSON manifest ({ url?, defaults?, shots })
  --priority-sidebar true|false     Set serch-code:priority-sidebar across shots
  --cols <n>                        Contact sheet columns (default: 3)
  --tile-width <px>                 Contact sheet tile width (default: 420)
  --settle-ms <ms>                  Post-action settle delay (default: 350)
  --timeout-ms <ms>                 Action/wait timeout (default: 5000)
  --no-sheet                        Skip generating proof-sheet.png

Sheet options:
  --dir <dir>                       Directory of *.png files to stitch
  --files <a.png,b.png>             Comma-separated PNG file paths
  --cols <n>                        Grid columns (default: 4)
  --tile-width <px>                 Tile width in px (default: 360)
  --title <text>                    Header title

Compare options:
  --before <dir>                    Directory of before PNG/MP4/GIF files / manifest.json
  --after <dir>                     Directory of after PNG/MP4/GIF files / manifest.json
  --out <file.html>                 Output HTML comparison gallery path
  --title <text>                    Gallery title
  --summary <text>                  Short 1-line summary shown in header
  --embed                           Inline PNGs as base64 data URIs instead of relative paths

Motion options:
  --html <scene.html>               Self-contained HTML scene exposing window.setTime(t)
  --root <dir>                      Static HTTP root for scene assets/iframes (default: html dir)
  --out <file.mp4>                  Output H.264 MP4 path
  --size <WxH>                      Even output dimensions (default: 720x720)
  --fps <n>                         Frames per second (default: 60)
  --duration <sec>                  Duration in seconds (default: window.__MOTION_DURATION__)
  --dpr <n>                         Device scale factor for supersampling (default: 2)
  --crf <n>                         x264 quality factor (default: 15)
  --gif                             Also export looping companion GIF
  --gif-width <px>                  Companion GIF width (default: 480)
  --gif-fps <n>                     Companion GIF FPS (default: 25)
  --probe <t1,t2,...>               Capture probe timestamps into a contact sheet
  --sheet <file.png>                Output path for probe contact sheet

Freeze options:
  --url <url-or-file>               Live app URL or local HTML file (with optional #hash)
  --out <beat.html>                 Output frozen static HTML beat path
  --selector <css>                  Optional element selector to isolate (keeps scoped styles)
  --theme <id>                      Optional theme override
  --mode light|dark                 Optional color scheme override
  --priority-sidebar true|false     Optional priority sidebar storage override
  --viewport <WxH>                  Viewport size (default: 1280x800)
  --steps <json>                    Optional JSON array of interaction steps before freezing
  --measure <sel1,sel2>             Comma-separated selectors to measure relative to target`);
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  if (flags["self-test"]) {
    await runSelfTest();
    return;
  }
  if (flags.help || positionals.length === 0) {
    printHelp();
    process.exit(flags.help ? 0 : 1);
  }

  const command = positionals[0];
  if (command === "batch") {
    let manifest = {};
    if (flags.manifest) {
      const raw =
        flags.manifest === "-"
          ? NodeFS.readFileSync(0, "utf8")
          : NodeFS.readFileSync(String(flags.manifest), "utf8");
      manifest = JSON.parse(raw);
    }

    const shots = Array.isArray(manifest.shots)
      ? manifest.shots
      : expandPreset(String(flags.preset ?? "themes"));

    const result = await runBatch({
      url: flags.url ?? manifest.url,
      outDir: flags.out ?? manifest.outDir,
      shots,
      defaults: {
        ...manifest.defaults,
        ...(flags["settle-ms"]
          ? { settleMs: parsePositiveInt(flags["settle-ms"], DEFAULT_SETTLE_MS) }
          : {}),
        ...(flags["timeout-ms"]
          ? { timeoutMs: parsePositiveInt(flags["timeout-ms"], DEFAULT_TIMEOUT_MS) }
          : {}),
        ...(flags["priority-sidebar"] !== undefined
          ? { prioritySidebar: parseOptionalBool(flags["priority-sidebar"]) }
          : {}),
      },
      cols: parsePositiveInt(flags.cols, 3),
      tileWidth: parsePositiveInt(flags["tile-width"], 420),
      makeSheet: !flags["no-sheet"],
      title: flags.title ? String(flags.title) : "Serch UI Batch Capture",
    });

    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "sheet") {
    const outPath = String(flags.out ?? "");
    if (!outPath) throw new Error("--out is required for sheet");
    const outBase = NodePath.basename(outPath);

    let files = [];
    if (flags.files) {
      files = String(flags.files)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (flags.dir) {
      const dirPath = String(flags.dir);
      files = NodeFS.readdirSync(dirPath)
        .filter((name) => name.toLowerCase().endsWith(".png") && name !== outBase)
        .sort()
        .map((name) => NodePath.join(dirPath, name));
    } else {
      throw new Error("Either --dir or --files is required for sheet");
    }

    const result = await renderContactSheet({
      outPath,
      files,
      cols: parsePositiveInt(flags.cols, 4),
      tileWidth: parsePositiveInt(flags["tile-width"], 360),
      title: flags.title ? String(flags.title) : "UI Proof Sheet",
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "compare") {
    const result = generateCompareGallery({
      beforeDir: flags.before ? String(flags.before) : "",
      afterDir: flags.after ? String(flags.after) : "",
      outPath: String(flags.out ?? ""),
      title: flags.title ? String(flags.title) : "Before / After Comparison",
      summary: flags.summary ? String(flags.summary) : "",
      embed: Boolean(flags.embed),
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "freeze") {
    const viewport = flags.viewport
      ? parseSize(flags.viewport, { width: 1280, height: 800 })
      : { width: 1280, height: 800 };
    const steps = flags.steps ? JSON.parse(String(flags.steps)) : [];
    const measure = flags.measure
      ? String(flags.measure)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const result = await freezeDomBeat({
      url: String(flags.url ?? ""),
      outPath: String(flags.out ?? ""),
      selector: flags.selector ? String(flags.selector) : "",
      theme: flags.theme ? String(flags.theme) : undefined,
      mode: flags.mode ? String(flags.mode) : undefined,
      prioritySidebar:
        flags["priority-sidebar"] !== undefined
          ? parseOptionalBool(flags["priority-sidebar"])
          : undefined,
      viewport,
      steps,
      settleMs: parsePositiveInt(flags["settle-ms"], DEFAULT_SETTLE_MS),
      timeoutMs: parsePositiveInt(flags["timeout-ms"], DEFAULT_TIMEOUT_MS),
      measure,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "motion") {
    const { width, height } = parseSize(flags.size);
    const result = await renderMotionVideo({
      htmlPath: String(flags.html ?? ""),
      rootDir: flags.root ? String(flags.root) : "",
      outPath: flags.out ? String(flags.out) : "",
      width,
      height,
      fps: parsePositiveInt(flags.fps, 60),
      duration: flags.duration !== undefined ? parsePositiveFloat(flags.duration) : undefined,
      dpr: parsePositiveFloat(flags.dpr, 2),
      crf: parsePositiveInt(flags.crf, 15),
      makeGif: Boolean(flags.gif),
      gifWidth: parsePositiveInt(flags["gif-width"], 480),
      gifFps: parsePositiveInt(flags["gif-fps"], 25),
      probeTimes: parseProbeTimes(flags.probe),
      sheetPath: flags.sheet ? String(flags.sheet) : "",
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  throw new Error(
    `Unknown command "${command}". Expected batch, sheet, compare, freeze, or motion.`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
