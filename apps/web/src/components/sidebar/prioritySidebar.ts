import { createContext } from "react";
import * as Schema from "effect/Schema";
import { useLocalStorage } from "../../hooks/useLocalStorage";

// The list stays mounted when closed. Render the count into the trigger without subscribing the shell.
export const SidebarBadgeHost = createContext<HTMLSpanElement | null>(null);
export function usePrioritySidebar() {
  return useLocalStorage("serch-code:priority-sidebar", false, Schema.Boolean);
}
export function useSidebarProjectFolders(boring: boolean) {
  return useLocalStorage("serch-code:sidebar-project-folders", !boring, Schema.Boolean);
}
export function useSidebarPriorityAboveFolders() {
  return useLocalStorage("serch-code:sidebar-priority-above-folders", true, Schema.Boolean);
}
