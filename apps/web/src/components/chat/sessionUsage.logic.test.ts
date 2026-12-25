import { NodeId, ProviderThreadId, ProviderTurnId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ProviderTurn } from "@t3tools/contracts/orchestrationV2";
import type { TurnTokenUsage } from "@t3tools/contracts/providerRuntime";
import { expect, it } from "vite-plus/test";
import { summarizeSession } from "./sessionUsage.logic";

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
