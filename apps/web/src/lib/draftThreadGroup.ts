import { currentThreadGroup } from "@t3tools/client-runtime/state/thread-groups";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";

import { readEnvironmentThreadGroupsEnabled, readThreadShells } from "../state/entities";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { type DraftId, useComposerDraftStore } from "../composerDraftStore";

export function selectDraftThreadGroup(draftId: DraftId, group: ThreadGroup | null) {
  const store = useComposerDraftStore.getState();
  const draft = store.getDraftSession(draftId);
  if (!draft || draft.promotedTo || !readEnvironmentThreadGroupsEnabled(draft.environmentId))
    return;
  store.setLogicalProjectDraftThreadId(
    draft.logicalProjectKey,
    scopeProjectRef(draft.environmentId, draft.projectId),
    draftId,
    { group },
  );
}

/**
 * The group a group draft's first send starts its thread in, under the group's current name.
 * Undefined when the draft has no group or the machine it sends to has Thread groups off.
 */
export function draftSendGroup(
  group: ThreadGroup | undefined,
  environmentId: EnvironmentId,
): ThreadGroup | undefined {
  if (!group || !readEnvironmentThreadGroupsEnabled(environmentId)) return undefined;
  return currentThreadGroup(group, readThreadShells());
}
