import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import { reportProjectFailure } from "./useProjectGroupUpdate";
import { readProject } from "../state/entities";
import { projectEnvironment } from "../state/projects";
import { useAtomCommand } from "../state/use-atom-command";
import { toastManager } from "../components/ui/toast";
import { useGT, useMessages } from "gt-react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

export function useMoveThreadToProject() {
  const gt = useGT();
  const m = useMessages();
  const move = useAtomCommand(projectEnvironment.moveThreadWorkspace, { reportFailure: false });
  return async (thread: ScopedThreadRef, projectId: ProjectId | null) => {
    const result = await move({
      environmentId: thread.environmentId,
      input: {
        threadId: thread.threadId,
        target: projectId === null ? { type: "scratch" } : { type: "project", projectId },
      },
    });
    if (result._tag === "Failure") {
      reportProjectFailure(gt`Could not change the workspace.`, result, m);
      return;
    }
    toastManager.add({
      type: "success",
      title: gt`Thread moved`,
      description:
        projectId === null
          ? gt`No project`
          : readProject(scopeProjectRef(thread.environmentId, projectId))?.title,
    });
  };
}
