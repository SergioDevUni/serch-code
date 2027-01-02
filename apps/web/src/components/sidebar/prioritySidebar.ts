import { useSerchChat } from "~/hooks/useSerchChat";
import { createContext } from "react";
import * as Schema from "effect/Schema";
import { useLocalStorage } from "../../hooks/useLocalStorage";

// The list stays mounted when closed. Render the count into the trigger without subscribing the shell.
export const SidebarBadgeHost = createContext<HTMLSpanElement | null>(null);
export function usePrioritySidebar() {
  const [enabled] = useSerchChat();
  const [priority, setPriority] = useLocalStorage(
    "serch-code:priority-sidebar",
    true,
    Schema.Boolean,
  );
  return [enabled && priority, setPriority] as const;
}
export function useSidebarProjectFolders() {
  return useLocalStorage("serch-code:sidebar-project-folders", false, Schema.Boolean);
}
export function useSidebarPriorityAboveFolders() {
  return useLocalStorage("serch-code:sidebar-priority-above-folders", true, Schema.Boolean);
}
