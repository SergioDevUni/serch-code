// oxlint-disable-next-line effecttsgo/node-builtin-import -- reads horizon.css from disk without Vite CSS transforms.
import * as NodeFS from "node:fs";
import { describe, expect, it } from "vite-plus/test";

import {
  mixThemeRgbColors,
  parseThemeColor,
  themeContrastRatio,
  themeOklchToRgb,
  type ThemeRgbColor,
} from "@t3tools/shared/themeColors";
import {
  getThemeColorsForAppearance,
  SERCH_BUILT_IN_THEMES,
  type ThemeAppearance,
  type ThemeColorRole,
} from "@t3tools/shared/themePalettes";

const APPEARANCES: ReadonlyArray<ThemeAppearance> = ["light", "dark"];

const TEXT_CONTRAST_PAIRS: ReadonlyArray<readonly [ThemeColorRole, ThemeColorRole]> = [
  ["text", "canvas"],
  ["text", "surface"],
  ["text", "surfaceRaised"],
  ["text", "surfaceOverlay"],
  ["textMuted", "canvas"],
  ["textMuted", "surface"],
  ["textMuted", "surfaceRaised"],
  ["mutedForeground", "muted"],
  ["secondaryLabel", "canvas"],
  ["secondaryLabel", "surface"],
  ["toolbarForeground", "toolbar"],
  ["toolbarControlForeground", "toolbarControl"],
  ["toolbarControlForeground", "toolbarControlHover"],
  ["accentForeground", "accent"],
  ["secondaryForeground", "secondary"],
  ["accentSurfaceForeground", "accentSurface"],
  ["messageForeground", "messageSurface"],
  ["messageActionForeground", "messageAction"],
  ["messageActionForeground", "messageActionHover"],
  ["codeForeground", "codeBackground"],
  ["searchMatchForeground", "searchMatchBackground"],
  ["searchMatchActiveForeground", "searchMatchActiveBackground"],
  ["sidebarForeground", "sidebar"],
  ["sidebarForeground", "sidebarControlSurface"],
  ["sidebarForeground", "sidebarRowHover"],
  ["sidebarForeground", "sidebarRowActive"],
  ["sidebarForeground", "sidebarRowSelected"],
  ["sidebarMutedForeground", "sidebar"],
  ["terminalForeground", "terminalBackground"],
  ["errorForeground", "errorSurface"],
  ["errorForeground", "surface"],
  ["errorForeground", "surfaceRaised"],
  ["errorForeground", "surfaceOverlay"],
  ["warningForeground", "warningSurface"],
  ["warningForeground", "surface"],
  ["warningForeground", "surfaceRaised"],
  ["warningForeground", "surfaceOverlay"],
  ["updateForeground", "updateSurface"],
];

const UI_INDICATOR_PAIRS: ReadonlyArray<readonly [ThemeColorRole, ThemeColorRole]> = [
  ["placeholder", "surface"],
  ["placeholder", "surfaceRaised"],
  ["iconMuted", "surface"],
  ["focus", "surface"],
];

function parseColor(color: string): { rgb: ThemeRgbColor; alpha: number } {
  const parsed = parseThemeColor(color);
  if (!parsed) {
    throw new Error(`Unparseable theme color: ${color}`);
  }
  return { rgb: themeOklchToRgb(parsed.color), alpha: parsed.alpha };
}

function parseOpaqueRgb(color: string, label: string): ThemeRgbColor {
  const parsed = parseColor(color);
  expect(parsed.alpha, `${label} background must be opaque`).toBe(1);
  return parsed.rgb;
}

function contrastOnBackground(fg: string, bg: string, label: string): number {
  const bgRgb = parseOpaqueRgb(bg, label);
  const fgParsed = parseColor(fg);
  const compositedFg =
    fgParsed.alpha < 1 ? mixThemeRgbColors(bgRgb, fgParsed.rgb, fgParsed.alpha) : fgParsed.rgb;
  return themeContrastRatio(compositedFg, bgRgb);
}

function extractCssBlock(css: string, selector: string): string | null {
  const idx = css.indexOf(selector);
  if (idx === -1) return null;
  const openIdx = css.indexOf("{", idx + selector.length);
  if (openIdx === -1) return null;
  let depth = 0;
  for (let i = openIdx; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}") {
      depth--;
      if (depth === 0) return css.slice(openIdx + 1, i);
    }
  }
  return null;
}

describe("Serch Horizon theme contrast", () => {
  it("meets WCAG AA text contrast across all Serch themes and appearances", () => {
    for (const theme of SERCH_BUILT_IN_THEMES) {
      for (const appearance of APPEARANCES) {
        const colors = getThemeColorsForAppearance(theme, appearance);
        expect(colors, `${theme.id} ${appearance} colors`).not.toBeNull();
        if (!colors) continue;

        for (const [fgRole, bgRole] of TEXT_CONTRAST_PAIRS) {
          const label = `${theme.id} ${appearance}: ${fgRole} on ${bgRole}`;
          const ratio = contrastOnBackground(colors[fgRole], colors[bgRole], label);
          expect(ratio, label).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("meets non-text indicator contrast across all Serch themes and appearances", () => {
    for (const theme of SERCH_BUILT_IN_THEMES) {
      for (const appearance of APPEARANCES) {
        const colors = getThemeColorsForAppearance(theme, appearance);
        expect(colors, `${theme.id} ${appearance} colors`).not.toBeNull();
        if (!colors) continue;

        for (const [fgRole, bgRole] of UI_INDICATOR_PAIRS) {
          const label = `${theme.id} ${appearance}: ${fgRole} on ${bgRole}`;
          const ratio = contrastOnBackground(colors[fgRole], colors[bgRole], label);
          expect(ratio, label).toBeGreaterThanOrEqual(3.0);
        }
      }
    }
  });

  it("keeps horizon.css working icons and attention row overlays readable in both appearances", () => {
    const horizonCss = NodeFS.readFileSync(new URL("./horizon.css", import.meta.url), "utf8");
    const workingBlock = extractCssBlock(horizonCss, '[data-priority-icon="working"]');
    expect(workingBlock, "Working icon block in horizon.css").not.toBeNull();
    const workingMatch = workingBlock!.match(
      /color:\s*light-dark\(\s*([^,\s]+)\s*,\s*([^)\s]+)\s*\)/,
    );
    expect(workingMatch, "light-dark() rule for the working icon").not.toBeNull();
    const [, lightIcon, darkIcon] = workingMatch!;

    const attentionBlock = extractCssBlock(horizonCss, '[data-priority-row="attention"]');
    expect(attentionBlock, '[data-priority-row="attention"] block in horizon.css').not.toBeNull();
    const attentionMatch = attentionBlock!.match(
      /color-mix\(\s*in srgb\s*,\s*var\(--warning-foreground\)\s*(\d+(?:\.\d+)?)%/,
    );
    expect(attentionMatch, 'color-mix() rule in [data-priority-row="attention"]').not.toBeNull();
    const attentionPct = Number(attentionMatch![1]) / 100;

    for (const theme of SERCH_BUILT_IN_THEMES) {
      for (const appearance of APPEARANCES) {
        const colors = getThemeColorsForAppearance(theme, appearance);
        if (!colors) continue;

        const iconColor = appearance === "light" ? lightIcon! : darkIcon!;
        const iconLabel = `${theme.id} ${appearance}: working icon on sidebar`;
        const iconRatio = contrastOnBackground(iconColor, colors.sidebar, iconLabel);
        expect(iconRatio, iconLabel).toBeGreaterThanOrEqual(4.5);

        const sidebarRgb = parseOpaqueRgb(colors.sidebar, `${theme.id} ${appearance}: sidebar`);
        const warningRgb = parseOpaqueRgb(
          colors.warningForeground,
          `${theme.id} ${appearance}: warningForeground`,
        );
        const attentionBg = mixThemeRgbColors(sidebarRgb, warningRgb, attentionPct);
        const fgParsed = parseColor(colors.sidebarForeground);
        const compositedFg =
          fgParsed.alpha < 1
            ? mixThemeRgbColors(attentionBg, fgParsed.rgb, fgParsed.alpha)
            : fgParsed.rgb;
        const attentionRatio = themeContrastRatio(compositedFg, attentionBg);
        expect(
          attentionRatio,
          `${theme.id} ${appearance}: sidebarForeground on attention row`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps status dock surfaces solid on Horizon Planet and guards muted text opacity", () => {
    const horizonCss = NodeFS.readFileSync(new URL("./horizon.css", import.meta.url), "utf8");
    const planetBlock = extractCssBlock(horizonCss, ':root[data-theme-id="serch-horizon-planet"]');
    expect(planetBlock, ':root[data-theme-id="serch-horizon-planet"] block').not.toBeNull();
    expect(extractCssBlock(horizonCss, "[data-status-surface]")).toContain(
      "background-color: var(--app-theme-surface-overlay)",
    );
    expect(planetBlock!).toContain("[data-thread-status-pill] [data-status-surface]");
    expect(planetBlock!).toContain("background-color: var(--app-theme-surface-raised)");

    const dockFiles = [
      "./components/chat/ThreadNow.tsx",
      "./components/chat/ThreadStatusPill.tsx",
    ] as const;

    for (const relPath of dockFiles) {
      const source = NodeFS.readFileSync(new URL(relPath, import.meta.url), "utf8");
      for (const match of source.matchAll(/\btext-(muted-foreground|foreground)\/(\d{1,3})\b/g)) {
        const token = match[1] === "muted-foreground" ? "textMuted" : "text";
        const alpha = Number(match[2]) / 100;
        for (const theme of SERCH_BUILT_IN_THEMES) {
          for (const appearance of APPEARANCES) {
            const colors = getThemeColorsForAppearance(theme, appearance);
            if (!colors) continue;
            const bgRgb = parseOpaqueRgb(
              colors.surfaceOverlay,
              `${theme.id} ${appearance}: surfaceOverlay`,
            );
            const fgRgb = parseColor(colors[token]).rgb;
            const compositedFg = mixThemeRgbColors(bgRgb, fgRgb, alpha);
            const ratio = themeContrastRatio(compositedFg, bgRgb);
            expect(
              ratio,
              `${relPath} ${match[0]} in ${theme.id} ${appearance} on surfaceOverlay`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });
});
