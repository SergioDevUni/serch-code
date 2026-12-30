import { useAtom, useAtomValue } from "@effect/atom-react";
import {
  DEFAULT_SESSION_USAGE_LIMIT,
  hasVisibleSessionUsage,
  resolveSessionUsageSummary,
  sessionRevision,
  type SessionUsageSummary,
} from "@t3tools/client-runtime/state/session-usage";
import * as Atom from "effect/reactivity/Atom";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { ChartNoAxesColumnIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { useEnvironmentQuery } from "../../state/query";
import { environmentThreadDetails, threadEnvironment } from "../../state/threads";
import { Button } from "../ui/button";
import { ThreadDetailsSection } from "./ThreadDetailsSection";

const disclosures = Atom.family((_key: string) =>
  Atom.make({ session: false, turns: true }).pipe(Atom.setIdleTTL(30 * 60_000)),
);
const toggle =
  "flex min-h-8 cursor-pointer list-none items-center gap-1.5 rounded-md py-1 font-medium text-foreground/90 hover:bg-muted/50 focus-visible:outline-ring [&::-webkit-details-marker]:hidden";
const row =
  "flex min-h-6 flex-wrap items-center justify-between gap-x-1 text-muted-foreground [&>dd]:font-medium [&>dd]:text-foreground";

function formatRate(value: number, locale: string | undefined) {
  return value.toLocaleString(locale, {
    style: "percent",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export function SessionUsage({ threadRef }: { threadRef: ScopedThreadRef }) {
  const [expanded, setExpanded] = useAtom(disclosures(scopedThreadKey(threadRef)));
  const gt = useGT();
  const locale = useFormattingLocale();
  const [limitState, setLimitState] = useState<{ threadId: string; limit: number }>({
    threadId: threadRef.threadId,
    limit: DEFAULT_SESSION_USAGE_LIMIT,
  });
  const limit =
    limitState.threadId === threadRef.threadId ? limitState.limit : DEFAULT_SESSION_USAGE_LIMIT;
  // Transcript pages do not restore omitted provider records. Keep this query mounted even
  // after the last older page is loaded, and use live events only to invalidate it.
  const revision = useAtomValue(
    environmentThreadDetails.structureValueAtom(threadRef, sessionRevision),
  );
  const query = useEnvironmentQuery(
    revision
      ? threadEnvironment.sessionUsage({
          environmentId: threadRef.environmentId,
          input: { threadId: threadRef.threadId, ...revision, limit },
        })
      : null,
  );
  const freshSummary = query.data ? resolveSessionUsageSummary(query.data, limit) : null;
  const [cached, setCached] = useState<{
    readonly threadId: string;
    readonly summary: SessionUsageSummary;
  } | null>(null);
  if (
    freshSummary !== null &&
    (cached?.threadId !== threadRef.threadId || cached.summary !== freshSummary)
  ) {
    setCached({ threadId: threadRef.threadId, summary: freshSummary });
  }
  const summary = freshSummary ?? (cached?.threadId === threadRef.threadId ? cached.summary : null);
  if (!summary && (!revision || query.isPending)) return null;
  const title = gt`Session usage`;
  const rate = summary && summary.measured === summary.totalTurns ? summary.rate : null;
  return (
    <ThreadDetailsSection
      key={scopedThreadKey(threadRef)}
      title={title}
      headingId="thread-session-usage"
      showHeading={false}
    >
      <details
        open={expanded.session}
        className="group/session mx-2.5 text-xs tabular-nums"
        onToggle={(event) => {
          const el = event.currentTarget;
          if (!el.isConnected || expanded.session === el.open) return;
          const session = el.open;
          setExpanded({ ...expanded, session });
          if (session)
            el.ownerDocument.defaultView?.requestAnimationFrame(() => {
              if (el.isConnected && el.open) el.scrollIntoView({ block: "nearest" });
            });
        }}
      >
        <summary className={toggle}>
          <ChartNoAxesColumnIcon aria-hidden className="size-4 shrink-0" />
          <span className="grow">{title}</span>
          {rate !== null ? (
            <span className="text-2xs text-muted-foreground group-open/session:hidden">{gt`${{ rate: formatRate(rate, locale) }} hit`}</span>
          ) : null}
          <ChevronRightIcon
            aria-hidden
            className="size-3.5 shrink-0 group-open/session:rotate-90"
          />
        </summary>
        {!expanded.session ? null : summary && hasVisibleSessionUsage(summary) ? (
          <SessionUsageView
            turnsOpen={expanded.turns}
            onTurnsChange={(turns) => setExpanded({ ...expanded, turns })}
            summary={summary}
            loading={query.isPending}
            onShowMore={() =>
              setLimitState({
                threadId: threadRef.threadId,
                limit: limit + DEFAULT_SESSION_USAGE_LIMIT,
              })
            }
          />
        ) : (
          <p className="py-1 text-muted-foreground">{gt`Token usage unavailable`}</p>
        )}
      </details>
    </ThreadDetailsSection>
  );
}

function SessionUsageView({
  summary,
  loading,
  onShowMore,
  turnsOpen,
  onTurnsChange,
}: {
  turnsOpen: boolean;
  onTurnsChange: (value: boolean) => void;
  summary: SessionUsageSummary;
  loading: boolean;
  onShowMore: () => void;
}) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const { input, output, cached, rate, speed, rows, measured, totalTurns, hasMore, cost } = summary;
  const number = (value: number | null) =>
    value === null ? gt`N/A` : value.toLocaleString(locale);
  const percent = (value: number | null) => (value === null ? gt`N/A` : formatRate(value, locale));
  const amount = cost ? cost.amount.toLocaleString(locale, { maximumFractionDigits: 6 }) : null;
  const costLabel =
    cost === null
      ? null
      : `${cost.estimated ? "≈ " : ""}${amount} ${cost.currency}${
          cost.pricedTurns < cost.totalTurns ? ` (${cost.pricedTurns}/${cost.totalTurns})` : ""
        }`;
  const complete = measured === totalTurns;
  return (
    <>
      {!complete ? (
        <p className="py-1 text-2xs text-muted-foreground">
          {loading
            ? gt`Loading usage…`
            : measured
              ? gt`Totals for ${{ count: measured }} of ${{ total: totalTurns }} turns`
              : gt`Token usage unavailable`}
        </p>
      ) : null}
      <dl>
        {measured > 0 ? (
          <>
            <div className="flex min-h-6 items-center justify-between font-medium">
              <dt>{gt`Total tokens`}</dt>
              <dd>{number(input + output)}</dd>
            </div>
            <div className={row}>
              <dt>{gt`Input`}</dt>
              <dd>{number(input)}</dd>
            </div>
            <div className="ms-0.5 border-s border-border/65 ps-2.5 flex min-h-5 justify-between text-2xs text-muted-foreground">
              <dt>{gt`Cached`}</dt>
              <dd>{number(cached)}</dd>
            </div>
            <div className="ms-0.5 border-s border-border/65 ps-2.5 flex min-h-5 justify-between text-2xs text-muted-foreground">
              <dt>{gt`Uncached`}</dt>
              <dd>{number(cached === null ? null : input - cached)}</dd>
            </div>
            <div className={row}>
              <dt>{gt`Output`}</dt>
              <dd>{number(output)}</dd>
            </div>
            <div className="mt-1 border-t border-border/65 pt-1 flex min-h-6 items-center justify-between gap-1">
              <dt className="text-muted-foreground">{gt`Cache hit rate`}</dt>
              <dd className="font-medium text-success-foreground">{percent(rate)}</dd>
            </div>
            {rate !== null ? (
              <div
                aria-hidden
                className="mb-2 h-1 overflow-hidden rounded-full bg-muted-foreground/20"
              >
                <div
                  className="h-full rounded-full bg-success-foreground/85"
                  style={{ width: `${rate * 100}%` }}
                />
              </div>
            ) : null}
            <div className={row}>
              <dt>{gt`Generation speed`}</dt>
              <dd>{speed === null ? gt`N/A` : gt`≈${{ speed: number(speed) }} tok/s`}</dd>
            </div>
          </>
        ) : null}
        <div className={row}>
          <dt>{gt`Est. cost`}</dt>
          <dd>{costLabel ?? gt`Unpriced`}</dd>
        </div>
      </dl>
      {summary.pricingIssue ? (
        <p className="mt-1 text-muted-foreground wrap-anywhere">
          {summary.pricingIssue.kind === "missingModel"
            ? gt`Model ID unavailable`
            : gt`No price for ${{ model: summary.pricingIssue.model }}`}
        </p>
      ) : null}
      {measured > 0 ? (
        <details
          open={turnsOpen}
          onToggle={(e) => {
            if (e.currentTarget.isConnected && turnsOpen !== e.currentTarget.open)
              onTurnsChange(e.currentTarget.open);
          }}
          className="group/turns mt-2 border-t border-border/65 pt-1"
        >
          <summary className={toggle}>
            <span className="grow">
              {gt`Usage by turn`} · {number(totalTurns)}
            </span>
            <ChevronRightIcon aria-hidden className="size-3.5 group-open/turns:rotate-90" />
          </summary>
          {turnsOpen ? (
            <>
              <table className="w-full text-end text-2xs [&_td]:py-1 [&_th]:pb-1 [&_th]:text-end [&_th]:font-normal">
                <thead className="text-muted-foreground">
                  <tr>
                    <th>
                      <span className="block text-start">{gt`Turn`}</span>
                    </th>
                    <th>{gt`Input`}</th>
                    <th>{gt`Output`}</th>
                    <th>{gt`Cache hit`}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((turn) => (
                    <tr key={turn.id} className="border-t border-border/50">
                      <td className="text-start">{number(turn.number)}</td>
                      <td>{number(turn.input)}</td>
                      <td>{number(turn.output)}</td>
                      <td className="text-success-foreground">{percent(turn.rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {hasMore ? (
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={loading}
                  onClick={onShowMore}
                >{gt`Show earlier turns`}</Button>
              ) : null}
            </>
          ) : null}
        </details>
      ) : null}
    </>
  );
}
