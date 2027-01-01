import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  threadRuntimeCanArchive,
  type EnvironmentThreadShell,
  type EnvironmentProject,
} from "@t3tools/client-runtime/state/models";
import { isMoveThreadTarget } from "@t3tools/client-runtime/state/project-grouping";
import { currentThreadGroup } from "@t3tools/client-runtime/state/thread-groups";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { useGT } from "gt-react";
import { CheckIcon } from "lucide-react";
import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";

import { useMoveThreadToProject, useThreadMoveToast } from "../../hooks/useMoveThreadToProject";
import { groupIconColor } from "../../projectIconColors";
import {
  readEnvironmentThreadGroupsEnabled,
  readProject,
  readThreadShell,
  readThreadShells,
} from "../../state/entities";
import { canMoveThreadWorkspace, openThreadWorkspaceDialog } from "../../state/threadWorkspace";
import { ProjectFavicon } from "../ProjectFavicon";
import { useSetThreadGroups } from "../ThreadGroupDialog";
import { toastManager } from "../ui/toast";

export function useSidebarGroupMove() {
  const gt = useGT();
  const notify = useThreadMoveToast();
  const setGroups = useSetThreadGroups();
  const moved = (thread: EnvironmentThreadShell, group: ThreadGroup | null) => {
    const project = readProject(scopeProjectRef(thread.environmentId, thread.projectId));
    notify(group?.name ?? gt`Ungrouped`, project?.title, async () => {
      const current = readThreadShell(scopeThreadRef(thread.environmentId, thread.id));
      if (
        !current ||
        current.archivedAt ||
        current.group?.id !== group?.id ||
        !readEnvironmentThreadGroupsEnabled(thread.environmentId)
      ) {
        toastManager.add({ type: "error", title: gt`Could not undo this move.` });
        return;
      }
      const previous = thread.group ? currentThreadGroup(thread.group, readThreadShells()) : null;
      await setGroups([{ thread: current, group: previous }]);
    });
  };
  const move = async (thread: EnvironmentThreadShell, group: ThreadGroup | null) => {
    const failures = await setGroups([{ thread, group }]);
    if (!failures.length) moved(thread, group);
  };
  return { move, moved };
}

type Point = { x: number; y: number };
export type SidebarMoveTargetsHandle = {
  resolve: (point: Point, drop: boolean) => "project" | "group" | null;
};

type Hover = {
  row: HTMLElement;
  name: string;
  group?: ThreadGroup;
};

export function SidebarMoveTargets({
  ref,
  thread,
  projects,
  sourceKey,
  groupForRow,
  onGroup,
}: {
  ref: Ref<SidebarMoveTargetsHandle>;
  thread: EnvironmentThreadShell;
  projects: readonly EnvironmentProject[];
  sourceKey: string;
  groupForRow: (key: string) => ThreadGroup | undefined;
  onGroup: (group: ThreadGroup) => void;
}) {
  const gt = useGT();
  const tray = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<(Hover & { left: number; top: number }) | null>(null);
  const headings = useRef<HTMLElement[]>([]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Cache mounted heading nodes for this drag, outside the tray.
  useLayoutEffect(() => {
    const source = tray.current?.ownerDocument.querySelector(
      `[data-thread-item="${CSS.escape(sourceKey)}"]`,
    );
    const list = source?.closest("ul");
    if (list)
      headings.current = Array.from(
        list.querySelectorAll<HTMLElement>('[data-sidebar-row^="group:"]'),
      );
  }, [sourceKey]);
  const move = useMoveThreadToProject();
  const current = projects.find(
    (p) => p.environmentId === thread.environmentId && p.id === thread.projectId,
  );
  const destinations = projects.filter(
    (p) =>
      !p.isScratch &&
      p.id !== thread.projectId &&
      isMoveThreadTarget(p, thread.environmentId, thread),
  );
  const direct = destinations[0];
  const enabled =
    !thread.archivedAt && canMoveThreadWorkspace(thread) && threadRuntimeCanArchive(thread.runtime);
  const search = gt`Search projects`;
  const label = current?.isScratch ? gt`No project` : current?.title;
  useImperativeHandle(ref, () => ({
    resolve(point, drop) {
      const root = tray.current;
      if (!root) return null;
      const doc = root.ownerDocument;
      const hits = doc.elementsFromPoint(point.x, point.y);
      const hit = hits.find((el) => root.contains(el));
      let next: Hover | null = null;
      const inTray = hit !== undefined;
      if (inTray) {
        const row = hit.closest<HTMLElement>("[data-project-target]");
        if (row && enabled) {
          const project = row.dataset.projectTarget === "direct" ? direct : undefined;
          if (drop && !canMoveThreadWorkspace(thread)) return "project";
          if (drop) {
            const target = scopeThreadRef(thread.environmentId, thread.id);
            if (project) void move(target, project.id);
            else openThreadWorkspaceDialog(target, "project");
          }
          next = { row, name: project?.title ?? search };
        }
      } else {
        // Sortable peers translate across the pointer. Hit test their untransformed slots.
        const list = headings.current[0]?.closest("ul");
        const bounds = list && hits.includes(list) ? list.getBoundingClientRect() : null;
        const scale = list && bounds && list.offsetWidth ? bounds.width / list.offsetWidth : 1;
        const row =
          bounds &&
          headings.current.find((heading) => {
            const item = heading.closest("li");
            if (!item || !item.offsetHeight) return false;
            const y = (point.y - bounds.top) / scale - item.offsetTop;
            return y >= 0 && y < item.offsetHeight;
          });
        const group = row && groupForRow(row.dataset.sidebarRow!);
        if (
          row &&
          group &&
          group.id !== thread.group?.id &&
          readEnvironmentThreadGroupsEnabled(thread.environmentId)
        ) {
          if (drop) onGroup(group);
          next = { row, name: group.name, group };
        }
      }
      if (!drop && hover?.row !== next?.row) {
        if (!next) setHover(null);
        else {
          const box = next.row.getBoundingClientRect();
          const item = next.group && next.row.closest("li");
          const transform = item && getComputedStyle(item).transform;
          if (transform && transform !== "none") box.y -= new DOMMatrixReadOnly(transform).m42;
          const right = root.getBoundingClientRect().right;
          setHover({
            ...next,
            left: Math.max(8, Math.min(right + 22, doc.documentElement.clientWidth - 256)),
            top: Math.max(
              6,
              Math.min(
                doc.documentElement.clientWidth - right < 265
                  ? box.top > 100
                    ? box.top - 78
                    : box.bottom + 12
                  : box.top + box.height / 2 - 32,
                doc.documentElement.clientHeight - 80,
              ),
            ),
          });
        }
      }
      return inTray ? "project" : next ? "group" : null;
    },
  }));
  const color = groupIconColor(hover?.group?.icon);
  const accent = color
    ? `var(--color-${color}-400, var(--info))`
    : "var(--color-teal-400, var(--success))";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The sensor's source and target rows live outside the header.
  useLayoutEffect(() => {
    if (!hover) return;
    const source = hover.row.ownerDocument.querySelector(
      `[data-thread-item="${CSS.escape(sourceKey)}"]`,
    );
    source?.setAttribute("data-moving-thread", hover.group ? "group" : "project");
    hover.row.setAttribute("data-move-destination", "");
    hover.row.style.setProperty("--move-accent", accent);
    return () => {
      source?.removeAttribute("data-moving-thread");
      hover.row.removeAttribute("data-move-destination");
      hover.row.style.removeProperty("--move-accent");
    };
  }, [hover, sourceKey, accent]);
  const kept = hover?.group ? label : thread.group?.name;
  const chip =
    "flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg border bg-sidebar-row-hover px-1.5 text-sm font-medium";
  return (
    <>
      <div
        ref={tray}
        className="absolute inset-x-(--sidebar-content-inset) top-(--sidebar-content-inset) z-30 -mt-0.5 flex gap-1.5 bg-sidebar"
      >
        {enabled && current && (
          <>
            <div className={chip + " text-muted-foreground"}>
              <ProjectFavicon project={current} />
              <span className="truncate">{label}</span>
              <CheckIcon className="size-3 shrink-0" />
            </div>
            {direct && (
              <div className={chip} data-project-target="direct">
                <ProjectFavicon project={direct} />
                <span className="truncate">{direct.title}</span>
              </div>
            )}
            {(!direct || destinations.length > 1) && (
              <div
                className="flex h-9 items-center rounded-lg border bg-sidebar-row-hover px-2 text-xs font-medium"
                data-project-target="more"
              >{gt`More…`}</div>
            )}
          </>
        )}
      </div>
      {hover &&
        createPortal(
          <div
            className="pointer-events-none fixed z-100 w-61 max-w-[90vw] rounded-xl border bg-popover px-3.5 py-2.5 text-sm text-popover-foreground shadow-xl"
            style={{ left: hover.left, top: hover.top }}
          >
            <div className="truncate font-medium">{thread.title}</div>
            <div className="mt-1 truncate text-xs text-muted-foreground">
              {hover.group ? gt`Group` : gt`Project`} →{" "}
              <span className="font-medium" style={{ color: accent }}>
                {hover.name}
              </span>
              {kept && <> · {gt`Keep ${{ kept }}`}</>}
            </div>
          </div>,
          hover.row.ownerDocument.body,
        )}
    </>
  );
}
