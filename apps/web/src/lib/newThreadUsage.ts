import { countThreadStart, type NewThreadUsage } from "@t3tools/client-runtime/state/thread-groups";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Schema from "effect/Schema";
import { readLocalStorageValue, writeLocalStorageValue } from "../hooks/useLocalStorage";
import { readThreadShells } from "../state/entities";

const key = "serch-code:new-thread-usage:v1";
const Usage = Schema.Record(
  Schema.String,
  Schema.Struct({ count: Schema.Number, last: Schema.String }),
);

// Older shells have no creation destination history. Use their current membership only for the initial estimate.
function initialUsage(exclude?: { environmentId: string; threadId: ThreadId }) {
  const usage: Record<string, NewThreadUsage[string]> = {};
  for (const thread of readThreadShells()) {
    if (thread.lineage.sideChat || thread.lineage.relationshipToParent === "subagent") continue;
    if (thread.id === exclude?.threadId && thread.environmentId === exclude.environmentId) continue;
    countThreadStart(usage, thread);
  }
  return usage;
}

const StoredUsage = Schema.NullOr(Usage);
export function readNewThreadUsage(exclude?: {
  environmentId: string;
  threadId: ThreadId;
}): NewThreadUsage {
  return readLocalStorageValue(key, null, StoredUsage) ?? initialUsage(exclude);
}

export function recordThreadStart(
  thread: Parameters<typeof countThreadStart>[1] & { threadId: ThreadId },
) {
  const usage = { ...readNewThreadUsage(thread) };
  countThreadStart(usage, thread);
  writeLocalStorageValue(key, usage, {}, Usage, { keepRejected: true });
}
