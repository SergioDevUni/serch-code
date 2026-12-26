import { useAtomValue } from "@effect/atom-react";
import {
  DEFAULT_SESSION_USAGE_LIMIT,
  hasVisibleSessionUsage,
  resolveSessionUsageSummary,
  sessionRevision,
  type SessionUsageSummary,
} from "@t3tools/client-runtime/state/session-usage";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { msg } from "gt-i18n";
import { useMemo, useState } from "react";
import { useRoute } from "nitro-ui-navigation";
import { Text, View } from "nitro-ui-renderer";

import { useFormattingLocale, useMessages } from "../../i18n/messages.ts";
import type { DetailRoutes } from "../../routes.ts";
import { environmentThreadDetails, threadEnvironment } from "../../state/threads.ts";
import { Button } from "../../ui/Button.tsx";
import { ScrollPage } from "../../ui/ScrollPage.tsx";
import { useTheme } from "../../ui/theme.ts";

const EMPTY_SESSION_USAGE_ATOM = Atom.make(AsyncResult.initial<null, never>(false)).pipe(
  Atom.withLabel("mobile-nitro-session-usage:empty"),
);

function SummaryRow(props: {
  readonly label: string;
  readonly value: string;
  readonly muted?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      layout={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        paddingVertical: 6,
        paddingLeft: props.muted ? 12 : 0,
      }}
    >
      <Text fontSize={props.muted ? 12 : 14} color={theme.muted}>
        {props.label}
      </Text>
      <Text fontSize={props.muted ? 12 : 14} fontWeight="semibold" color={theme.foreground}>
        {props.value}
      </Text>
    </View>
  );
}

/** apps/mobile's ThreadSessionUsageSheet: per-session token totals, cache hit rate, speed, and cost. */
export function ThreadSessionUsageScreen() {
  const theme = useTheme();
  const m = useMessages();
  const locale = useFormattingLocale();
  const params = useRoute().params as DetailRoutes["ThreadSessionUsage"];
  const { environmentId, threadId } = params;
  const [threadRef] = useState<ScopedThreadRef>(() => ({ environmentId, threadId }));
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
    value === null ? m(msg("N/A")) : value.toLocaleString(locale);
  const formatPercent = (value: number | null) =>
    value === null
      ? m(msg("N/A"))
      : value.toLocaleString(locale, {
          style: "percent",
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
  const cost = summary?.cost ?? null;
  const amount = cost ? cost.amount.toLocaleString(locale, { maximumFractionDigits: 6 }) : null;
  const costLabel =
    cost === null
      ? m(msg("Unpriced"))
      : `${cost.estimated ? "≈ " : ""}${amount} ${cost.currency}${
          cost.pricedTurns < cost.totalTurns ? ` (${cost.pricedTurns}/${cost.totalTurns})` : ""
        }`;
  const complete = summary ? summary.measured === summary.totalTurns : false;

  return (
    <View layout={{ flex: 1 }} style={{ background: theme.screen }}>
      <ScrollPage gap={16} paddingTop={14} paddingBottom={24} paddingHorizontal={16}>
        {!summary || !hasVisibleSessionUsage(summary) ? (
          <Text fontSize={14} color={theme.muted}>
            {loading || (!summary && revision !== null)
              ? m(msg("Loading usage…"))
              : m(msg("Token usage unavailable"))}
          </Text>
        ) : (
          <>
            {!complete ? (
              <Text fontSize={12} color={theme.muted}>
                {loading
                  ? m(msg("Loading usage…"))
                  : summary.measured
                    ? m(
                        msg`Totals for ${{ count: summary.measured }} of ${{ total: summary.totalTurns }} turns`,
                      )
                    : m(msg("Token usage unavailable"))}
              </Text>
            ) : null}

            <View
              key="totals"
              layout={{ paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1 }}
              style={{
                background: theme.card,
                borderColor: theme.border,
                cornerRadius: 12,
              }}
            >
              {summary.measured > 0 ? (
                <>
                  <SummaryRow
                    label={m(msg("Total tokens"))}
                    value={formatNumber(summary.input + summary.output)}
                  />
                  <SummaryRow label={m(msg("Input"))} value={formatNumber(summary.input)} />
                  <SummaryRow label={m(msg("Cached"))} value={formatNumber(summary.cached)} muted />
                  <SummaryRow
                    label={m(msg("Uncached"))}
                    value={formatNumber(
                      summary.cached === null ? null : summary.input - summary.cached,
                    )}
                    muted
                  />
                  <SummaryRow label={m(msg("Output"))} value={formatNumber(summary.output)} />
                  <SummaryRow
                    label={m(msg("Cache hit rate"))}
                    value={formatPercent(summary.rate)}
                  />
                  {summary.rate !== null ? (
                    <View
                      layout={{ marginVertical: 6, height: 6 }}
                      style={{
                        background: theme.border,
                        cornerRadius: 3,
                      }}
                    >
                      <View
                        layout={{
                          height: 6,
                          width: `${Math.min(100, Math.max(0, summary.rate * 100))}%`,
                        }}
                        style={{
                          background: theme.foreground,
                          cornerRadius: 3,
                        }}
                      />
                    </View>
                  ) : null}
                  <SummaryRow
                    label={m(msg("Generation speed"))}
                    value={
                      summary.speed === null
                        ? m(msg("N/A"))
                        : m(msg`≈${{ speed: formatNumber(summary.speed) }} tok/s`)
                    }
                  />
                </>
              ) : null}
              <SummaryRow label={m(msg("Est. cost"))} value={costLabel} />
              {summary.pricingIssue ? (
                <Text fontSize={12} color={theme.muted}>
                  {summary.pricingIssue.kind === "missingModel"
                    ? m(msg("Model ID unavailable"))
                    : m(msg`No price for ${{ model: summary.pricingIssue.model }}`)}
                </Text>
              ) : null}
            </View>

            {summary.measured > 0 ? (
              <View key="turns" layout={{ gap: 8 }}>
                <Text fontSize={14} fontWeight="semibold" color={theme.foreground}>
                  {`${m(msg("Usage by turn"))} · ${formatNumber(summary.totalTurns)}`}
                </Text>
                <View
                  layout={{ borderWidth: 1 }}
                  style={{
                    background: theme.card,
                    borderColor: theme.border,
                    cornerRadius: 12,
                  }}
                >
                  <View
                    layout={{
                      flexDirection: "row",
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                    }}
                  >
                    <Text fontSize={12} color={theme.muted} layout={{ width: 48 }}>
                      {m(msg("Turn"))}
                    </Text>
                    <Text fontSize={12} color={theme.muted} textAlign="end" layout={{ flex: 1 }}>
                      {m(msg("Input"))}
                    </Text>
                    <Text fontSize={12} color={theme.muted} textAlign="end" layout={{ flex: 1 }}>
                      {m(msg("Output"))}
                    </Text>
                    <Text fontSize={12} color={theme.muted} textAlign="end" layout={{ width: 80 }}>
                      {m(msg("Cache hit"))}
                    </Text>
                  </View>
                  {summary.rows.map((turn) => (
                    <View key={turn.id}>
                      <View layout={{ height: 1 }} style={{ background: theme.border }} />
                      <View
                        layout={{
                          flexDirection: "row",
                          alignItems: "center",
                          paddingHorizontal: 12,
                          paddingVertical: 8,
                        }}
                      >
                        <Text fontSize={12} color={theme.foreground} layout={{ width: 48 }}>
                          {formatNumber(turn.number)}
                        </Text>
                        <Text
                          fontSize={12}
                          color={theme.foreground}
                          textAlign="end"
                          layout={{ flex: 1 }}
                        >
                          {formatNumber(turn.input)}
                        </Text>
                        <Text
                          fontSize={12}
                          color={theme.foreground}
                          textAlign="end"
                          layout={{ flex: 1 }}
                        >
                          {formatNumber(turn.output)}
                        </Text>
                        <Text
                          fontSize={12}
                          color={theme.foreground}
                          textAlign="end"
                          layout={{ width: 80 }}
                        >
                          {formatPercent(turn.rate)}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
                {summary.hasMore ? (
                  <Button
                    label={m(msg("Show earlier turns"))}
                    tone="secondary"
                    disabled={loading}
                    onPress={() => setLimit((n) => n + DEFAULT_SESSION_USAGE_LIMIT)}
                  />
                ) : null}
              </View>
            ) : null}
          </>
        )}
      </ScrollPage>
    </View>
  );
}
