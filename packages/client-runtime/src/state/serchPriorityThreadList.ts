import * as Schema from "effect/Schema";
import { backgroundWorkHoldsCompletion } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import type { EnvironmentThreadShell as Thread } from "./models.ts";
import { hasReadyThreadPlan, isThreadWorking } from "./threadInbox.ts";
import type { ThreadListPartition } from "./threadList.ts";
import { hasUnseenCompletion, resolveThreadListRowStatus } from "./threadStatus.ts";
import { hasUnseenRunFailure, resolveThreadListWokeAt } from "./threadSettled.ts";

const SERCH_PRIORITY_SECTIONS = ["needsYou", "pinned", "working", "idle"] as const;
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

export function threadNeedsAttention(thread: Thread, now: string) {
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
    (hasReadyThreadPlan(thread) || hasUnseenCompletion(thread))
  );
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
  const attention = new Set<Thread>();
  // Partitioning already places grouped pins together and makes group members adjacent.
  for (const rows of [list.pinnedThreads, list.activeThreads, list.workingThreads]) {
    for (let start = 0; start < rows.length;) {
      const group = rows[start]!.group;
      let end = start;
      let rank = rows === list.pinnedThreads ? 1 : rows === list.workingThreads ? 2 : 3;
      do {
        const thread = rows[end++]!;
        if (threadNeedsAttention(visited?.(thread) ?? thread, now)) {
          attention.add(thread);
          rank = 0;
        } else if (rank === 3 && isThreadWorking(thread)) rank = 2;
      } while (group && rows[end]?.group?.id === group.id);
      for (let i = start; i < end; i++) sections[rank]!.threads.push(rows[i]!);
      start = end;
    }
  }
  // Collapse after promotion so the badge still counts hidden requests and every heading can reopen.
  const populated = sections.filter(({ threads }) => threads.length > 0);
  for (const section of populated) if (section.collapsed) section.threads = [];
  return { sections: populated, attention };
}
