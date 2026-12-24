import type { Icon } from "../Icons";

/**
 * Custom DeepSeek whale SVG mark for local `dsh` ACP provider instances.
 * Kept in a standalone module so upstream rebases on ProviderInstanceIcon stay minimal.
 */
export const DeepSeekWhaleIcon: Icon = ({ style, ...props }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    style={{ color: "#4D6BFE", ...style }}
    {...props}
  >
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M21.45 7.72c-.34-.22-.86-.05-1.35.34-.54.44-1.08 1.07-1.46 1.72-.34-.42-.83-.77-1.41-.95.24-.88.14-1.91-.38-2.66-.27-.4-.72-.52-.97-.24-.22.25-.2.69-.06 1.15.16.53.19 1.08.05 1.51-.83-.14-1.72-.04-2.55.31-.85.36-1.63.95-2.34 1.62-.98.93-1.88 1.98-3.02 2.47-.98.42-2.06.47-3.08.19-.89-.24-1.75-.74-2.29-1.49-.33-.46-.53-.98-.56-1.52-.03-.52.11-.99.38-1.39.17-.25.07-.56-.2-.63-.36-.09-.86.17-1.15.56-.56.75-.84 1.76-.75 2.86.14 1.68.96 3.31 2.28 4.46 1.49 1.3 3.55 2.02 5.69 1.98 1.71-.03 3.4-.52 4.89-1.35.84-.47 1.61-1.07 2.23-1.8.43-.5.8-.1 1.14-.59.56-.8.94-1.78 1.03-2.75.08-.86-.1-1.7-.42-2.38-.15-.31-.06-.67.22-.86.34-.23.75-.3.96-.1.24.22.45.05.54-.33.1-.45-.09-.87-.37-1.05Zm-7.13 6.52a.76.76 0 1 0 0-1.52.76.76 0 0 0 0 1.52Z"
      fill="currentColor"
    />
  </svg>
);

export function getCustomLocalAcpIcon(input: {
  readonly displayName: string;
  readonly acpRegistryAgentId?: string | undefined;
}): Icon | null {
  if (
    input.acpRegistryAgentId?.trim().toLowerCase() === "dsh" ||
    /deepseek|\bdsh\b/i.test(input.displayName)
  ) {
    return DeepSeekWhaleIcon;
  }
  return null;
}
