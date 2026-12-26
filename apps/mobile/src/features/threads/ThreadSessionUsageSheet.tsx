import { useAtomValue } from "@effect/atom-react";
import {
  DEFAULT_SESSION_USAGE_LIMIT,
  hasVisibleSessionUsage,
  resolveSessionUsageSummary,
  sessionRevision,
  type SessionUsageSummary,
} from "@t3tools/client-runtime/state/session-usage";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { useGT } from "gt-react-native";
import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { useFormattingLocale } from "../../i18n/formattingLocale";
import { environmentThreadDetails, threadEnvironment } from "../../state/threads";

const EMPTY_SESSION_USAGE_ATOM = Atom.make(AsyncResult.initial<null, never>(false)).pipe(
  Atom.withLabel("mobile-session-usage:empty"),
);

type SessionUsageTarget = { readonly environmentId: EnvironmentId; readonly threadId: ThreadId };

function SummaryRow({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <View className="flex-row items-center justify-between gap-3 py-1.5">
      <Text
        className={muted ? "pl-3 text-xs text-foreground-muted" : "text-sm text-foreground-muted"}
      >
        {label}
      </Text>
      <Text
        className={
          muted
            ? "text-xs font-medium tabular-nums text-foreground"
            : "text-sm font-medium tabular-nums text-foreground"
        }
      >
        {value}
      </Text>
    </View>
  );
}

export function ThreadSessionUsageSheet({ route }: StaticScreenProps<SessionUsageTarget>) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { environmentId, threadId } = route.params;
  const threadRef = useMemo(
    () => scopeThreadRef(environmentId, threadId),
    [environmentId, threadId],
  );
  const [limit, setLimit] = useState(DEFAULT_SESSION_USAGE_LIMIT);
  const revision = useAtomValue(
    environmentThreadDetails.structureValueAtom(threadRef, sessionRevision),
  );
  const queryAtom = useMemo(
    () =>
      revision
        ? threadEnvironment.sessionUsage({
            environmentId,
            input: { threadId, ...revision, limit },
          })
        : EMPTY_SESSION_USAGE_ATOM,
    [environmentId, threadId, revision, limit],
  );
  const result = useAtomValue(queryAtom);
  const raw = AsyncResult.getOrElse(result, () => null);
  const freshSummary = raw ? resolveSessionUsageSummary(raw, limit) : null;
  const [cached, setCached] = useState<SessionUsageSummary | null>(null);
  if (freshSummary !== null && freshSummary !== cached) {
    setCached(freshSummary);
  }
  const summary = freshSummary ?? cached;
  const loading = revision !== null && result.waiting;

  const formatNumber = (value: number | null) =>
    value === null ? gt`N/A` : value.toLocaleString(locale);
  const formatPercent = (value: number | null) =>
    value === null
      ? gt`N/A`
      : value.toLocaleString(locale, {
          style: "percent",
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
  const cost = summary?.cost ?? null;
  const amount = cost ? cost.amount.toLocaleString(locale, { maximumFractionDigits: 6 }) : null;
  const costLabel =
    cost === null
      ? gt`Unpriced`
      : `${cost.estimated ? "≈ " : ""}${amount} ${cost.currency}${
          cost.pricedTurns < cost.totalTurns ? ` (${cost.pricedTurns}/${cost.totalTurns})` : ""
        }`;
  const complete = summary ? summary.measured === summary.totalTurns : false;

  return (
    <ScreenContent>
      <SheetHeader title={gt`Session usage`} onClose={() => navigation.goBack()} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: Math.max(insets.bottom, 20),
          gap: 16,
        }}
      >
        {!summary || !hasVisibleSessionUsage(summary) ? (
          <Text className="text-sm text-foreground-muted">
            {loading || (!summary && revision !== null)
              ? gt`Loading usage…`
              : gt`Token usage unavailable`}
          </Text>
        ) : (
          <>
            {!complete ? (
              <Text className="text-xs text-foreground-muted">
                {loading
                  ? gt`Loading usage…`
                  : summary.measured
                    ? gt`Totals for ${{ count: summary.measured }} of ${{ total: summary.totalTurns }} turns`
                    : gt`Token usage unavailable`}
              </Text>
            ) : null}

            <View className="rounded-xl border border-border bg-card px-3.5 py-2">
              {summary.measured > 0 ? (
                <>
                  <SummaryRow
                    label={gt`Total tokens`}
                    value={formatNumber(summary.input + summary.output)}
                  />
                  <SummaryRow label={gt`Input`} value={formatNumber(summary.input)} />
                  <SummaryRow label={gt`Cached`} value={formatNumber(summary.cached)} muted />
                  <SummaryRow
                    label={gt`Uncached`}
                    value={formatNumber(
                      summary.cached === null ? null : summary.input - summary.cached,
                    )}
                    muted
                  />
                  <SummaryRow label={gt`Output`} value={formatNumber(summary.output)} />
                  <SummaryRow label={gt`Cache hit rate`} value={formatPercent(summary.rate)} />
                  {summary.rate !== null ? (
                    <View className="my-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                      <View
                        className="h-full rounded-full bg-foreground"
                        style={{ width: `${Math.min(100, Math.max(0, summary.rate * 100))}%` }}
                      />
                    </View>
                  ) : null}
                  <SummaryRow
                    label={gt`Generation speed`}
                    value={
                      summary.speed === null
                        ? gt`N/A`
                        : gt`≈${{ speed: formatNumber(summary.speed) }} tok/s`
                    }
                  />
                </>
              ) : null}
              <SummaryRow label={gt`Est. cost`} value={costLabel} />
              {summary.pricingIssue ? (
                <Text className="text-xs text-muted-foreground" selectable>
                  {summary.pricingIssue.kind === "missingModel"
                    ? gt`Model ID unavailable`
                    : gt`No price for ${{ model: summary.pricingIssue.model }}`}
                </Text>
              ) : null}
            </View>

            {summary.measured > 0 ? (
              <View className="gap-2">
                <Text className="text-sm font-medium text-foreground">
                  {gt`Usage by turn`} · {formatNumber(summary.totalTurns)}
                </Text>
                <View className="overflow-hidden rounded-xl border border-border bg-card">
                  <View className="flex-row border-b border-border px-3 py-2">
                    <Text className="w-12 text-xs text-foreground-muted">{gt`Turn`}</Text>
                    <Text className="flex-1 text-right text-xs text-foreground-muted">{gt`Input`}</Text>
                    <Text className="flex-1 text-right text-xs text-foreground-muted">{gt`Output`}</Text>
                    <Text className="w-20 text-right text-xs text-foreground-muted">{gt`Cache hit`}</Text>
                  </View>
                  {summary.rows.map((turn) => (
                    <View
                      key={turn.id}
                      className="flex-row items-center border-t border-border/50 px-3 py-2"
                    >
                      <Text className="w-12 text-xs tabular-nums text-foreground">
                        {formatNumber(turn.number)}
                      </Text>
                      <Text className="flex-1 text-right text-xs tabular-nums text-foreground">
                        {formatNumber(turn.input)}
                      </Text>
                      <Text className="flex-1 text-right text-xs tabular-nums text-foreground">
                        {formatNumber(turn.output)}
                      </Text>
                      <Text className="w-20 text-right text-xs tabular-nums text-foreground">
                        {formatPercent(turn.rate)}
                      </Text>
                    </View>
                  ))}
                </View>
                {summary.hasMore ? (
                  <Button
                    tone="text"
                    size="compact"
                    disabled={loading}
                    onPress={() => setLimit((n) => n + DEFAULT_SESSION_USAGE_LIMIT)}
                    label={gt`Show earlier turns`}
                  />
                ) : null}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </ScreenContent>
  );
}
