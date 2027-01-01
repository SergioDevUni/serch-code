import { useAtomValue } from "@effect/atom-react";
import {
  deriveWorkflowGroups,
  isActiveSubagentStatus,
  projectedSubagentsToRuntime,
} from "@t3tools/client-runtime/state/subagentRuntime";
import { resolveSubagentPillSegment } from "@t3tools/client-runtime/state/thread-subagents";
import {
  selectThreadStatusPill,
  type ThreadStatusKind,
} from "@t3tools/client-runtime/thread-status-pill";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { msg, part, plural } from "gt-i18n";
import { type StackNavigationProp, useNavigation } from "nitro-ui-navigation";
import { Text, View } from "nitro-ui-renderer";
import { useContext, useMemo } from "react";

import { useMessages } from "../../i18n/messages.ts";
import type { DetailRoutes } from "../../routes.ts";
import { environmentThreadDetails } from "../../state/threads.ts";
import { GlassSurface } from "../../ui/GlassSurface.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { WorkDots } from "../../ui/WorkDots.tsx";
import { useTheme } from "../../ui/theme.ts";
import { useThreadTurnSubagents } from "./ThreadAgentsScreen.tsx";
import { ThreadWorkflowGroup } from "./ThreadWorkflowGroup.tsx";
import {
  ThreadAgentsActionContext,
  useThreadInspectorPreviewOpener,
} from "./threadInspectorContext.ts";

interface Segment {
  readonly kind: ThreadStatusKind;
  readonly icon: string;
  readonly label: string;
  readonly accessibilityLabel?: string;
  readonly onPress: () => void;
}

interface ThreadStatusProps {
  readonly threadRef: ScopedThreadRef;
  readonly queuedCount: number;
  readonly onOpenQueue: () => void;
}

export function ThreadStatusPill(props: ThreadStatusProps) {
  return (
    <>
      <ThreadInlineWorkflowCards threadRef={props.threadRef} />
      <StatusSegments {...props} />
    </>
  );
}

function StatusSegments(props: ThreadStatusProps) {
  const onOpenAgents = useContext(ThreadAgentsActionContext);
  const turn = useThreadTurnSubagents(props.threadRef);
  const theme = useTheme();
  const m = useMessages();
  const segments: Segment[] = [];
  const agents = onOpenAgents && resolveSubagentPillSegment(turn, m);
  if (agents && onOpenAgents) {
    segments.push({
      kind: (turn?.liveCount ?? 0) > 0 ? "background" : "completion",
      icon: "person.2",
      ...agents,
      onPress: onOpenAgents,
    });
  }
  const count = props.queuedCount;
  if (count > 0) {
    segments.push({
      kind: "activity",
      icon: "list.number",
      label: m(msg`${plural({ count }, { other: part`${{ count }} queued` })}`),
      onPress: props.onOpenQueue,
    });
  }
  const pill = selectThreadStatusPill(segments);
  if (!pill) return null;
  const ordered = [pill.primary, ...pill.more];
  return (
    <View layout={{ alignItems: "center" }}>
      <GlassSurface cornerRadius={22} layout={{ flexDirection: "row", alignItems: "center" }}>
        {ordered.map((item, index) => (
          <Pressable
            key={item.icon}
            accessibilityTitle={item.accessibilityLabel ?? item.label}
            onPress={item.onPress}
            layout={{
              height: 44,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingLeft: 12,
              paddingRight: 12,
            }}
          >
            {index > 0 ? (
              <View layout={{ width: 1, height: 16 }} style={{ background: theme.border }} />
            ) : null}
            {item.kind === "activity" ? (
              <Icon name={item.icon} size={13} color={theme.foreground} />
            ) : (
              <WorkDots
                color={theme.foreground}
                pattern={item.kind === "completion" ? "done" : "run"}
              />
            )}
            <Text fontSize={12} fontWeight="medium" color={theme.foreground}>
              {item.label}
            </Text>
          </Pressable>
        ))}
      </GlassSurface>
    </View>
  );
}

/** Cards above the composer for running workflows. The turn also lists finished ones, which would pile up over the chat. */
function ThreadInlineWorkflowCards(props: { readonly threadRef: ScopedThreadRef }) {
  const m = useMessages();
  const navigation = useNavigation<StackNavigationProp<DetailRoutes>>();
  const openInspectorPreview = useThreadInspectorPreviewOpener();
  const turn = useAtomValue(environmentThreadDetails.turnSubagentsAtom(props.threadRef));
  const workflowEntries = useMemo(() => {
    const subagents = (turn?.subagents ?? []).filter(
      (subagent) => subagent.workflow !== undefined && isActiveSubagentStatus(subagent.status),
    );
    const groups = new Map(
      deriveWorkflowGroups(projectedSubagentsToRuntime(subagents), m).map((group) => [
        group.workflow.id,
        group,
      ]),
    );
    return subagents.flatMap((subagent) => {
      const group = groups.get(subagent.id);
      return group === undefined ? [] : [{ subagent, group }];
    });
  }, [m, turn]);

  if (workflowEntries.length === 0) return null;
  return (
    <View layout={{ paddingLeft: 12, paddingRight: 12 }}>
      {workflowEntries.map(({ subagent, group }) => (
        <ThreadWorkflowGroup
          key={subagent.id}
          environmentId={props.threadRef.environmentId}
          subagent={subagent}
          group={group}
          onOpen={(childThreadId: ThreadId, title: string) => {
            if (openInspectorPreview !== null) {
              openInspectorPreview({
                type: "thread",
                environmentId: props.threadRef.environmentId,
                threadId: childThreadId,
                title,
              });
              return;
            }
            navigation.push("Thread", {
              environmentId: props.threadRef.environmentId,
              threadId: childThreadId,
              title,
              subtitle: "",
            });
          }}
        />
      ))}
    </View>
  );
}
