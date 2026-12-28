import type { SubagentPillSegment } from "@t3tools/client-runtime/state/thread-subagents";
import {
  selectThreadStatusPill,
  type ThreadStatusKind,
} from "@t3tools/client-runtime/thread-status-pill";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { msg, part, plural } from "gt-i18n";
import { Text, View } from "nitro-ui-renderer";
import { useMessages } from "../../i18n/messages.ts";
import { GlassSurface } from "../../ui/GlassSurface.tsx";
import { WorkDots } from "../../ui/WorkDots.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";
import { openQueueSheet } from "./QueueSheet.tsx";

interface Segment {
  readonly kind: ThreadStatusKind;
  readonly icon: string;
  readonly label: string;
  readonly accessibilityLabel?: string;
  readonly onPress: () => void;
}

export function ThreadStatusPill(props: {
  readonly threadRef: ScopedThreadRef;
  readonly queuedCount: number;
  readonly agents: SubagentPillSegment | null;
  readonly working: boolean;
  readonly onOpenAgents: () => void;
}) {
  const theme = useTheme();
  const m = useMessages();
  const segments: Segment[] = [];
  if (props.agents) {
    segments.push({
      kind: props.working ? "background" : "completion",
      icon: "person.2",
      ...props.agents,
      onPress: props.onOpenAgents,
    });
  }
  const count = props.queuedCount;
  if (count > 0) {
    segments.push({
      kind: "activity",
      icon: "list.number",
      label: m(msg`${plural({ count }, { other: part`${{ count }} queued` })}`),
      onPress: () => openQueueSheet(props.threadRef),
    });
  }
  if (!segments.length) return null;
  const pill = selectThreadStatusPill(segments);
  const ordered = pill ? [pill.primary, ...pill.more] : segments;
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
