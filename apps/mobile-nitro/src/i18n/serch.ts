import { useLocale } from "./messages.ts";

// Nitro shares the legacy GT catalog. Keep fork-only strings local to this client.
import labels from "./serch.json" with { type: "json" };
export function useSerchLabels() {
  const locale = useLocale();
  return Object.hasOwn(labels, locale) ? labels[locale as keyof typeof labels] : labels.en;
}
