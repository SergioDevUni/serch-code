import { expect, it } from "@effect/vitest";
import { ProviderTurnId } from "@t3tools/contracts/baseSchemas";
import { priceSessionTurn } from "./sessionUsagePricing.ts";
import { createOverrideRateTable, parseRateTable } from "./usagePricing.ts";
import { parseDshUsage } from "./dshSessionUsage.ts";

function archive(calls: readonly unknown[]) {
  const data = { turn: 1 };
  return [
    { type: "session", id: "a", version: 4 },
    { type: "turn/start", time: 1000, data },
    ...calls.map((usage, i) => ({
      type: "assistant/message",
      time: 2000 + i * 1000,
      data: {
        ...data,
        usage,
        stream: [
          i === 0
            ? { type: "reasoning-chunks", time0: 1490, texts: ["", "first"], dt: [10] }
            : { type: "chunk", time: 2500, chunk: { type: "text-delta", text: "second" } },
          { type: "chunk", time: 1900 + i * 1000, chunk: { type: "usage", usage } },
          { type: "chunk", time: 1950 + i * 1000, chunk: { type: "finish" } },
        ],
      },
    })),
    { type: "turn/end", time: 4000, data },
  ]
    .map((row) => JSON.stringify(row) + "\n")
    .join("");
}

it("folds disjoint DSH counters once per committed step and excludes tool time", () => {
  const data = archive([
    { inputTokens: 32, outputTokens: 2, totalTokens: 34 },
    { inputTokens: 8, cacheReadTokens: 32, cacheWriteTokens: 2, outputTokens: 3, totalTokens: 45 },
  ]);
  expect(parseDshUsage(data, "a").get(1)).toMatchObject({
    input: 74,
    cached: 32,
    written: 2,
    output: 5,
    calls: 2,
    ms: 1000,
    invalid: false,
    end: 4000,
  });
  expect(() => parseDshUsage(data, "b")).toThrow("mismatch");
  expect(parseDshUsage(data.trimEnd(), "a").get(1)?.end).toBeUndefined();
});

it("distinguishes missing cache counters from a measured zero and rejects inconsistent totals", () => {
  const usage = { inputTokens: 10, outputTokens: 1 };
  expect(parseDshUsage(archive([usage]), "a").get(1)?.cached).toBeUndefined();
  expect(parseDshUsage(archive([{ ...usage, totalTokens: 11 }]), "a").get(1)?.cached).toBe(0);
  expect(parseDshUsage(archive([{ ...usage, totalTokens: 12 }]), "a").get(1)?.invalid).toBe(true);
});

it("carries DSH context across turns and bills each provider-qualified request separately", () => {
  const first = "deepseek-v4.1-flash-1214";
  const second = first + "-uncensored";
  const context = (model: string) => ({
    type: "request/context",
    data: { provider: "marin", model },
  });
  const event = (turn: number, type: string) => ({ type, time: 10, data: { turn } });
  const call = (turn: number) => ({
    type: "assistant/message",
    time: 10,
    data: {
      turn,
      usage: {
        inputTokens: 7,
        cacheReadTokens: 11,
        cacheWriteTokens: 2,
        outputTokens: 3,
        totalTokens: 23,
      },
    },
  });
  const content = [
    { type: "session", id: "a", version: 4 },
    event(1, "turn/start"),
    context(first),
    call(1),
    event(1, "turn/end"),
    event(2, "turn/start"),
    call(2),
    context(second),
    call(2),
    event(2, "turn/end"),
    event(3, "turn/start"),
    { type: "model/selection", data: { provider: "marin", model: first } },
    call(3),
    event(3, "turn/end"),
    event(4, "turn/start"),
    { type: "request/context", data: { provider: "deepseek-official", model: first } },
    call(4),
    event(4, "turn/end"),
  ]
    .map((row) => JSON.stringify(row) + "\n")
    .join("");
  const samples = parseDshUsage(content, "a");
  expect(samples.get(3)?.requests).toEqual([]);
  expect(samples.get(4)?.requests[0]?.model).toBe(`deepseek/${first}`);
  const requests = samples.get(2)!.requests;
  const models = [`marin/${first}`, `marin/${second}`];
  expect(requests.map((r) => r.model)).toEqual(models);
  const input = {
    turnId: ProviderTurnId.make("second"),
    model: null,
    models,
    requests,
    start: 0,
    end: 10,
    unknownReads: false,
    unknownWrites: false,
    totals: {
      uncachedInputTokens: 14,
      cachedInputTokens: 22,
      cacheCreationTokens: 4,
      outputTokens: 6,
      reasoningTokens: 0,
    },
  };
  const rates = parseRateTable({ [first]: { input_cost_per_token: 1, output_cost_per_token: 2 } });
  expect(priceSessionTurn(rates, undefined, new Map(), input)).toMatchObject({
    cost: null,
    pricingIssue: { kind: "missingRate", model: models[0] },
  });
  const common = {
    inputCostPerMillionTokens: 2,
    cacheReadCostPerMillionTokens: 0.5,
    cacheWriteCostPerMillionTokens: 3,
  };
  const overrides = createOverrideRateTable({
    [models[0]!]: { ...common, outputCostPerMillionTokens: 4 },
    [models[1]!]: { ...common, outputCostPerMillionTokens: 8 },
  });
  expect(priceSessionTurn(rates, overrides, new Map(), input).cost?.amount).toBeCloseTo(
    (14 * 2 + 22 * 0.5 + 4 * 3 + 3 * 4 + 3 * 8) / 1e6,
    12,
  );
});
