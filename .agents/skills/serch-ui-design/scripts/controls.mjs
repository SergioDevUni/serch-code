#!/usr/bin/env node
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const __dirname = NodePath.dirname(NodeURL.fileURLToPath(import.meta.url));
const UI_DIR = NodePath.resolve(__dirname, "../../../../apps/web/src/components/ui");

function isIdentChar(ch) {
  return /[A-Za-z0-9_$]/.test(ch);
}

// Skip string literals and comments so bracket-heavy Tailwind selectors do not confuse depth tracking.
function skipStringOrComment(src, i) {
  const ch = src[i];
  if (ch === "'" || ch === '"' || ch === "`") {
    const quote = ch;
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
  return skipComment(src, i);
}

function skipComment(src, i) {
  const ch = src[i];
  if (ch === "/" && src[i + 1] === "/") {
    const nl = src.indexOf("\n", i + 2);
    return nl === -1 ? src.length - 1 : nl;
  }
  if (ch === "/" && src[i + 1] === "*") {
    const end = src.indexOf("*/", i + 2);
    return end === -1 ? src.length - 1 : end + 1;
  }
  return -1;
}

function findMatchingDelim(src, openIdx, openCh, closeCh) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    const skipped = skipStringOrComment(src, i);
    if (skipped !== -1) {
      i = skipped;
      continue;
    }
    if (src[i] === openCh) depth++;
    else if (src[i] === closeCh) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTopLevelKeys(objBody) {
  const keys = [];
  let depthBrace = 0;
  let depthParen = 0;
  let depthBracket = 0;
  let i = 0;

  while (i < objBody.length) {
    const commentEnd = skipComment(objBody, i);
    if (commentEnd !== -1) {
      i = commentEnd + 1;
      continue;
    }

    const ch = objBody[i];
    // Check quoted keys at depth 0 before skipping generic string literals.
    if (depthBrace === 0 && depthParen === 0 && depthBracket === 0 && (ch === '"' || ch === "'")) {
      const end = skipStringOrComment(objBody, i);
      const keyName = objBody.slice(i + 1, end);
      let j = end + 1;
      while (j < objBody.length && /\s/.test(objBody[j])) j++;
      if (objBody[j] === ":") {
        keys.push({ key: keyName, colonIdx: j });
      }
      i = end + 1;
      continue;
    }

    const strEnd = skipStringOrComment(objBody, i);
    if (strEnd !== -1) {
      i = strEnd + 1;
      continue;
    }

    if (ch === "{") depthBrace++;
    else if (ch === "}") depthBrace--;
    else if (ch === "(") depthParen++;
    else if (ch === ")") depthParen--;
    else if (ch === "[") depthBracket++;
    else if (ch === "]") depthBracket--;

    if (depthBrace === 0 && depthParen === 0 && depthBracket === 0) {
      if (isIdentChar(ch) && (i === 0 || !isIdentChar(objBody[i - 1]))) {
        let j = i;
        while (j < objBody.length && isIdentChar(objBody[j])) j++;
        const keyName = objBody.slice(i, j);
        let k = j;
        while (k < objBody.length && /\s/.test(objBody[k])) k++;
        if (objBody[k] === ":") {
          keys.push({ key: keyName, colonIdx: k });
        }
        i = j;
        continue;
      }
    }
    i++;
  }
  return keys;
}

function extractObjectAfterColon(src, colonIdx) {
  let i = colonIdx + 1;
  while (i < src.length && /\s/.test(src[i])) i++;
  if (src[i] !== "{") return null;
  const end = findMatchingDelim(src, i, "{", "}");
  if (end === -1) return null;
  return src.slice(i + 1, end);
}

function extractCvaBlocks(src) {
  const results = [];
  const re = /\bconst\s+(\w+Variants)\s*=\s*cva\s*\(/g;
  let match;
  while ((match = re.exec(src)) !== null) {
    const name = match[1];
    const openParen = match.index + match[0].length - 1;
    const closeParen = findMatchingDelim(src, openParen, "(", ")");
    if (closeParen === -1) continue;
    const argsText = src.slice(openParen + 1, closeParen);

    let depthBrace = 0;
    let depthParen = 0;
    let depthBracket = 0;
    let secondArgStart = -1;
    for (let i = 0; i < argsText.length; i++) {
      const skipped = skipStringOrComment(argsText, i);
      if (skipped !== -1) {
        i = skipped;
        continue;
      }
      const ch = argsText[i];
      if (ch === "{") depthBrace++;
      else if (ch === "}") depthBrace--;
      else if (ch === "(") depthParen++;
      else if (ch === ")") depthParen--;
      else if (ch === "[") depthBracket++;
      else if (ch === "]") depthBracket--;
      else if (ch === "," && depthBrace === 0 && depthParen === 0 && depthBracket === 0) {
        secondArgStart = i + 1;
        break;
      }
    }
    if (secondArgStart === -1) continue;
    while (secondArgStart < argsText.length && /\s/.test(argsText[secondArgStart])) {
      secondArgStart++;
    }
    if (argsText[secondArgStart] !== "{") continue;
    const optsClose = findMatchingDelim(argsText, secondArgStart, "{", "}");
    if (optsClose === -1) continue;
    const optsBody = argsText.slice(secondArgStart + 1, optsClose);
    const topKeys = splitTopLevelKeys(optsBody);

    const variantsEntry = topKeys.find((k) => k.key === "variants");
    const defaultsEntry = topKeys.find((k) => k.key === "defaultVariants");
    const variants = {};
    const defaults = {};

    if (variantsEntry) {
      const variantsBody = extractObjectAfterColon(optsBody, variantsEntry.colonIdx);
      if (variantsBody !== null) {
        for (const group of splitTopLevelKeys(variantsBody)) {
          const groupBody = extractObjectAfterColon(variantsBody, group.colonIdx);
          if (groupBody !== null) {
            variants[group.key] = splitTopLevelKeys(groupBody).map((k) => k.key);
          }
        }
      }
    }

    if (defaultsEntry) {
      const defaultsBody = extractObjectAfterColon(optsBody, defaultsEntry.colonIdx);
      if (defaultsBody !== null) {
        for (const defKey of splitTopLevelKeys(defaultsBody)) {
          const rest = defaultsBody.slice(defKey.colonIdx + 1).trim();
          const valMatch = rest.match(/^["']([^"']+)["']/);
          if (valMatch) defaults[defKey.key] = valMatch[1];
        }
      }
    }

    results.push({ name, variants, defaults });
  }
  return results;
}

function stripComments(src) {
  let out = "";
  for (let i = 0; i < src.length; i++) {
    const commentEnd = skipComment(src, i);
    if (commentEnd !== -1) {
      i = commentEnd;
      continue;
    }
    out += src[i];
  }
  return out;
}

function extractPropUnions(src, cvaBlocks) {
  const cvaProps = new Set(cvaBlocks.flatMap((b) => Object.keys(b.variants)));
  const cleaned = stripComments(src);
  const unions = {};
  const re =
    /\b(variant|size)\??\s*:\s*((?:"[^"]+"|'[^']+')\s*(?:\|\s*(?:"[^"]+"|'[^']+'|number)\s*)*)/g;
  let match;
  while ((match = re.exec(cleaned)) !== null) {
    const propName = match[1];
    if (cvaProps.has(propName)) continue;
    const rawUnion = match[2];
    const items = [];
    for (const part of rawUnion.split("|")) {
      const trimmed = part.trim();
      const strMatch = trimmed.match(/^["']([^"']+)["']$/);
      if (strMatch) items.push(strMatch[1]);
      else if (trimmed === "number") items.push("number");
    }
    if (items.length === 0) continue;
    unions[propName] ??= new Set();
    for (const item of items) unions[propName].add(item);
  }
  return Object.fromEntries(Object.entries(unions).map(([prop, values]) => [prop, [...values]]));
}

function extractExports(src) {
  const names = new Set();
  for (const m of src.matchAll(
    /\bexport\s+(?:async\s+)?(?:function|const)\s+([A-Z][A-Za-z0-9_]*)\b/g,
  )) {
    if (!m[1].endsWith("Variants")) names.add(m[1]);
  }
  for (const m of src.matchAll(/\bexport\s*\{([^}]+)\}/g)) {
    for (const part of m[1].split(",")) {
      const cleaned = part.trim();
      if (!cleaned || cleaned.startsWith("type ")) continue;
      const asMatch = cleaned.match(/\bas\s+([A-Za-z0-9_]+)$/);
      const exported = asMatch ? asMatch[1] : cleaned;
      if (/^[A-Z]/.test(exported) && !exported.endsWith("Variants")) {
        names.add(exported);
      }
    }
  }
  return [...names];
}

function scanUiDir() {
  const files = NodeFS.readdirSync(UI_DIR)
    .filter((f) => f.endsWith(".tsx") && !f.includes(".test."))
    .toSorted();

  return files.map((file) => {
    const src = NodeFS.readFileSync(NodePath.join(UI_DIR, file), "utf8");
    const cva = extractCvaBlocks(src);
    return {
      file,
      exports: extractExports(src),
      cva,
      propUnions: extractPropUnions(src, cva),
    };
  });
}

function runSelfTest(all) {
  const failures = [];
  const buttonEntry = all.find((e) => e.file === "button.tsx");
  if (!buttonEntry) {
    failures.push("missing button.tsx entry");
  } else {
    const buttonBlock = buttonEntry.cva.find((b) => b.name === "buttonVariants");
    const sizes = new Set(buttonBlock?.variants.size ?? []);
    const variants = new Set(buttonBlock?.variants.variant ?? []);
    for (const expectedSize of ["icon-sm", "icon-xs", "default", "sm", "lg"]) {
      if (!sizes.has(expectedSize)) failures.push(`buttonVariants.size missing ${expectedSize}`);
    }
    for (const expectedVariant of ["destructive-outline", "ghost-muted", "warning-outline"]) {
      if (!variants.has(expectedVariant)) {
        failures.push(`buttonVariants.variant missing ${expectedVariant}`);
      }
    }
  }

  const inputEntry = all.find((e) => e.file === "input.tsx");
  if (!inputEntry) {
    failures.push("missing input.tsx entry");
  } else {
    const inputSizes = new Set(inputEntry.propUnions.size ?? []);
    for (const expectedSize of ["compact", "sm", "default", "lg"]) {
      if (!inputSizes.has(expectedSize))
        failures.push(`input.tsx propUnions.size missing ${expectedSize}`);
    }
  }

  if (failures.length > 0) {
    for (const f of failures) console.error(`FAIL: ${f}`);
    process.exit(1);
  }
  console.log("controls.mjs self-test: ok");
  process.exit(0);
}

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const selfTest = args.includes("--self-test");
const filterArg = args.find((a) => !a.startsWith("--"))?.toLowerCase() ?? "";

const all = scanUiDir();

if (selfTest) {
  runSelfTest(all);
}

const matched = filterArg
  ? all.filter(
      (entry) =>
        entry.file.toLowerCase().includes(filterArg) ||
        entry.exports.some((e) => e.toLowerCase().includes(filterArg)),
    )
  : all;

if (asJson) {
  console.log(JSON.stringify(matched, null, 2));
  process.exit(0);
}

if (matched.length === 0) {
  console.log(`No UI primitives matched "${filterArg}".`);
  process.exit(0);
}

for (const entry of matched) {
  const expText = entry.exports.length > 0 ? entry.exports.join(", ") : "(none)";
  console.log(`### ${entry.file}`);
  console.log(`Exports: ${expText}`);
  for (const block of entry.cva) {
    const groups = Object.entries(block.variants)
      .map(([group, keys]) => {
        const def = block.defaults[group];
        const formattedKeys = keys.map((k) => (k === def ? `${k}*` : k)).join(" | ");
        return `${group}: ${formattedKeys}`;
      })
      .join("; ");
    console.log(`- ${block.name}: ${groups || "(no variant groups)"}`);
  }
  const unionEntries = Object.entries(entry.propUnions);
  if (unionEntries.length > 0) {
    const propText = unionEntries.map(([k, vals]) => `${k}: ${vals.join(" | ")}`).join("; ");
    console.log(`- props: ${propText}`);
  }
  console.log("");
}
