import { REFERENCE_ACCENTS } from "@t3tools/client-runtime/reference-family";
export const CONTEXT_CHIP_ACCENTS = {
  ...REFERENCE_ACCENTS,
  "pull-request": "oklch(0.62 0.16 277)",
  "pr-open": "oklch(0.62 0.134 163)",
  "pr-draft": "oklch(0.62 0.02 259)",
  "pr-merged": "oklch(0.62 0.16 292)",
  "pr-closed": "oklch(0.62 0.16 16)",
  "doc-pdf": "oklch(0.62 0.16 24)",
  "doc-word": "oklch(0.62 0.136 248)",
  "doc-spreadsheet": "oklch(0.62 0.134 148)",
  "doc-slides": "oklch(0.62 0.134 56)",
  "doc-epub": "oklch(0.62 0.16 291)",
} as const;

export type ContextChipAccentKind = keyof typeof CONTEXT_CHIP_ACCENTS;

export function contextChipColorVariable(kind: ContextChipAccentKind): string {
  return `--context-chip-${kind}`;
}
