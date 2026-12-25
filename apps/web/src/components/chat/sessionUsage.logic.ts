import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import { keptProviderTurns } from "@t3tools/client-runtime/state/context-window";
import type { OrchestrationV2ProviderTurn as Turn } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { inputCacheHitRate } from "../usage/usageBreakdown";

export function sessionRevision(projection: ThreadStructure | null) {
  if (!projection) return null;
  const { turns, lastMissing } = sessionTurns(projection);
  const lastTurnId = turns.at(-1)?.id ?? null;
  return { lastTurnId, retryMissing: lastMissing !== null && lastMissing === lastTurnId };
}

export function sessionTurns(projection: ThreadStructure) {
  const roots = new Map(
    projection.providerThreads
      .filter((t) => t.appThreadId === projection.thread.id && t.ownerNodeId === null)
      .map((t) => [t.id, t]),
  );
  const turns = keptProviderTurns(projection)
    .filter(
      (turn) =>
        roots.has(turn.providerThreadId) &&
        !turn.promptDropped &&
        !turn.turnTokenUsage?.localCommand &&
        turn.status !== "running" &&
        turn.status !== "pending" &&
        (turn.status === "completed" || turn.turnTokenUsage?.usageStatus === "complete"),
    )
    .toSorted(
      (a, b) =>
        (a.startedAt ? DateTime.toEpochMillis(a.startedAt) : 0) -
          (b.startedAt ? DateTime.toEpochMillis(b.startedAt) : 0) || a.ordinal - b.ordinal,
    );
  const lastMissing = turns.findLast((turn) => {
    const thread = roots.get(turn.providerThreadId);
    return (
      thread?.driver === "acpRegistry" &&
      thread.providerInstanceId === "dsh" &&
      (!turn.turnTokenUsage || turn.turnTokenUsage.usageStatus === "unavailable")
    );
  });
  return {
    turns,
    lastMissing: lastMissing?.id ?? null,
    cost:
      turns[0] &&
      turns.every((turn) => turn.providerThreadId === projection.thread.activeProviderThreadId)
        ? (roots.get(turns[0].providerThreadId)?.contextUsage?.cost ?? null)
        : null,
  };
}

export function summarizeSession(turns: readonly Turn[]) {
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
    if (!usage.generationMs && usage.outputTokens > 0) duration = null;
    else if (duration !== null) duration += usage.generationMs ?? 0;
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
