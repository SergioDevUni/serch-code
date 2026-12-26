import type {
  OrchestrationV2ThreadProjection,
  SessionUsageSummary,
} from "@t3tools/contracts/orchestrationV2";
import {
  DEFAULT_SESSION_USAGE_LIMIT,
  buildSessionUsageSummary,
  clampSessionUsageLimit,
  compareSessionTurns,
  isDshMissingSessionTurn,
  isEligibleSessionTurn,
  resolveSessionThreadCost,
  summarizeSession,
  summarizeSessionCost,
  type SessionCost,
  type SessionUsageRow,
} from "@t3tools/shared/sessionUsage";
import { inputCacheHitRate } from "@t3tools/shared/usageMerge";
import { keptProviderTurns } from "./contextWindow.ts";
import type { ThreadStructure } from "./shell.ts";

export {
  DEFAULT_SESSION_USAGE_LIMIT,
  inputCacheHitRate,
  summarizeSession,
  summarizeSessionCost,
  type SessionCost,
  type SessionUsageRow,
  type SessionUsageSummary,
};

export interface SessionUsageRevision {
  readonly lastTurnId: string | null;
  readonly retryMissing: boolean;
}

export function sessionTurns(projection: ThreadStructure) {
  const roots = new Map(
    projection.providerThreads
      .filter((t) => t.appThreadId === projection.thread.id && t.ownerNodeId === null)
      .map((t) => [t.id, t]),
  );
  const turns = keptProviderTurns(projection)
    .filter((turn) => roots.has(turn.providerThreadId) && isEligibleSessionTurn(turn))
    .sort(compareSessionTurns);
  const lastMissing = turns.findLast((turn) =>
    isDshMissingSessionTurn(turn, roots.get(turn.providerThreadId)),
  );
  return {
    turns,
    lastMissing: lastMissing?.id ?? null,
    pricing: projection.sessionUsagePricing ?? null,
    cost: resolveSessionThreadCost(turns, projection.thread.activeProviderThreadId, roots),
  };
}

export function sessionRevision(projection: ThreadStructure | null): SessionUsageRevision | null {
  if (!projection) return null;
  const { turns, lastMissing } = sessionTurns(projection);
  const lastTurnId = turns.at(-1)?.id ?? null;
  return { lastTurnId, retryMissing: lastMissing !== null && lastMissing === lastTurnId };
}

/**
 * Uses the server's incrementally cached summary when available, and falls back to deriving it
 * from full provider records on older servers that only advertise `sessionUsage`.
 */
export function resolveSessionUsageSummary(
  projection: OrchestrationV2ThreadProjection,
  limit: number = DEFAULT_SESSION_USAGE_LIMIT,
): SessionUsageSummary {
  if (projection.sessionUsageSummary !== undefined) {
    return projection.sessionUsageSummary;
  }
  const { turns, cost, lastMissing, pricing } = sessionTurns(projection);
  return buildSessionUsageSummary({
    turns,
    threadCost: cost,
    pricing,
    lastMissing,
    limit: clampSessionUsageLimit(limit),
  });
}

export function hasVisibleSessionUsage(summary: SessionUsageSummary): boolean {
  return (
    summary.totalTurns > 0 &&
    (summary.measured > 0 || summary.lastMissing !== null || summary.cost !== null)
  );
}
