import { NodeId, ProviderThreadId, ProviderTurnId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ProviderTurn } from "@t3tools/contracts/orchestrationV2";
import type { TurnTokenUsage } from "@t3tools/contracts/providerRuntime";
import * as DateTime from "effect/DateTime";
import { expect, it } from "vite-plus/test";
import {
  hasVisibleSessionUsage,
  summarizeSession,
  summarizeSessionCost,
  type SessionUsageSummary,
} from "./sessionUsage.ts";

function turn(ordinal: number, usage: TurnTokenUsage): OrchestrationV2ProviderTurn {
  return {
    id: ProviderTurnId.make("turn-" + ordinal),
    providerThreadId: ProviderThreadId.make("root"),
    nodeId: NodeId.make("node"),
    ordinal,
    turnTokenUsage: usage,
    status: "completed",
    startedAt: null,
    completedAt: null,
    nativeTurnRef: null,
    runAttemptId: null,
  };
}
const common = { usageScope: "main_agent", hasSubagents: false } as const;
const complete = { ...common, usageStatus: "complete", inputTokens: 90, outputTokens: 12 } as const;

it("weights cache reads by input across native and recovered usage", () => {
  const native = turn(1, { ...complete, cachedInputTokens: 0 });
  const recovered = { ...complete, inputTokens: 10, cachedInputTokens: 10, generationMs: 500 };
  const summary = summarizeSession([native, turn(2, recovered)]);
  expect(summary).toMatchObject({
    input: 100,
    output: 24,
    cached: 10,
    rate: 0.1,
    speed: null,
    measured: 2,
  });
  expect(summary.rows.map((row) => row.rate)).toEqual([1, 0]);
});

it("keeps unknown provider cache counts and incomplete turns out of reported rates", () => {
  const summary = summarizeSession([
    turn(1, complete),
    turn(2, { ...common, usageStatus: "partial", inputTokens: 9 }),
  ]);
  expect(summary).toMatchObject({ measured: 1, cached: null, rate: null, input: 90, output: 12 });
  expect(summary.rows[0]?.input).toBeNull();
});

it("falls back to wall-clock timing when a provider does not report generation time", () => {
  const timed: OrchestrationV2ProviderTurn = {
    ...turn(1, complete),
    startedAt: DateTime.makeUnsafe(1_000),
    completedAt: DateTime.makeUnsafe(3_000),
  };
  expect(summarizeSession([timed]).speed).toBe(6);
});

it("sums per-turn priced costs and falls back to provider-reported thread cost", () => {
  const turns = [turn(1, complete), turn(2, complete)];
  const pricing = {
    turns: [
      {
        turnId: turns[0]!.id,
        cost: { amount: 0.01, currency: "USD", source: "modelPriced" as const, models: ["a"] },
      },
      {
        turnId: turns[1]!.id,
        cost: { amount: 0.02, currency: "USD", source: "providerReported" as const, models: [] },
      },
    ],
    pricing: { fetchedAt: null, status: "cached" as const },
  };
  expect(summarizeSessionCost(turns, null, pricing)).toEqual({
    amount: expect.closeTo(0.03),
    currency: "USD",
    estimated: true,
    pricedTurns: 2,
    totalTurns: 2,
  });
  const partial = summarizeSessionCost(turns, null, { ...pricing, turns: [pricing.turns[0]!] });
  expect(partial).toMatchObject({ estimated: true, pricedTurns: 1, totalTurns: 2 });
  expect(summarizeSessionCost(turns, { amount: 1.5, currency: "USD" }, null)).toMatchObject({
    amount: 1.5,
    pricedTurns: 1,
    totalTurns: 1,
  });
});

it("checks visibility from summary counts", () => {
  const empty: SessionUsageSummary = {
    rows: [],
    hasMore: false,
    totalTurns: 0,
    measured: 0,
    input: 0,
    output: 0,
    cached: 0,
    rate: null,
    speed: null,
    cost: null,
    lastTurnId: null,
    lastMissing: null,
    pricing: null,
  };
  expect(hasVisibleSessionUsage(empty)).toBe(false);
  expect(hasVisibleSessionUsage({ ...empty, totalTurns: 1, measured: 1 })).toBe(true);
});
