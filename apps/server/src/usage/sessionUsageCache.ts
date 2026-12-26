import type { ProviderThreadId, ProviderTurnId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ProviderThread,
  OrchestrationV2ProviderTurn,
  OrchestrationV2ThreadProjection,
  SessionUsagePricing,
  SessionUsageSummary,
  SessionUsageTurnCost,
} from "@t3tools/contracts/orchestrationV2";
import {
  buildSessionUsageSummary,
  compareSessionTurns,
  isDshMissingSessionTurn,
  isEligibleSessionTurn,
  resolveSessionThreadCost,
} from "@t3tools/shared/sessionUsage";
import type * as SqlClient from "effect/sql/SqlClient";
import type { DshCallsByTurn } from "./dshSessionUsage.ts";
import type { PreparedSessionUsagePricing } from "./UsageService.ts";
import { sessionTurnPricingInput, type SessionTurnPricingInput } from "./sessionUsagePricing.ts";

const MAX_CACHED_THREADS = 64;

export interface SessionUsageTurnMetaRow {
  readonly provider_turn_id: string;
  readonly provider_thread_id: string;
  readonly ordinal: number;
  readonly status: string;
  readonly started_at: string | null;
  readonly completed_at: string | null;
  readonly usage_key: string;
  readonly native_session: string | null;
  readonly selection: string | null;
}

interface CachedTurnEntry {
  readonly metaKey: string;
  readonly turn: OrchestrationV2ProviderTurn;
  readonly pricingInput: SessionTurnPricingInput | null;
  pricedRevision: string | null;
  cost: SessionUsageTurnCost | null;
}

interface CachedThreadEntry {
  readonly turns: Map<ProviderTurnId, CachedTurnEntry>;
}

function turnMetaKey(row: SessionUsageTurnMetaRow): string {
  return `${row.provider_thread_id}\0${row.ordinal}\0${row.status}\0${row.started_at ?? ""}\0${row.completed_at ?? ""}\0${row.usage_key}\0${row.native_session ?? ""}\0${row.selection ?? ""}`;
}

export function planSessionUsageRefresh(
  cache: Map<ProviderTurnId, CachedTurnEntry> | undefined,
  metaRows: readonly SessionUsageTurnMetaRow[],
  roots: ReadonlyMap<ProviderThreadId, OrchestrationV2ProviderThread>,
): {
  readonly deletedTurnIds: ProviderTurnId[];
  readonly dirtyTurnIds: ProviderTurnId[];
} {
  const present = new Set<ProviderTurnId>();
  const dirtyTurnIds: ProviderTurnId[] = [];
  for (const row of metaRows) {
    const id = row.provider_turn_id as ProviderTurnId;
    present.add(id);
    const cached = cache?.get(id);
    if (!cached || cached.metaKey !== turnMetaKey(row)) {
      dirtyTurnIds.push(id);
    }
  }
  const deletedTurnIds: ProviderTurnId[] = [];
  if (cache) {
    for (const id of cache.keys()) {
      if (!present.has(id)) deletedTurnIds.push(id);
    }
  }
  // Re-check the latest completed DSH turn if its usage is still missing so late flushes resolve.
  const lastRow = metaRows.findLast((row) => row.status === "completed");
  if (lastRow) {
    const lastId = lastRow.provider_turn_id as ProviderTurnId;
    const cachedLast = cache?.get(lastId);
    if (
      cachedLast &&
      !dirtyTurnIds.includes(lastId) &&
      cachedLast.turn.status === "completed" &&
      isDshMissingSessionTurn(cachedLast.turn, roots.get(cachedLast.turn.providerThreadId))
    ) {
      dirtyTurnIds.push(lastId);
    }
  }
  return { deletedTurnIds, dirtyTurnIds };
}

export class SessionUsageCache {
  readonly #threads = new Map<ThreadId, CachedThreadEntry>();

  evict(threadId: ThreadId): void {
    this.#threads.delete(threadId);
  }

  #touch(threadId: ThreadId): CachedThreadEntry {
    const existing = this.#threads.get(threadId);
    if (existing) {
      this.#threads.delete(threadId);
      this.#threads.set(threadId, existing);
      return existing;
    }
    if (this.#threads.size >= MAX_CACHED_THREADS) {
      const oldest = this.#threads.keys().next().value;
      if (oldest !== undefined) this.#threads.delete(oldest);
    }
    const created: CachedThreadEntry = { turns: new Map() };
    this.#threads.set(threadId, created);
    return created;
  }

  readMeta(sql: SqlClient.SqlClient, threadId: ThreadId) {
    return sql<SessionUsageTurnMetaRow>`
      SELECT turn.provider_turn_id, turn.provider_thread_id, turn.ordinal, turn.status,
             turn.started_at, turn.completed_at,
             json_extract(turn.payload_json, '$.model', '$.turnTokenUsage', '$.promptDropped', '$.nativeTurnRef') AS usage_key,
             coalesce(json_extract(turn.payload_json, '$.nativeThreadRef.nativeId'),
                      json_extract(attempt.payload_json, '$.nativeThreadId')) AS native_session,
             json_extract(run.payload_json, '$.modelSelection') AS selection
      FROM orchestration_v2_projection_provider_turns AS turn
      LEFT JOIN orchestration_v2_projection_run_attempts AS attempt
        ON attempt.attempt_id = turn.run_attempt_id AND attempt.thread_id = turn.thread_id
      LEFT JOIN orchestration_v2_projection_runs AS run
        ON run.run_id = attempt.run_id AND run.thread_id = turn.thread_id
      WHERE turn.thread_id = ${threadId} AND run.status IS NOT 'rolled_back'
        AND turn.provider_thread_id IN (
          SELECT provider_thread_id FROM orchestration_v2_projection_provider_threads
          WHERE thread_id = ${threadId} AND owner_node_id IS NULL
        )
      ORDER BY turn.started_at ASC, turn.ordinal ASC
    `;
  }

  applyRefresh(input: {
    readonly threadId: ThreadId;
    readonly thread: OrchestrationV2ThreadProjection["thread"];
    readonly metaRows: readonly SessionUsageTurnMetaRow[];
    readonly roots: ReadonlyMap<ProviderThreadId, OrchestrationV2ProviderThread>;
    readonly deletedTurnIds: readonly ProviderTurnId[];
    readonly callsByTurn?: DshCallsByTurn | undefined;
    readonly refreshedTurns: readonly OrchestrationV2ProviderTurn[];
    readonly preparedPricing: PreparedSessionUsagePricing | null;
    readonly limit: number;
  }): SessionUsageSummary {
    const entry = this.#touch(input.threadId);
    for (const deletedId of input.deletedTurnIds) {
      entry.turns.delete(deletedId);
    }
    const metaById = new Map(
      input.metaRows.map((row) => [row.provider_turn_id as ProviderTurnId, row]),
    );
    for (const turn of input.refreshedTurns) {
      const meta = metaById.get(turn.id);
      if (!meta) continue;
      entry.turns.set(turn.id, {
        metaKey: turnMetaKey(meta),
        turn,
        pricingInput: sessionTurnPricingInput(turn, input.callsByTurn?.get(turn.id)),
        pricedRevision: null,
        cost: null,
      });
    }

    const eligibleEntries: CachedTurnEntry[] = [];
    for (const cached of entry.turns.values()) {
      if (!input.roots.has(cached.turn.providerThreadId)) continue;
      if (!isEligibleSessionTurn(cached.turn)) continue;
      eligibleEntries.push(cached);
    }
    eligibleEntries.sort((a, b) => compareSessionTurns(a.turn, b.turn));

    let pricing: SessionUsagePricing | null = null;
    if (input.preparedPricing !== null) {
      const pricedTurns: SessionUsageTurnCost[] = [];
      for (const cached of eligibleEntries) {
        if (cached.pricingInput === null) continue;
        const revision = input.preparedPricing.revision(cached.pricingInput);
        if (cached.pricedRevision !== revision || cached.cost === null) {
          cached.cost = input.preparedPricing.priceTurn(cached.pricingInput);
          cached.pricedRevision = revision;
        }
        pricedTurns.push(cached.cost);
      }
      pricing = { turns: pricedTurns, pricing: input.preparedPricing.pricing };
    }

    const turns = eligibleEntries.map((cached) => cached.turn);
    const lastMissing = turns.findLast((turn) =>
      isDshMissingSessionTurn(turn, input.roots.get(turn.providerThreadId)),
    );
    const threadCost = resolveSessionThreadCost(
      turns,
      input.thread.activeProviderThreadId,
      input.roots,
    );
    return buildSessionUsageSummary({
      turns,
      threadCost,
      pricing,
      lastMissing: lastMissing?.id ?? null,
      limit: input.limit,
    });
  }

  getCached(threadId: ThreadId): Map<ProviderTurnId, CachedTurnEntry> | undefined {
    return this.#threads.get(threadId)?.turns;
  }
}
