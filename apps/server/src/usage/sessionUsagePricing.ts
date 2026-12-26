import type { ProviderTurnId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ProviderTurn,
  SessionUsageTurnCost,
} from "@t3tools/contracts/orchestrationV2";
import type { UsageProviderKind, UsageTokenTotals } from "@t3tools/contracts/usage";
import type { UsageRecord } from "@t3tools/provider-core/server/usage";
import * as DateTime from "effect/DateTime";
import { resolveUsageModel, type AggregateOptions } from "./usageAggregation.ts";
import {
  priceUsageWithCacheSavings,
  ratesAt,
  recordRate,
  type PricedRecord,
  type RateTable,
} from "./usagePricing.ts";

export interface SessionRequest extends PricedRecord {
  readonly unknownReads: boolean;
  readonly unknownWrites: boolean;
}

export interface SessionTurnPricingInput {
  readonly requests?: readonly SessionRequest[];
  readonly turnId: ProviderTurnId;
  readonly model: string | null;
  readonly models: readonly string[];
  readonly totals: UsageTokenTotals;
  readonly unknownReads: boolean;
  readonly unknownWrites: boolean;
  readonly start: number | null;
  readonly end: number | null;
}

export interface SessionPriceSource {
  readonly provider?: UsageProviderKind;
  readonly records?: readonly UsageRecord[];
  readonly requireRecords?: boolean;
  readonly unknownSpeed?: boolean;
  readonly rateModel?: AggregateOptions["rateModel"];
}

export function sessionTurnPricingInput(
  turn: OrchestrationV2ProviderTurn,
  requests?: readonly SessionRequest[],
): SessionTurnPricingInput | null {
  const usage = turn.turnTokenUsage;
  if (usage?.usageStatus !== "complete" || usage.localCommand) return null;
  const reported = [...new Set((usage.models ?? []).map((model) => model.trim()).filter(Boolean))];
  const fallback = requests ? undefined : turn.model?.trim();
  const models = reported.length || !fallback ? reported : [fallback];
  const cached = usage.cachedInputTokens ?? 0;
  const written = usage.cacheCreationTokens ?? 0;
  if (cached + written > usage.inputTokens) return null;
  return {
    turnId: turn.id,
    ...(requests && { requests }),
    model: models.length === 1 ? models[0]! : null,
    models,
    start: turn.startedAt ? DateTime.toEpochMillis(turn.startedAt) : null,
    end: turn.completedAt ? DateTime.toEpochMillis(turn.completedAt) : null,
    unknownReads: usage.cachedInputTokens === undefined,
    unknownWrites: usage.cacheCreationTokens === undefined,
    totals: {
      uncachedInputTokens: usage.inputTokens - cached - written,
      cachedInputTokens: cached,
      cacheCreationTokens: written,
      outputTokens: usage.outputTokens,
      reasoningTokens: usage.reasoningTokens ?? 0,
    },
  };
}

// Sorted once per native session. A turn may contain many requests and several models.
export function turnRecords(input: SessionTurnPricingInput, records: readonly UsageRecord[]) {
  const { start, end, totals } = input;
  if (start === null || end === null || start > end) return [];
  let low = 0,
    high = records.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (records[mid]!.timestampMs < start) low = mid + 1;
    else high = mid;
  }
  let stop = low,
    uncached = 0,
    cached = 0,
    writes = 0,
    output = 0;
  while (stop < records.length && records[stop]!.timestampMs <= end) {
    const t = records[stop++]!.totals;
    uncached += t.uncachedInputTokens;
    cached += t.cachedInputTokens;
    writes += t.cacheCreationTokens;
    output += t.outputTokens;
  }
  if (low === stop) return [];
  if (
    output !== totals.outputTokens ||
    uncached + cached + writes !==
      totals.uncachedInputTokens + totals.cachedInputTokens + totals.cacheCreationTokens ||
    (!input.unknownReads && cached !== totals.cachedInputTokens) ||
    (!input.unknownWrites && writes !== totals.cacheCreationTokens)
  )
    return null;
  return records.slice(low, stop);
}

export function priceSessionTurn(
  rates: RateTable,
  overrides: RateTable | undefined,
  aliases: ReadonlyMap<string, string>,
  input: SessionTurnPricingInput,
  source: SessionPriceSource = {},
): SessionUsageTurnCost {
  const unknown = { turnId: input.turnId, cost: null };
  const matched = turnRecords(input, source.records ?? []);
  if (!matched) return unknown;
  const options = {
    rates,
    modelAliases: aliases,
    ...(source.rateModel && { rateModel: source.rateModel }),
  };
  let calls: readonly PricedRecord[] = input.requests ?? matched;
  if (!calls.length) {
    if (!input.models.length && !source.requireRecords) {
      return { ...unknown, pricingIssue: { kind: "missingModel" } };
    }
    if (source.requireRecords || !input.model) return unknown;
    const rateModel = source.provider && source.rateModel?.(source.provider, input.model);
    calls = [
      {
        model: input.model,
        ...(rateModel && { rateModel }),
        totals: input.totals,
        speed: "standard",
        reportedCostUsd: null,
      },
    ];
  }
  let amount = 0;
  let estimated = false;
  const models = new Set<string>();
  for (const [index, call] of calls.entries()) {
    const record = resolveUsageModel(call, options, source.provider);
    const rate = overrides?.get(record.model) ?? recordRate(rates, record);
    if (!rate && record.reportedCostUsd === null) {
      return { ...unknown, pricingIssue: { kind: "missingRate", model: call.model } };
    }
    const speedUnknown = matched.length
      ? matched[index]?.unresolvedServiceTierTurnId !== undefined
      : source.unknownSpeed;
    const effective = rate && ratesAt(rate, record.speed, record.totals, record.modelCalls);
    if (rate && effective && record.reportedCostUsd === null) {
      if (speedUnknown && (rate.fast || rate.ultrafast)) return unknown;
      if (
        record.totals.cacheCreationTokens > 0 &&
        record.cacheCreation1hTokens === undefined &&
        effective.cacheCreationCostPerToken !== effective.cacheCreation1hCostPerToken
      )
        return unknown;
    }
    if (!matched.length) {
      const counters = input.requests?.[index] ?? input;
      const { uncachedInputTokens, cachedInputTokens, cacheCreationTokens } = record.totals;
      const prompt = uncachedInputTokens + cachedInputTokens + cacheCreationTokens;
      // A sum above a tier cannot tell us which individual requests crossed it.
      if (
        !rate ||
        !effective ||
        (!input.requests && rate.contextTiers.some((tier) => prompt > tier.thresholdTokens)) ||
        (uncachedInputTokens > 0 &&
          counters.unknownReads &&
          effective.cacheReadCostPerToken !== effective.inputCostPerToken) ||
        (uncachedInputTokens > 0 &&
          counters.unknownWrites &&
          (effective.cacheCreationCostPerToken !== effective.inputCostPerToken ||
            effective.cacheCreation1hCostPerToken !== effective.inputCostPerToken))
      )
        return unknown;
    }
    const priced = priceUsageWithCacheSavings(rates, record, overrides);
    if (priced.costSource === "unpriced") return unknown;
    estimated ||= priced.costSource === "modelPriced";
    amount += priced.costUsd;
    models.add(call.model);
  }
  return {
    turnId: input.turnId,
    cost: {
      amount,
      currency: "USD",
      source: estimated ? "modelPriced" : "providerReported",
      models: [...models],
    },
  };
}
