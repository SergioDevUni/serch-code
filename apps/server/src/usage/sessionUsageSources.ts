import { ANTIGRAVITY_ORCHESTRATOR } from "@t3tools/contracts/model";
import { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { OrchestrationV2ProviderThread } from "@t3tools/contracts/orchestrationV2";
import type { UsageProviderKind } from "@t3tools/contracts/usage";
import type { UsageRecord } from "@t3tools/provider-core/server/usage";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { getModelSelectionBooleanOptionValue } from "@t3tools/shared/model";
import type { SessionUsageTurnMetaRow } from "./sessionUsageCache.ts";
import type { SessionPriceSource } from "./sessionUsagePricing.ts";

export interface SessionPricingScope {
  readonly threads: readonly OrchestrationV2ProviderThread[];
  readonly rows: readonly SessionUsageTurnMetaRow[];
}

export interface SessionRecords {
  readonly fingerprint: string;
  readonly records: readonly UsageRecord[];
}

const sortedRecords = new WeakMap<
  SessionRecords,
  { sessionId: string; provider: UsageProviderKind; records: readonly UsageRecord[] }
>();

function scopedRecords(result: SessionRecords, sessionId: string, provider: UsageProviderKind) {
  const saved = sortedRecords.get(result);
  if (saved?.sessionId === sessionId && saved.provider === provider) return saved.records;
  const records = result.records
    .filter((r) => r.sessionId === sessionId && r.provider === provider)
    .sort((a, b) => a.timestampMs - b.timestampMs);
  sortedRecords.set(result, { sessionId, provider, records });
  return records;
}

const decodeSelection = Schema.decodeUnknownOption(Schema.fromJsonString(ModelSelection));

export const sessionUsageSources = Effect.fn("UsageService.sessionUsageSources")(function* (
  scope: SessionPricingScope,
  providers: ReadonlyMap<string, UsageProviderKind>,
  read: (
    thread: OrchestrationV2ProviderThread,
    sessionId: string,
  ) => Effect.Effect<SessionRecords | undefined>,
) {
  const roots = new Map<string, OrchestrationV2ProviderThread>(
    scope.threads.filter((t) => t.ownerNodeId === null).map((t) => [t.id, t]),
  );
  const sessions = new Map<string, readonly UsageRecord[] | undefined>();
  const sources = new Map<string, SessionPriceSource>();
  for (const row of scope.rows) {
    const thread = roots.get(row.provider_thread_id);
    if (!thread || row.status !== "completed") continue;
    const provider = providers.get(thread.driver);
    if (!provider) continue;
    const native = row.native_session ?? thread.nativeThreadRef?.nativeId;
    const key = thread.id + "\0" + native;
    if (native && !sessions.has(key)) {
      const result = yield* read(thread, native);
      sessions.set(key, result && scopedRecords(result, native, provider));
    }
    const records = sessions.get(key);
    const selection = row.selection
      ? Option.getOrUndefined(decodeSelection(row.selection))
      : undefined;
    sources.set(row.provider_turn_id, {
      provider,
      ...(records && { records }),
      // Older turns carry only the final executor ID, even when both roles ran.
      requireRecords:
        provider === "antigravity" &&
        (!selection ||
          selection.model === ANTIGRAVITY_ORCHESTRATOR ||
          selection.model.includes("orchestrator")),
      unknownSpeed:
        provider === "codex" ||
        (provider === "claude" &&
          (!selection || getModelSelectionBooleanOptionValue(selection, "fastMode") === true)),
    });
  }
  return { sources };
});
