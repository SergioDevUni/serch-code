import type {
  OrchestrationV2ProviderThread,
  OrchestrationV2ProviderTurn,
  SessionUsagePricing,
  SessionUsageSummary,
  SessionUsageSummaryCost,
  SessionUsageSummaryRow,
} from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { inputCacheHitRate } from "./usageMerge.ts";

export const DEFAULT_SESSION_USAGE_LIMIT = 10;
export const MAX_SESSION_USAGE_LIMIT = 500;

export function clampSessionUsageLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_SESSION_USAGE_LIMIT;
  return Math.min(MAX_SESSION_USAGE_LIMIT, Math.max(0, Math.floor(limit)));
}

export type SessionCost = SessionUsageSummaryCost;
export type SessionUsageRow = SessionUsageSummaryRow;

export function isEligibleSessionTurn(turn: OrchestrationV2ProviderTurn): boolean {
  return (
    !turn.promptDropped &&
    !turn.turnTokenUsage?.localCommand &&
    turn.status !== "running" &&
    turn.status !== "pending" &&
    (turn.status === "completed" || turn.turnTokenUsage?.usageStatus === "complete")
  );
}

export function compareSessionTurns(
  a: Pick<OrchestrationV2ProviderTurn, "startedAt" | "ordinal">,
  b: Pick<OrchestrationV2ProviderTurn, "startedAt" | "ordinal">,
): number {
  return (
    (a.startedAt ? DateTime.toEpochMillis(a.startedAt) : 0) -
      (b.startedAt ? DateTime.toEpochMillis(b.startedAt) : 0) || a.ordinal - b.ordinal
  );
}

export function isDshMissingSessionTurn(
  turn: Pick<OrchestrationV2ProviderTurn, "turnTokenUsage">,
  thread: Pick<OrchestrationV2ProviderThread, "driver" | "providerInstanceId"> | undefined,
): boolean {
  return (
    thread?.driver === "acpRegistry" &&
    thread.providerInstanceId === "dsh" &&
    (!turn.turnTokenUsage || turn.turnTokenUsage.usageStatus === "unavailable")
  );
}

export function resolveSessionThreadCost(
  turns: readonly Pick<OrchestrationV2ProviderTurn, "providerThreadId">[],
  activeProviderThreadId: OrchestrationV2ProviderThread["id"] | null,
  roots: ReadonlyMap<
    OrchestrationV2ProviderThread["id"],
    Pick<OrchestrationV2ProviderThread, "contextUsage">
  >,
): { readonly amount: number; readonly currency: string } | null {
  const first = turns[0];
  if (first === undefined) return null;
  if (!turns.every((turn) => turn.providerThreadId === activeProviderThreadId)) return null;
  return roots.get(first.providerThreadId)?.contextUsage?.cost ?? null;
}

export function summarizeSessionCost(
  turns: readonly Pick<OrchestrationV2ProviderTurn, "id" | "turnTokenUsage">[],
  threadCost: { readonly amount: number; readonly currency: string } | null,
  pricing: SessionUsagePricing | null,
): SessionCost | null {
  const fallback: SessionCost | null = threadCost
    ? {
        amount: threadCost.amount,
        currency: threadCost.currency,
        estimated: false,
        pricedTurns: 1,
        totalTurns: 1,
      }
    : null;
  if (pricing === null) return fallback;
  const costs = new Map(pricing.turns.map((turn) => [turn.turnId, turn.cost]));
  const complete = turns.filter((turn) => turn.turnTokenUsage?.usageStatus === "complete");
  let amount = 0;
  let currency: string | null = null;
  let estimated = false;
  let pricedTurns = 0;
  for (const turn of complete) {
    const cost = costs.get(turn.id);
    if (!cost) continue;
    if (currency !== null && currency !== cost.currency) return fallback;
    currency = cost.currency;
    amount += cost.amount;
    estimated ||= cost.source === "modelPriced";
    pricedTurns++;
  }
  if (currency === null) return fallback;
  return {
    amount,
    currency,
    estimated,
    pricedTurns,
    totalTurns: complete.length,
  };
}

export function summarizeSession(turns: readonly OrchestrationV2ProviderTurn[]) {
  let input = 0,
    output = 0,
    cached: number | null = 0,
    duration: number | null = 0,
    measured = 0;
  const rows = turns.map((turn, index) => {
    const usage = turn.turnTokenUsage;
    const base = { id: turn.id, number: index + 1 };
    if (usage?.usageStatus !== "complete")
      return { ...base, input: null, output: null, rate: null };
    const hits = usage.cachedInputTokens;
    const valid = hits !== undefined && hits <= usage.inputTokens;
    measured++;
    input += usage.inputTokens;
    output += usage.outputTokens;
    if (!valid && usage.inputTokens > 0) cached = null;
    else if (cached !== null) cached += hits ?? 0;
    const generationMs =
      usage.generationMs ??
      (turn.startedAt && turn.completedAt
        ? DateTime.toEpochMillis(turn.completedAt) - DateTime.toEpochMillis(turn.startedAt)
        : undefined);
    if (!generationMs && usage.outputTokens > 0) duration = null;
    else if (duration !== null && generationMs && generationMs > 0) duration += generationMs;
    return {
      ...base,
      input: usage.inputTokens,
      output: usage.outputTokens,
      rate: valid ? inputCacheHitRate(hits, usage.inputTokens) : null,
    };
  });
  return {
    rows: rows.reverse(),
    measured,
    input,
    output,
    cached,
    rate: cached === null ? null : inputCacheHitRate(cached, input),
    speed: duration && output ? Math.round((output * 1000) / duration) : null,
  };
}

export function buildSessionUsageSummary(input: {
  readonly turns: readonly OrchestrationV2ProviderTurn[];
  readonly threadCost: { readonly amount: number; readonly currency: string } | null;
  readonly pricing: SessionUsagePricing | null;
  readonly lastMissing: OrchestrationV2ProviderTurn["id"] | null;
  readonly limit: number;
}): SessionUsageSummary {
  const summary = summarizeSession(input.turns);
  const cost = summarizeSessionCost(input.turns, input.threadCost, input.pricing);
  const pricingIssue =
    !cost || cost.pricedTurns < cost.totalTurns
      ? input.pricing?.turns.findLast(
          ({ pricingIssue }) =>
            pricingIssue &&
            (pricingIssue.kind !== "missingRate" ||
              input.pricing?.pricing.status !== "unavailable"),
        )?.pricingIssue
      : undefined;
  const clamped = clampSessionUsageLimit(input.limit);
  return {
    ...(pricingIssue && { pricingIssue }),
    rows: summary.rows.slice(0, clamped),
    hasMore: summary.rows.length > clamped,
    totalTurns: summary.rows.length,
    measured: summary.measured,
    input: summary.input,
    output: summary.output,
    cached: summary.cached,
    rate: summary.rate,
    speed: summary.speed,
    cost,
    lastTurnId: input.turns.at(-1)?.id ?? null,
    lastMissing: input.lastMissing,
    pricing: input.pricing?.pricing ?? null,
  };
}
