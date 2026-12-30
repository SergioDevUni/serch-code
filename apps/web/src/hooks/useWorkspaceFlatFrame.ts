import * as Schema from "effect/Schema";
import { resolveThemeHalf } from "../themePalette";
import { useLocalStorage } from "./useLocalStorage";
import { useTheme } from "./useTheme";

const preference = Schema.NullOr(Schema.Boolean);

export function useWorkspaceFlatFrame() {
  const { theme, themeHalves, resolvedTheme } = useTheme();
  const active = resolveThemeHalf(theme, themeHalves, resolvedTheme);
  const [override, setOverride] = useLocalStorage(
    "serch-code:workspace-frame-flat",
    null,
    preference,
  );
  return {
    flat: override ?? (active === "serch-horizon" || active === "serch-horizon-planet"),
    hasOverride: override !== null,
    setOverride,
  };
}
