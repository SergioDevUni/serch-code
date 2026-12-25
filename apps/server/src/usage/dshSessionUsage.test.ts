import { expect, it } from "@effect/vitest";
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
