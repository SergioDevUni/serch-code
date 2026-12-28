import { deadlineStore } from "@t3tools/client-runtime/clock";
import {
  buildHomeProjectScopes,
  resolveHomeProjectFilterScope,
} from "@t3tools/client-runtime/state/home-project-scopes";
import {
  filterVisibleThreadListThreads,
  nextSnoozeWakeAfter,
  threadNeedsAttention,
} from "@t3tools/client-runtime/state/thread-list";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import * as Atom from "effect/reactivity/Atom";
import { activeNavigationRouteAtom } from "../navigation/rootNavigation.ts";
import { preferencesAtom } from "./preferences.ts";
import { workspaceConnections } from "./threadList.ts";
import { environmentProjects, environmentThreadShells } from "./threads.ts";

export const chatsVisibleAtom = Atom.make(false);

const filtersAtom = Atom.make((get) => {
  const { threadListFilters: filters, projectGroupingMode } = get(preferencesAtom);
  const environmentId =
    filters.environmentId &&
    get(workspaceConnections.environmentsAtom).some(
      (env) => env.isEnabled && env.environmentId === filters.environmentId,
    )
      ? filters.environmentId
      : null;
  if (filters.projectKey === null) return { environmentId, scopedProjectKeys: null };
  const projects = get(environmentProjects.projectsAtom);
  const scope = resolveHomeProjectFilterScope(
    buildHomeProjectScopes({ projects, environmentId, projectGroupingMode }),
    projects,
    { selectedProjectKey: filters.projectKey, projectGroupingMode },
  );
  return {
    environmentId,
    scopedProjectKeys: scope
      ? new Set(scope.projectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`))
      : null,
  };
});

// Home freezes its row subscriptions while covered. Only publish the resulting number to Tabs.
export const attentionCountAtom = Atom.make((get) => {
  if (get(chatsVisibleAtom)) return 0;
  const route = get(activeNavigationRouteAtom);
  const open = route.name === "Thread" ? route.threadRef : null;
  const visible = filterVisibleThreadListThreads(
    get(environmentThreadShells.liveNavigationThreadShellsAtom),
    get(filtersAtom),
  );
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const wake = nextSnoozeWakeAfter(visible, nowMs);
  if (wake !== null) get.addFinalizer(deadlineStore(wake).subscribe(() => get.refreshSelf()));
  let count = 0;
  for (const thread of visible) {
    if (thread.id === open?.threadId && thread.environmentId === open.environmentId) continue;
    if (
      thread.settledOverride !== "settled" &&
      !effectiveSnoozed(thread, { now }) &&
      threadNeedsAttention(thread, now)
    )
      count++;
  }
  return count;
});
