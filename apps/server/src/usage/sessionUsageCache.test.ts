import { NodeId, ProviderThreadId, ProviderTurnId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ProviderThread,
  OrchestrationV2ProviderTurn,
  OrchestrationV2ThreadProjection,
} from "@t3tools/contracts/orchestrationV2";
import { describe, expect, it } from "vite-plus/test";
import { priceSessionTurn, type SessionTurnPricingInput } from "./sessionUsagePricing.ts";
import { createOverrideRateTable, type RateTable } from "./usagePricing.ts";
import {
  planSessionUsageRefresh,
  SessionUsageCache,
  type SessionUsageTurnMetaRow,
} from "./sessionUsageCache.ts";

const threadId = ThreadId.make("thread-1");
const providerThreadId = ProviderThreadId.make("root-1");
const thread = {
  id: threadId,
  activeProviderThreadId: providerThreadId,
} as OrchestrationV2ThreadProjection["thread"];
const roots = new Map<ProviderThreadId, OrchestrationV2ProviderThread>([
  [
    providerThreadId,
    {
      id: providerThreadId,
      appThreadId: threadId,
      ownerNodeId: null,
      driver: "codex",
      providerInstanceId: "codex",
      contextUsage: null,
    } as unknown as OrchestrationV2ProviderThread,
  ],
]);

function turn(ordinal: number, inputTokens = 100): OrchestrationV2ProviderTurn {
  return {
    id: ProviderTurnId.make(`turn-${ordinal}`),
    providerThreadId,
    nodeId: NodeId.make("node-1"),
    ordinal,
    status: "completed",
    startedAt: null,
    completedAt: null,
    nativeTurnRef: null,
    runAttemptId: null,
    turnTokenUsage: {
      usageScope: "main_agent",
      usageStatus: "complete",
      hasSubagents: false,
      inputTokens,
      cachedInputTokens: 20,
      outputTokens: 10,
    },
  };
}

function meta(ordinal: number, payloadBytes = 100): SessionUsageTurnMetaRow {
  return {
    provider_turn_id: `turn-${ordinal}`,
    provider_thread_id: providerThreadId,
    ordinal,
    status: "completed",
    started_at: null,
    completed_at: null,
    usage_key: String(payloadBytes),
    native_session: null,
    selection: null,
  };
}

describe("SessionUsageCache", () => {
  it("reprices recovered requests after an override change without rereading history", () => {
    const cache = new SessionUsageCache();
    const model = "marin/deepseek-v4.1-flash-1214";
    const first = turn(1);
    const options = { threadId, thread, roots, metaRows: [meta(1)], deletedTurnIds: [], limit: 1 };
    const preparedPricing = (revision: string, overrides?: RateTable) => ({
      revision: () => revision,
      pricing: { fetchedAt: null, status: "cached" as const },
      priceTurn: (input: SessionTurnPricingInput) =>
        priceSessionTurn(new Map(), overrides, new Map(), input),
    });
    const summary = cache.applyRefresh({
      ...options,
      refreshedTurns: [first],
      callsByTurn: new Map([
        [
          first.id,
          [
            {
              model,
              speed: "standard",
              reportedCostUsd: null,
              unknownReads: false,
              unknownWrites: false,
              totals: {
                uncachedInputTokens: 80,
                cachedInputTokens: 20,
                cacheCreationTokens: 0,
                outputTokens: 10,
                reasoningTokens: 0,
              },
            },
          ],
        ],
      ]),
      preparedPricing: preparedPricing("original"),
    });
    expect(summary.pricingIssue).toEqual({ kind: "missingRate", model });
    const overrides = createOverrideRateTable({
      [model]: {
        inputCostPerMillionTokens: 1,
        cacheReadCostPerMillionTokens: 0.1,
        outputCostPerMillionTokens: 3,
      },
    });
    const updated = cache.applyRefresh({
      ...options,
      refreshedTurns: [],
      preparedPricing: preparedPricing("override", overrides),
    });
    expect(updated.pricingIssue).toBeUndefined();
    expect(updated.cost?.amount).toBeCloseTo(112 / 1e6, 12);
    const missing = cache.applyRefresh({
      ...options,
      refreshedTurns: [{ ...first, model }],
      callsByTurn: new Map([[first.id, []]]),
      preparedPricing: preparedPricing("override", overrides),
    });
    expect(missing.cost).toBeNull();
    expect(missing.pricingIssue).toEqual({ kind: "missingModel" });
  });

  it("refreshes only new or changed turns and evicts rolled-back turns", () => {
    const cache = new SessionUsageCache();
    const initialMeta = [meta(1), meta(2)];
    const firstPlan = planSessionUsageRefresh(cache.getCached(threadId), initialMeta, roots);
    expect(firstPlan).toEqual({ deletedTurnIds: [], dirtyTurnIds: ["turn-1", "turn-2"] });

    let priceCalls = 0;
    const preparedPricing = {
      revision: () => "rev-1",
      pricing: { fetchedAt: null, status: "cached" as const },
      priceTurn: (input: { readonly turnId: ProviderTurnId }) => {
        priceCalls++;
        return {
          turnId: input.turnId,
          cost: { amount: 0.01, currency: "USD", source: "modelPriced" as const, models: ["m"] },
        };
      },
    };

    const s1 = cache.applyRefresh({
      threadId,
      thread,
      metaRows: initialMeta,
      roots,
      deletedTurnIds: [],
      refreshedTurns: [turn(1, 100), turn(2, 200)],
      preparedPricing,
      limit: 1,
    });
    expect(s1).toMatchObject({ totalTurns: 2, measured: 2, input: 300, hasMore: true });
    expect(s1.rows.map((row) => row.id)).toEqual(["turn-2"]);
    expect(priceCalls).toBe(2);

    // Adding turn 3 refreshes and prices only turn 3.
    const nextMeta = [meta(1), meta(2), meta(3)];
    const nextPlan = planSessionUsageRefresh(cache.getCached(threadId), nextMeta, roots);
    expect(nextPlan).toEqual({ deletedTurnIds: [], dirtyTurnIds: ["turn-3"] });
    const s2 = cache.applyRefresh({
      threadId,
      thread,
      metaRows: nextMeta,
      roots,
      deletedTurnIds: nextPlan.deletedTurnIds,
      refreshedTurns: [turn(3, 50)],
      preparedPricing,
      limit: 10,
    });
    expect(s2).toMatchObject({ totalTurns: 3, input: 350, hasMore: false });
    expect(priceCalls).toBe(3);

    // Rolling back turn 2 & 3 evicts them immediately without re-pricing turn 1.
    const rolledBackMeta = [meta(1)];
    const rollbackPlan = planSessionUsageRefresh(cache.getCached(threadId), rolledBackMeta, roots);
    expect(rollbackPlan).toEqual({ deletedTurnIds: ["turn-2", "turn-3"], dirtyTurnIds: [] });
    const s3 = cache.applyRefresh({
      threadId,
      thread,
      metaRows: rolledBackMeta,
      roots,
      deletedTurnIds: rollbackPlan.deletedTurnIds,
      refreshedTurns: [],
      preparedPricing,
      limit: 10,
    });
    expect(s3).toMatchObject({ totalTurns: 1, input: 100, cost: { amount: 0.01 } });
    expect(priceCalls).toBe(3);
  });
});
