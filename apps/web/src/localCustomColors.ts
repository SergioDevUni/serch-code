import type { ProjectIconColor, ProjectIconOverride } from "@t3tools/contracts/project";
import * as Schema from "effect/Schema";
import {
  readLocalStorageValue,
  useLocalStorage,
  writeLocalStorageValue,
} from "./hooks/useLocalStorage";
import { PROJECT_ICON_COLORS } from "./projectIconColors";

export const namedHex = {
  gray: "#6b7280",
  red: "#ef4444",
  orange: "#f97316",
  amber: "#f59e0b",
  yellow: "#eab308",
  lime: "#84cc16",
  green: "#22c55e",
  emerald: "#10b981",
  teal: "#14b8a6",
  cyan: "#06b6d4",
  sky: "#0ea5e9",
  blue: "#3b82f6",
  indigo: "#6366f1",
  violet: "#8b5cf6",
  purple: "#a855f7",
  fuchsia: "#d946ef",
  pink: "#ec4899",
  rose: "#f43f5e",
} satisfies Record<ProjectIconColor, string>;

const paletteKey = "serch-code:custom-icon-colors";
const overridesKey = "serch-code:local-icon-hex-overrides";
const hex = Schema.String.check(Schema.isPattern(/^#[0-9a-f]{6}$/i));
const paletteSchema = Schema.Array(hex);
const overridesSchema = Schema.Record(
  Schema.String,
  Schema.Struct({ identity: Schema.String, hex }),
);
const empty: typeof overridesSchema.Type = {};

export function nearestServerProjectIconColor(value: string): ProjectIconColor {
  const color = Number.parseInt(value.slice(1), 16);
  let nearest: ProjectIconColor = "gray";
  let distance = Infinity;
  for (const { value: name } of PROJECT_ICON_COLORS) {
    const candidate = Number.parseInt(namedHex[name].slice(1), 16);
    const delta = [0, 8, 16].reduce(
      (sum, shift) => sum + (((color >> shift) & 255) - ((candidate >> shift) & 255)) ** 2,
      0,
    );
    if (delta < distance) {
      distance = delta;
      nearest = name;
    }
  }
  return nearest;
}

export function updatedPalette(current: readonly string[], value: string) {
  const shade = value.toLowerCase();
  if (!Schema.is(hex)(shade) || Object.values(namedHex).includes(shade)) return current;
  return [shade, ...current.filter((item) => item.toLowerCase() !== shade)].slice(0, 8);
}
export function useCustomPalette() {
  const [colors, setColors] = useLocalStorage(paletteKey, [], paletteSchema);
  return {
    colors: colors.slice(0, 8),
    remember: (value: string) => setColors((previous) => updatedPalette(previous, value)),
  };
}

export function projectColorKey(project: { environmentId: string; workspaceRoot: string }) {
  return JSON.stringify([project.environmentId, "project", project.workspaceRoot]);
}
export function groupColorKey(environmentId: string, id: string) {
  return JSON.stringify([environmentId, "group", id]);
}

type Icon = ProjectIconOverride | null | undefined;
function identity(icon: Icon) {
  if (!icon || icon.kind === "emoji") return null;
  return JSON.stringify([icon.kind, icon.kind === "lucide" ? icon.name : icon.text, icon.color]);
}

export function storeIconShade(keys: readonly string[], icon: Icon, shade?: string) {
  const match = identity(icon);
  if (match && shade && keys.length > 0) {
    writeLocalStorageValue(
      paletteKey,
      (previous) => updatedPalette(previous, shade),
      [],
      paletteSchema,
    );
  }
  writeLocalStorageValue(
    overridesKey,
    (previous) => {
      const next = { ...previous };
      for (const key of keys) {
        if (match && shade && Schema.is(hex)(shade) && !Object.values(namedHex).includes(shade))
          next[key] = { identity: match, hex: shade };
        else delete next[key];
      }
      return next;
    },
    empty,
    overridesSchema,
  );
}
function resolveShade(overrides: typeof overridesSchema.Type, key: string, icon: Icon) {
  const entry = overrides[key];
  return entry?.identity === identity(icon) ? entry?.hex : undefined;
}
export function readIconShade(key: string, icon: Icon) {
  return resolveShade(readLocalStorageValue(overridesKey, empty, overridesSchema), key, icon);
}
export function useIconShade(key: string, icon: Icon) {
  const [values] = useLocalStorage(overridesKey, empty, overridesSchema);
  return resolveShade(values, key, icon);
}
