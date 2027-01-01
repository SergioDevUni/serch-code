// Nitro adds the Horizon palettes while keeping the standard mobile theme utilities.
import { isSerchThemeId, type NitroThemeId } from "@t3tools/shared/mobileTheme";
import type { ThemeDefinition } from "@t3tools/shared/themePalettes";

export * from "@t3tools/shared/mobileTheme";
export {
  getNitroThemeColors as getMobileThemeColors,
  getNitroThemePreviewColors as getMobileThemePreviewColors,
  getNitroThemeVariables as getMobileThemeVariables,
  NITRO_THEME_OPTIONS as MOBILE_THEME_OPTIONS,
  resolveNitroThemeIds as resolveMobileThemeIds,
} from "@t3tools/shared/mobileTheme";

export function findCustomMobileTheme(
  themeId: NitroThemeId,
  customThemes: ReadonlyArray<ThemeDefinition>,
): ThemeDefinition | undefined {
  return isSerchThemeId(themeId)
    ? undefined
    : customThemes.find((theme) => `custom:${theme.id}` === themeId);
}
