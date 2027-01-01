import * as Schema from "effect/Schema";
import { backgroundWorkHoldsCompletion } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import type { EnvironmentThreadShell as Thread } from "./models.ts";
import { hasReadyThreadPlan, isThreadWorking } from "./threadInbox.ts";
import type { ThreadListPartition } from "./threadList.ts";
import { hasUnseenCompletion, resolveThreadListRowStatus } from "./threadStatus.ts";
import { hasUnseenRunFailure, resolveThreadListWokeAt } from "./threadSettled.ts";

const SERCH_PRIORITY_SECTIONS = ["needsYou", "pinned", "groups", "working", "idle"] as const;
export type SerchPrioritySection = (typeof SERCH_PRIORITY_SECTIONS)[number];

const prioritySection = Schema.Literals(SERCH_PRIORITY_SECTIONS);
export const CollapsedPrioritySections = Schema.Array(prioritySection);
export const isSerchPrioritySection = Schema.is(prioritySection);

export function togglePrioritySection(
  collapsed: readonly SerchPrioritySection[],
  section: SerchPrioritySection,
) {
  return collapsed.includes(section)
    ? collapsed.filter((key) => key !== section)
    : [...collapsed, section];
}

type Listed = Pick<
  ThreadListPartition<Thread>,
  "pinnedThreads" | "activeThreads" | "workingThreads"
>;

export function threadNeedsAttention(thread: Thread, now: string, includeCompletion = true) {
  const status = resolveThreadListRowStatus(thread);
  if (
    status === "approval" ||
    status === "input" ||
    status === "action" ||
    status === "request" ||
    status === "limited" ||
    status === "failed"
  )
    return true;
  if (resolveThreadListWokeAt(thread, { now }) !== null) return true;
  if (status !== "ready" && thread.runtime?.status !== "idle") return false;
  if (hasUnseenRunFailure(thread)) return true;
  return (
    !backgroundWorkHoldsCompletion(thread.pendingBackgroundTasks ?? []) &&
    (hasReadyThreadPlan(thread) || (includeCompletion && hasUnseenCompletion(thread)))
  );
}

export type SidebarActivity = "needsYou" | "working" | null;

export function projectFlatSidebar(
  list: Listed,
  options: {
    now: string;
    showWorking: boolean;
    isWorking?: ((thread: Thread) => boolean) | undefined;
    collapsed?: readonly SerchPrioritySection[] | undefined;
    open: (thread: Thread) => boolean;
    visited?: (thread: Thread) => Thread;
    editing?: (thread: Thread) => SidebarActivity | undefined;
  },
) {
  const needsYou: Thread[] = [];
  const working: Thread[] = [];
  const remaining = (threads: readonly Thread[]) =>
    threads.filter((thread) => {
      const editing = options.editing?.(thread);
      const activity =
        editing !== undefined
          ? editing
          : threadNeedsAttention(options.visited?.(thread) ?? thread, options.now, false)
            ? "needsYou"
            : options.showWorking && (options.isWorking ?? isThreadWorking)(thread)
              ? "working"
              : null;
      if (activity === null) return true;
      (activity === "needsYou" ? needsYou : working).push(thread);
      return false;
    });
  const pinned = remaining(list.pinnedThreads);
  const active = remaining(list.activeThreads);
  working.push(...list.workingThreads);
  const shelf = (all: Thread[], section: "needsYou" | "working") => {
    const threads = options.collapsed?.includes(section) ? all.filter(options.open) : all;
    return { threads, count: all.length, hidden: all.length - threads.length };
  };
  return {
    pinned,
    active,
    needsYou: shelf(needsYou, "needsYou"),
    working: shelf(working, "working"),
  };
}

export function projectPriorityThreadList(
  list: Listed,
  now: string,
  collapsed: readonly SerchPrioritySection[] = [],
  visited?: (thread: Thread) => Thread,
) {
  const sections = SERCH_PRIORITY_SECTIONS.map((section) => ({
    section,
    collapsed: collapsed.includes(section),
    threads: [] as Thread[],
  }));
  const buckets = new Map(sections.map((bucket) => [bucket.section, bucket.threads]));
  const attention = new Set<Thread>();
  // Partitioning already places grouped pins together and makes group members adjacent.
  for (const rows of [list.pinnedThreads, list.activeThreads, list.workingThreads]) {
    for (let start = 0; start < rows.length;) {
      const group = rows[start]!.group;
      let end = start;
      let section: SerchPrioritySection = group
        ? "groups"
        : rows === list.pinnedThreads
          ? "pinned"
          : rows === list.workingThreads
            ? "working"
            : "idle";
      do {
        const thread = rows[end++]!;
        if (threadNeedsAttention(visited?.(thread) ?? thread, now)) {
          attention.add(thread);
          section = "needsYou";
        } else if (section === "idle" && isThreadWorking(thread)) section = "working";
      } while (group && rows[end]?.group?.id === group.id);
      const bucket = buckets.get(section)!;
      for (let i = start; i < end; i++) bucket.push(rows[i]!);
      start = end;
    }
  }
  // Collapse after promotion so the badge still counts hidden requests and every heading can reopen.
  const populated = sections.filter(({ threads }) => threads.length > 0);
  for (const section of populated) if (section.collapsed) section.threads = [];
  return { sections: populated, attention };
}
