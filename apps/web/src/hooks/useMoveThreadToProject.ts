import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import { reportProjectFailure } from "./useProjectGroupUpdate";
import { readProject, readThreadShell } from "../state/entities";
import { canMoveThreadWorkspace } from "../state/threadWorkspace";
import { threadRuntimeCanArchive } from "@t3tools/client-runtime/state/models";
import type { ThreadWorkspaceDestination } from "@t3tools/contracts/rpc";
import { projectEnvironment } from "../state/projects";
import { useAtomCommand } from "../state/use-atom-command";
import { toastManager } from "../components/ui/toast";
import { useGT, useMessages } from "gt-react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

export function useThreadMoveToast() {
  const gt = useGT();
  return (destination: string, kept: string | undefined, undo: () => Promise<void>) => {
    const id = toastManager.add({
      type: "success",
      title: kept
        ? gt`Moved to ${{ destination }} · Kept ${{ kept }}`
        : gt`Moved to ${{ destination }}`,
      timeout: 8000,
      actionProps: {
        children: gt`Undo`,
        onClick: () => {
          toastManager.close(id);
          void undo();
        },
      },
    });
  };
}

export function useMoveThreadToProject() {
  const gt = useGT();
  const m = useMessages();
  const move = useAtomCommand(projectEnvironment.moveThreadWorkspace, { reportFailure: false });
  const notify = useThreadMoveToast();
  return async (thread: ScopedThreadRef, projectId: ProjectId | null) => {
    const before = readThreadShell(thread);
    const change = async (target: ThreadWorkspaceDestination) => {
      const result = await move({
        environmentId: thread.environmentId,
        input: { threadId: thread.threadId, target },
      });
      if (result._tag === "Failure") {
        reportProjectFailure(gt`Could not change the workspace.`, result, m);
        return null;
      }
      return result.value;
    };
    const result = await change(
      projectId === null ? { type: "scratch" } : { type: "project", projectId },
    );
    if (!result || !before) return;
    const name =
      projectId === null
        ? gt`No project`
        : readProject(scopeProjectRef(thread.environmentId, projectId))?.title;
    notify(name ?? result.cwd, before.group?.name, async () => {
      const current = readThreadShell(thread);
      if (
        !current ||
        current.archivedAt ||
        current.projectId !== result.projectId ||
        current.worktreePath !== (projectId === null ? result.cwd : null) ||
        !canMoveThreadWorkspace(current) ||
        !threadRuntimeCanArchive(current.runtime)
      ) {
        toastManager.add({ type: "error", title: gt`Could not undo this move.` });
        return;
      }
      if (before.projectId === current.projectId && before.worktreePath) {
        await change({ type: "directory", path: before.worktreePath });
        return;
      }
      const restored = await change({ type: "project", projectId: before.projectId });
      if (restored && before.worktreePath && restored.cwd !== before.worktreePath) {
        const shell = readThreadShell(thread);
        if (!shell || shell.projectId !== restored.projectId || shell.worktreePath !== null) {
          toastManager.add({ type: "error", title: gt`Could not undo this move.` });
          return;
        }
        await change({ type: "directory", path: before.worktreePath });
      }
    });
  };
}
