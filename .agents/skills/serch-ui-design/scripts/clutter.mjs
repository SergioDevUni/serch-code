#!/usr/bin/env node
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

const TEST_FILE_RE = /\.(?:test|browser\.test|spec|story)\.[cm]?[jt]sx?$/i;

const BUDGET = {
  primaryButtons: 1,
  footerButtons: 2,
  borderDepth: { page: 2, overlay: 1, menu: 0 },
  alerts: 1,
  eyebrows: 0,
  modalFields: 6,
  menuSeparators: 3,
  menuLabels: 2,
  extraClose: 0,
};

const OVERLAY_ROOTS = new Set([
  "DialogPopup",
  "DialogContent",
  "AlertDialogPopup",
  "AlertDialogContent",
  "SheetPopup",
  "SheetContent",
  "PopoverPopup",
  "PopoverContent",
  "PreviewCardPopup",
]);

const MENU_ROOTS = new Set([
  "MenuPopup",
  "DropdownMenuContent",
  "MenuSubPopup",
  "DropdownMenuSubContent",
]);

const FOOTERS = new Set(["DialogFooter", "AlertDialogFooter", "SheetFooter"]);
const CLOSERS = new Set(["DialogClose", "AlertDialogClose", "SheetClose", "PopoverClose"]);
const FIELDS = new Set([
  "Input",
  "DraftInput",
  "Textarea",
  "SelectTrigger",
  "SelectButton",
  "Switch",
  "Checkbox",
  "RadioGroup",
  "ComboboxInput",
  "NumberField",
]);
const MENU_SEPARATORS = new Set(["MenuSeparator", "DropdownMenuSeparator", "SelectSeparator"]);
const MENU_LABELS = new Set(["MenuGroupLabel", "DropdownMenuLabel", "SelectGroupLabel"]);
const BORDERED_COMPONENTS = new Set(["Alert", "Group"]);
const BLOCK_ELEMENTS = new Set([
  "div",
  "section",
  "article",
  "aside",
  "ul",
  "ol",
  "li",
  "form",
  "fieldset",
  "details",
  "main",
  "header",
  "footer",
  "nav",
  "table",
]);

const JSX_PRECEDING_KEYWORDS = new Set([
  "return",
  "else",
  "yield",
  "await",
  "case",
  "throw",
  "default",
]);
const JSX_PRECEDING_PUNCT = new Set(["(", "{", "[", ",", ":", ";", "?", "=", "!", "&", "|", ">"]);

function skipQuoted(src, i) {
  const quote = src[i];
  i++;
  while (i < src.length) {
    if (src[i] === "\\") {
      i += 2;
      continue;
    }
    if (src[i] === quote) return i;
    i++;
  }
  return src.length - 1;
}

function isJsxStartContext(src, ltIdx) {
  let k = ltIdx - 1;
  while (k >= 0 && /\s/.test(src[k])) k--;
  if (k < 0) return true;
  const prevCh = src[k];
  if (JSX_PRECEDING_PUNCT.has(prevCh)) return true;
  if (/[A-Za-z0-9_$]/.test(prevCh)) {
    let start = k;
    while (start > 0 && /[A-Za-z0-9_$]/.test(src[start - 1])) start--;
    const word = src.slice(start, k + 1);
    return JSX_PRECEDING_KEYWORDS.has(word);
  }
  return false;
}

function countNewlines(text) {
  return (text.match(/\n/g) ?? []).length;
}

function findMatchingBrace(src, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      i = skipQuoted(src, i);
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      const nl = src.indexOf("\n", i + 2);
      i = nl === -1 ? src.length - 1 : nl;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end === -1 ? src.length - 1 : end + 1;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

// Scan JSX tags, recursively extracting embedded JSX inside `{...}` attribute expressions (e.g. Base UI `render={...}`).
function scanJsxTags(src, baseLine = 1) {
  const tags = [];
  let line = baseLine;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\n") {
      line++;
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      const nl = src.indexOf("\n", i + 2);
      i = nl === -1 ? src.length - 1 : nl - 1;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      const slice = src.slice(i, end === -1 ? src.length : end + 2);
      line += countNewlines(slice);
      i = end === -1 ? src.length - 1 : end + 1;
      continue;
    }
    if (ch !== "<") continue;

    const rest = src.slice(i + 1);
    const closeMatch = rest.match(/^\/([A-Za-z][A-Za-z0-9_.]*)\s*>/);
    if (closeMatch) {
      tags.push({
        name: closeMatch[1],
        close: true,
        selfClose: false,
        attrs: "",
        inlineText: "",
        line,
      });
      i += closeMatch[0].length;
      continue;
    }

    if (!isJsxStartContext(src, i)) continue;

    const openMatch = rest.match(/^([A-Za-z][A-Za-z0-9_.]*)(?=[\s/>])/);
    if (!openMatch) continue;

    const name = openMatch[1];
    let j = i + 1 + name.length;
    let braceDepth = 0;
    const tagStartLine = line;
    const exprSlices = [];
    let topExprStart = -1;
    let topExprLine = tagStartLine;

    while (j < src.length) {
      const c = src[j];
      if (c === "\n") {
        line++;
      } else if (c === '"' || c === "'" || c === "`") {
        const end = skipQuoted(src, j);
        line += countNewlines(src.slice(j, end + 1));
        j = end;
      } else if (c === "{") {
        if (braceDepth === 0) {
          topExprStart = j + 1;
          topExprLine = line;
        }
        braceDepth++;
      } else if (c === "}") {
        if (braceDepth > 0) {
          braceDepth--;
          if (braceDepth === 0 && topExprStart !== -1) {
            exprSlices.push({ text: src.slice(topExprStart, j), line: topExprLine });
            topExprStart = -1;
          }
        }
      } else if (c === ">" && braceDepth === 0) {
        const selfClose = src[j - 1] === "/";
        const attrs = src.slice(i + 1 + name.length, selfClose ? j - 1 : j);
        let inlineText = "";
        if (!selfClose) {
          const nextLt = src.indexOf("<", j + 1);
          if (nextLt !== -1) {
            const rawBetween = src.slice(j + 1, nextLt).trim();
            if (rawBetween && !rawBetween.includes("{")) {
              inlineText = rawBetween;
            }
          }
        }
        tags.push({ name, close: false, selfClose, attrs, inlineText, line: tagStartLine });
        for (const expr of exprSlices) {
          if (/<[A-Za-z]/.test(expr.text)) {
            tags.push(...scanJsxTags(expr.text, expr.line));
          }
        }
        i = j;
        break;
      }
      j++;
    }
  }
  return tags;
}

function getAttrValue(attrs, attrName) {
  const re = new RegExp(
    `\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|\\{\\s*["'\`]([^"'\`]+)["'\`]\\s*\\})`,
  );
  const m = attrs.match(re);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : null;
}

function extractClassNameStrings(attrs) {
  const eqMatch = attrs.match(/\bclassName\s*=\s*/);
  if (!eqMatch || eqMatch.index === undefined) return [];
  let idx = eqMatch.index + eqMatch[0].length;
  const ch = attrs[idx];
  if (ch === '"' || ch === "'") {
    const end = skipQuoted(attrs, idx);
    return [attrs.slice(idx + 1, end)];
  }
  if (ch !== "{") return [];
  const closeIdx = findMatchingBrace(attrs, idx);
  if (closeIdx === -1) return [];
  const expr = attrs.slice(idx + 1, closeIdx);
  const segments = [];
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i];
    if (c === '"' || c === "'" || c === "`") {
      const end = skipQuoted(expr, i);
      segments.push(expr.slice(i + 1, end));
      i = end;
    }
  }
  return segments;
}

function hasBorderClass(attrs) {
  const segments = extractClassNameStrings(attrs);
  if (segments.length === 0) return false;
  const tokens = segments.join(" ").split(/\s+/).filter(Boolean);
  const disablesBorder = tokens.some((t) =>
    /^(?:(?:sm|md|lg|xl|2xl):)?border-(?:0|none|transparent)$/.test(t),
  );
  if (disablesBorder) return false;
  return tokens.some((t) =>
    /^(?:(?:sm|md|lg|xl|2xl):)?border(?:-(?:2|4|8|\[\d+(?:px|rem)\]))?$/.test(t),
  );
}

function hasEyebrowClass(attrs) {
  const segments = extractClassNameStrings(attrs);
  if (segments.length === 0) return false;
  const classText = segments.join(" ");
  return /\buppercase\b/.test(classText) && /\btracking-/.test(classText);
}

function isPrimaryButton(attrs) {
  const variant = getAttrValue(attrs, "variant");
  if (variant !== null && variant !== "default") return false;
  const size = getAttrValue(attrs, "size");
  if (size !== null && size.startsWith("icon")) return false;
  return true;
}

function extractTopLevelComponents(src) {
  const boundaries = [];
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i];
    const fnMatch = lineText.match(
      /^(?:export\s+(?:default\s+)?)?function\s+([A-Z][A-Za-z0-9_]*)\b/,
    );
    if (fnMatch) {
      boundaries.push({ name: fnMatch[1], line: i + 1 });
      continue;
    }
    const constMatch = lineText.match(
      /^(?:export\s+)?const\s+([A-Z][A-Za-z0-9_]*)\s*(?::[^=]+)?=\s*(?:\(|function\b|memo\(|forwardRef\()/,
    );
    if (constMatch) {
      boundaries.push({ name: constMatch[1], line: i + 1 });
    }
  }
  return boundaries;
}

function createSurface(kind, name, line) {
  return {
    kind,
    name,
    line,
    endLine: line,
    primaryButtons: [],
    footerButtons: [],
    maxBorderDepth: 0,
    maxBorderDepthLines: [],
    alerts: [],
    eyebrows: [],
    modalFields: [],
    menuSeparators: [],
    menuLabels: [],
    extraClose: [],
    borderStack: [],
    footerDepth: 0,
  };
}

function analyzeFile(filePath, src) {
  const tags = scanJsxTags(src);
  const totalLines = src.split("\n").length;
  const componentBounds = extractTopLevelComponents(src);
  let boundIdx = 0;

  const firstComp = componentBounds[0];
  const initialPage = createSurface(
    "page",
    firstComp ? firstComp.name : "page",
    firstComp ? firstComp.line : 1,
  );
  if (firstComp) boundIdx = 1;

  const surfaces = [initialPage];
  let activePage = initialPage;
  const surfaceStack = [initialPage];

  for (let idx = 0; idx < tags.length; idx++) {
    const tag = tags[idx];

    while (boundIdx < componentBounds.length && tag.line >= componentBounds[boundIdx].line) {
      const comp = componentBounds[boundIdx];
      activePage.endLine = Math.max(activePage.line, comp.line - 1);
      const nextPage = createSurface("page", comp.name, comp.line);
      surfaces.push(nextPage);
      activePage = nextPage;
      surfaceStack.length = 0;
      surfaceStack.push(nextPage);
      boundIdx++;
    }

    const current = surfaceStack[surfaceStack.length - 1] ?? activePage;

    if (tag.close) {
      if (FOOTERS.has(tag.name) && current.footerDepth > 0) {
        current.footerDepth--;
      }
      if (
        current.borderStack.length > 0 &&
        current.borderStack[current.borderStack.length - 1].name === tag.name
      ) {
        current.borderStack.pop();
      }
      if (
        (OVERLAY_ROOTS.has(tag.name) || MENU_ROOTS.has(tag.name)) &&
        surfaceStack.length > 1 &&
        current.name === tag.name
      ) {
        current.endLine = Math.max(current.line, tag.line);
        surfaceStack.pop();
      }
      continue;
    }

    if (OVERLAY_ROOTS.has(tag.name)) {
      const next = createSurface("overlay", tag.name, tag.line);
      if (tag.selfClose) next.endLine = tag.line;
      surfaces.push(next);
      if (!tag.selfClose) surfaceStack.push(next);
      continue;
    }

    if (MENU_ROOTS.has(tag.name)) {
      const next = createSurface("menu", tag.name, tag.line);
      if (tag.selfClose) next.endLine = tag.line;
      surfaces.push(next);
      if (!tag.selfClose) surfaceStack.push(next);
      continue;
    }

    if (FOOTERS.has(tag.name) && !tag.selfClose) {
      current.footerDepth++;
    }

    const isBordered =
      BORDERED_COMPONENTS.has(tag.name) ||
      (BLOCK_ELEMENTS.has(tag.name) && hasBorderClass(tag.attrs));
    if (isBordered) {
      const nextStack = [...current.borderStack, { name: tag.name, line: tag.line }];
      const nextDepth = nextStack.length;
      if (nextDepth > current.maxBorderDepth) {
        current.maxBorderDepth = nextDepth;
        current.maxBorderDepthLines = nextStack.map((item) => item.line);
      }
      if (!tag.selfClose) current.borderStack.push({ name: tag.name, line: tag.line });
    }

    if (tag.name === "Button") {
      if (current.footerDepth > 0) current.footerButtons.push(tag.line);
      if (isPrimaryButton(tag.attrs)) current.primaryButtons.push(tag.line);
      if (current.kind === "overlay") {
        const aria = (getAttrValue(tag.attrs, "aria-label") ?? "").trim();
        const label = aria || tag.inlineText;
        if (/^(?:close|done)$/i.test(label)) current.extraClose.push(tag.line);
      }
    }

    if (CLOSERS.has(tag.name) && current.kind === "overlay") {
      const aria = (getAttrValue(tag.attrs, "aria-label") ?? "").trim();
      const label = aria || tag.inlineText;
      if (/^(?:close|done)$/i.test(label)) current.extraClose.push(tag.line);
    }

    if (tag.name === "Alert") current.alerts.push(tag.line);
    if (hasEyebrowClass(tag.attrs)) current.eyebrows.push(tag.line);
    if (current.kind === "overlay" && FIELDS.has(tag.name)) current.modalFields.push(tag.line);
    if (current.kind === "menu" && MENU_SEPARATORS.has(tag.name))
      current.menuSeparators.push(tag.line);
    if (current.kind === "menu" && MENU_LABELS.has(tag.name)) current.menuLabels.push(tag.line);
  }

  activePage.endLine = Math.max(activePage.line, totalLines);
  for (const entry of surfaceStack) {
    entry.endLine = Math.max(entry.line, totalLines);
  }

  return surfaces.map((s) => {
    const checks = [
      {
        metric: "primaryButtons",
        actual: s.primaryButtons.length,
        limit: BUDGET.primaryButtons,
        lines: s.primaryButtons,
      },
      {
        metric: "footerButtons",
        actual: s.footerButtons.length,
        limit: BUDGET.footerButtons,
        lines: s.footerButtons,
      },
      {
        metric: "borderDepth",
        actual: s.maxBorderDepth,
        limit: BUDGET.borderDepth[s.kind],
        lines: s.maxBorderDepthLines.length > 0 ? s.maxBorderDepthLines : [s.line],
      },
      { metric: "alerts", actual: s.alerts.length, limit: BUDGET.alerts, lines: s.alerts },
      { metric: "eyebrows", actual: s.eyebrows.length, limit: BUDGET.eyebrows, lines: s.eyebrows },
      {
        metric: "modalFields",
        actual: s.modalFields.length,
        limit: BUDGET.modalFields,
        lines: s.modalFields,
      },
      {
        metric: "menuSeparators",
        actual: s.menuSeparators.length,
        limit: BUDGET.menuSeparators,
        lines: s.menuSeparators,
      },
      {
        metric: "menuLabels",
        actual: s.menuLabels.length,
        limit: BUDGET.menuLabels,
        lines: s.menuLabels,
      },
      {
        metric: "extraClose",
        actual: s.extraClose.length,
        limit: BUDGET.extraClose,
        lines: s.extraClose,
      },
    ];
    const overs = checks.filter((c) => c.actual > c.limit);
    return {
      file: filePath,
      kind: s.kind,
      surface: s.name,
      line: s.line,
      endLine: s.endLine,
      status: overs.length > 0 ? "OVER" : "ok",
      overs,
      checks,
    };
  });
}

function parseDiffHunks(diffText) {
  const ranges = [];
  for (const m of diffText.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)) {
    const start = Number(m[1]);
    const count = m[2] === undefined ? 1 : Number(m[2]);
    const end = count === 0 ? start : start + count - 1;
    ranges.push({ start, end });
  }
  return ranges;
}

function getChangedLineRanges(filePath, ref) {
  try {
    NodeChildProcess.execFileSync("git", ["ls-files", "--error-unmatch", "--", filePath], {
      stdio: "ignore",
    });
  } catch {
    return null;
  }
  const diff = NodeChildProcess.execFileSync("git", ["diff", "-U0", ref, "--", filePath], {
    encoding: "utf8",
    maxBuffer: 8 << 20,
  });
  return parseDiffHunks(diff);
}

function filterReportsByRanges(reports, ranges) {
  if (ranges === null) return reports;
  if (ranges.length === 0) return [];
  return reports.filter((report) =>
    ranges.some((r) => r.start <= r.end && r.start <= report.endLine && r.end >= report.line),
  );
}

function runSelfTest() {
  const failures = [];
  const check = (name, code, assertFn) => {
    const res = analyzeFile(`${name}.tsx`, code);
    const err = assertFn(res);
    if (err) failures.push(`${name}: ${err}`);
  };

  check(
    "base-ui-render-prop",
    `export function Confirm() {
      return (
        <AlertDialogPopup>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline">Cancel</Button>} />
            <Button>Confirm</Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      );
    }`,
    (res) => {
      const overlay = res.find((r) => r.kind === "overlay");
      if (!overlay) return "missing overlay";
      const fb = overlay.checks.find((c) => c.metric === "footerButtons")?.actual;
      const pb = overlay.checks.find((c) => c.metric === "primaryButtons")?.actual;
      if (fb !== 2 || pb !== 1 || overlay.status !== "ok") {
        return `expected footerButtons=2, primaryButtons=1, ok; got fb=${fb}, pb=${pb}, status=${overlay.status}`;
      }
      return null;
    },
  );

  check(
    "border-dividers-vs-nested-boxes",
    `export function Boxes() {
      return (
        <div className="border-b border-border">
          <div className="border border-none">
            <div className="border">
              <div className="border">
                <div className="border">deep</div>
              </div>
            </div>
          </div>
        </div>
      );
    }`,
    (res) => {
      const page = res[0];
      const bd = page.checks.find((c) => c.metric === "borderDepth");
      if (bd?.actual !== 3 || bd.lines.length !== 3 || page.status !== "OVER") {
        return `expected borderDepth=3 with 3 lines and OVER; got actual=${bd?.actual}, lines=${JSON.stringify(bd?.lines)}`;
      }
      return null;
    },
  );

  check(
    "ts-generic-before-jsx",
    `export function GenericComp() {
      const [x] = useState<string | null>(null);
      return <Button>Save</Button>;
    }`,
    (res) => {
      const pb = res[0].checks.find((c) => c.metric === "primaryButtons")?.actual;
      if (pb !== 1) return `expected primaryButtons=1, got ${pb}`;
      return null;
    },
  );

  check(
    "text-close-button",
    `export function ExtraClose() {
      return (
        <DialogPopup>
          <Button>Close</Button>
        </DialogPopup>
      );
    }`,
    (res) => {
      const overlay = res.find((r) => r.kind === "overlay");
      const ec = overlay?.checks.find((c) => c.metric === "extraClose")?.actual;
      if (ec !== 1 || overlay?.status !== "OVER") {
        return `expected extraClose=1 and OVER, got ec=${ec}`;
      }
      return null;
    },
  );

  check(
    "sibling-components",
    "export function FirstPanel() {\n  return <Button>Save</Button>;\n}\nexport function SecondPanel() {\n  return <Button>Apply</Button>;\n}\n",
    (res) => {
      if (res.length !== 2 || res.some((r) => r.status !== "ok")) {
        return `expected 2 ok page surfaces, got ${JSON.stringify(res.map((r) => [r.surface, r.status]))}`;
      }
      return null;
    },
  );

  check(
    "diff-hunk-filtering",
    [
      "export function FirstPanel() {",
      "  return <Button>Save</Button>;",
      "}",
      "export function SecondPanel() {",
      "  return (",
      "    <div>",
      "      <Button>One</Button>",
      "      <Button>Two</Button>",
      "      <DialogPopup>",
      "        <DialogFooter>",
      '          <Button variant="outline">A</Button>',
      '          <Button variant="outline">B</Button>',
      "          <Button>C</Button>",
      "        </DialogFooter>",
      "      </DialogPopup>",
      "    </div>",
      "  );",
      "}",
    ].join("\n"),
    (res) => {
      const filtered = filterReportsByRanges(res, [{ start: 2, end: 2 }]);
      if (
        filtered.length !== 1 ||
        filtered[0].surface !== "FirstPanel" ||
        filtered[0].status !== "ok"
      ) {
        return `expected only FirstPanel ok after diff filter, got ${JSON.stringify(filtered.map((r) => [r.surface, r.status]))}`;
      }
      return null;
    },
  );

  const hunks = parseDiffHunks("@@ -10,0 +12,3 @@\n@@ -20 +25 @@\n@@ -30,2 +31,0 @@");
  if (
    hunks.length !== 3 ||
    hunks[0].start !== 12 ||
    hunks[0].end !== 14 ||
    hunks[1].start !== 25 ||
    hunks[1].end !== 25 ||
    hunks[2].start !== 31 ||
    hunks[2].end !== 31
  ) {
    failures.push(`parseDiffHunks: unexpected result ${JSON.stringify(hunks)}`);
  }

  if (
    !TEST_FILE_RE.test("apps/web/src/components/Sidebar.browser.test.tsx") ||
    TEST_FILE_RE.test("apps/web/src/components/Sidebar.tsx")
  ) {
    failures.push("test-file-exclusion: unexpected TEST_FILE_RE match");
  }

  if (failures.length > 0) {
    for (const f of failures) console.error(`FAIL: ${f}`);
    process.exit(1);
  }
  console.log("clutter.mjs self-test: ok");
  process.exit(0);
}

const args = process.argv.slice(2);
if (args.includes("--self-test")) {
  runSelfTest();
}

const asJson = args.includes("--json");
const showAll = args.includes("--all");
const includeTests = args.includes("--include-tests");
let diffMode = args.includes("--diff");
let diffBase = "HEAD";
const files = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--diff-base") {
    diffMode = true;
    diffBase = args[i + 1] ?? "HEAD";
    i++;
    continue;
  }
  if (a.startsWith("--")) continue;
  files.push(a);
}

if (files.length === 0) {
  console.error(
    "usage: clutter.mjs [--all] [--diff] [--diff-base <ref>] [--include-tests] [--json] [--self-test] <file.tsx> [...]",
  );
  process.exit(2);
}

const reports = [];
let skippedTests = 0;
for (const filePath of files) {
  if (!includeTests && TEST_FILE_RE.test(filePath)) {
    skippedTests++;
    continue;
  }
  let src;
  try {
    src = NodeFS.readFileSync(filePath, "utf8");
  } catch (error) {
    console.error(
      `Failed to read ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(2);
  }
  const fileReports = analyzeFile(filePath, src);
  if (diffMode) {
    const ranges = getChangedLineRanges(filePath, diffBase);
    reports.push(...filterReportsByRanges(fileReports, ranges));
  } else {
    reports.push(...fileReports);
  }
}

const hasOver = reports.some((r) => r.status === "OVER");

if (asJson) {
  console.log(JSON.stringify({ ok: !hasOver, skippedTests, reports }, null, 2));
  process.exit(hasOver ? 1 : 0);
}

for (const r of reports) {
  if (r.status === "ok" && !showAll) continue;
  console.log(`${r.status} ${r.file}:${r.line} [${r.kind}:${r.surface}]`);
  const items = showAll ? r.checks.filter((c) => c.actual > 0 || c.actual > c.limit) : r.overs;
  for (const item of items) {
    const flag = item.actual > item.limit ? "OVER" : "ok";
    const lines = item.lines.length > 0 ? ` (lines: ${item.lines.join(",")})` : "";
    console.log(`  ${flag} ${item.metric}: ${item.actual}/${item.limit}${lines}`);
  }
}

if (!hasOver && !showAll) {
  const skipNote = skippedTests > 0 ? `; skipped ${skippedTests} test/story file(s)` : "";
  console.log(`ok (${reports.length} surface(s) checked${skipNote})`);
}

process.exit(hasOver ? 1 : 0);
