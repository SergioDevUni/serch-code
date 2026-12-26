import * as NodeOS from "node:os";
import * as NodeUtil from "node:util";
import * as NodeZlib from "node:zlib";
import * as Config from "effect/Config";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import type { ProviderTurnId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import type { TurnTokenUsage } from "@t3tools/contracts/providerRuntime";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { SessionRequest } from "./sessionUsagePricing.ts";

const decompress = NodeUtil.promisify(NodeZlib.zstdDecompress);
const count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const Usage = Schema.Struct({
  inputTokens: count,
  outputTokens: count,
  totalTokens: Schema.optional(count),
  cacheReadTokens: Schema.optional(count),
  cacheWriteTokens: Schema.optional(count),
});
const readModel = Schema.decodeUnknownOption(
  Schema.Struct({
    data: Schema.Struct({ provider: Schema.String, model: Schema.String }),
  }),
);

export type DshCallsByTurn = ReadonlyMap<ProviderTurnId, readonly SessionRequest[]>;

const RecordHeader = Schema.Struct({
  type: Schema.String,
  time: count,
  data: Schema.Struct({ turn: count }),
});
const StreamEntry = Schema.Struct({
  type: Schema.String,
  time0: Schema.optional(count),
  time: Schema.optional(count),
  name: Schema.optional(Schema.String),
  dt: Schema.optional(Schema.Array(Schema.Number)),
  texts: Schema.optional(Schema.Array(Schema.String)),
  args: Schema.optional(Schema.Array(Schema.String)),
  chunk: Schema.optional(
    Schema.Struct({
      type: Schema.String,
      text: Schema.optional(Schema.String),
      argumentsDelta: Schema.optional(Schema.String),
      name: Schema.optional(Schema.String),
    }),
  ),
});
const Assistant = Schema.Struct({
  time: count,
  data: Schema.Struct({ usage: Usage, stream: Schema.optional(Schema.Array(StreamEntry)) }),
});

function firstTokenTime(stream: readonly (typeof StreamEntry.Type)[]) {
  for (const entry of stream) {
    const chunk = entry.chunk;
    if (entry.type === "chunk") {
      if ((chunk?.type === "text-delta" || chunk?.type === "reasoning-delta") && chunk.text)
        return entry.time;
      if (chunk?.type === "tool-call-delta" && (chunk.argumentsDelta || chunk.name !== undefined))
        return entry.time;
      continue;
    }
    if (entry.time0 === undefined) continue;
    const tool = entry.type === "tool-call-chunks";
    if (tool && entry.name !== undefined) return entry.time0;
    const fragments = tool ? entry.args : entry.texts;
    const index = fragments?.findIndex((value) => value.length > 0) ?? -1;
    if (index === 0) return entry.time0;
    if (index > 0 && entry.dt && entry.dt.length >= index)
      return entry.time0 + entry.dt.slice(0, index).reduce((sum, n) => sum + n, 0);
  }
  return undefined;
}

const readHeader = Schema.decodeUnknownOption(RecordHeader);
const readAssistant = Schema.decodeUnknownOption(Assistant);
const readSession = Schema.decodeUnknownSync(
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("session"),
    version: Schema.Literal(4),
  }),
);

interface Sample {
  start: number;
  end?: number;
  input: number;
  output: number;
  cached: number | undefined;
  written: number | undefined;
  ms: number | undefined;
  calls: number;
  requests: SessionRequest[];
  invalid: boolean;
}

function addCall(sample: Sample, record: unknown, model: string | null) {
  const parsed = readAssistant(record);
  if (parsed._tag === "None") {
    sample.invalid = true;
    return;
  }
  // DSH reports disjoint buckets. T3 counts cache reads and writes inside input.
  // Count the committed message once, never its duplicate streaming usage chunk.
  const { usage, stream } = parsed.value.data;
  const input = usage.inputTokens + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0);
  if (usage.totalTokens !== undefined && usage.totalTokens !== input + usage.outputTokens) {
    sample.invalid = true;
    return;
  }
  sample.input += input;
  sample.output += usage.outputTokens;
  sample.calls++;
  const unknownReads = usage.cacheReadTokens === undefined && usage.totalTokens === undefined;
  const unknownWrites = usage.cacheWriteTokens === undefined && usage.totalTokens === undefined;
  if (model) {
    sample.requests.push({
      model,
      unknownReads,
      unknownWrites,
      speed: "standard",
      reportedCostUsd: null,
      totals: {
        uncachedInputTokens: usage.inputTokens,
        cachedInputTokens: usage.cacheReadTokens ?? 0,
        cacheCreationTokens: usage.cacheWriteTokens ?? 0,
        outputTokens: usage.outputTokens,
        reasoningTokens: 0,
      },
    });
  }
  if (unknownReads) sample.cached = undefined;
  else if (sample.cached !== undefined) sample.cached += usage.cacheReadTokens ?? 0;
  if (unknownWrites) sample.written = undefined;
  else if (sample.written !== undefined) sample.written += usage.cacheWriteTokens ?? 0;
  const first = firstTokenTime(stream ?? []);
  const finish = parsed.value.time;
  if (first === undefined || !Number.isSafeInteger(first) || finish <= first) sample.ms = undefined;
  else if (sample.ms !== undefined) sample.ms += finish - first;
}

export function parseDshUsage(content: string, id: string) {
  const turns = new Map<number, Sample>();
  // DSH writes request/context only when the active context changes, even across turns.
  let model: string | null = null;
  let offset = 0;
  while (offset < content.length) {
    const end = content.indexOf("\n", offset);
    if (end === -1) break; // A writer may still be appending the last record.
    if (end - offset > 8 * 1024 * 1024) throw new Error("Oversized DSH record");
    const line = content.slice(offset, end);
    const first = offset === 0;
    offset = end + 1;
    if (
      !first &&
      !/request\/context|model\/selection|assistant\/message|turn\/start|turn\/end/.test(line)
    )
      continue;
    const row: unknown = JSON.parse(line);
    if (first) {
      if (readSession(row).id !== id) throw new Error("DSH session mismatch");
      continue;
    }
    if (
      typeof row === "object" &&
      row !== null &&
      "type" in row &&
      (row.type === "request/context" || row.type === "model/selection")
    ) {
      // A selection invalidates the previous request, but isn't proof of execution.
      model = null;
      if (row.type === "request/context") {
        const context = readModel(row);
        if (context._tag === "Some") {
          const provider = context.value.data.provider.trim();
          const modelId = context.value.data.model.trim();
          // Bare rate keys may come from a reseller. Keep the catalog provider explicit.
          const vendor = provider === "deepseek-official" ? "deepseek" : provider;
          if (vendor && modelId) model = `${vendor}/${modelId}`;
        }
      }
      continue;
    }
    const header = readHeader(row);
    if (header._tag === "None") continue;
    const {
      type,
      time,
      data: { turn },
    } = header.value;
    const sample = turns.get(turn);
    if (type === "turn/start") {
      turns.set(turn, {
        start: time,
        input: 0,
        output: 0,
        cached: 0,
        written: 0,
        ms: 0,
        calls: 0,
        requests: [],
        invalid: sample !== undefined,
      });
    } else if (sample && sample.end === undefined) {
      if (type === "assistant/message") addCall(sample, row, model);
      if (type === "turn/end") sample.end = time;
    }
  }
  return turns;
}

class ArchiveError extends Schema.TaggedError<ArchiveError>()("DshArchiveError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

const readArchive = Effect.fn("usage.readDshArchive")(function* (root: string, id: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const base = yield* fs.realPath(root);
  const folders = yield* fs.readDirectoryEntries(base);
  if (folders.length > 4096) return yield* new ArchiveError({ message: "Too many DSH workspaces" });
  let found: string | undefined;
  for (const folder of folders) {
    if (folder.type !== "Directory") continue;
    for (const name of ["session.v4.jsonl.zstd", "session.v4.jsonl"]) {
      const file = path.join(base, folder.name, id, name);
      if (!(yield* fs.exists(file))) continue;
      if (found || (yield* fs.realPath(file)) !== file)
        return yield* new ArchiveError({ message: "Ambiguous DSH archive" });
      found = file;
    }
  }
  if (!found) return new Map<number, Sample>();
  const compressed = found.endsWith(".zstd");
  const handle = yield* fs.open(found);
  const stat = yield* handle.stat;
  if (stat.type !== "File" || stat.size > 16n * 1024n * 1024n)
    return yield* new ArchiveError({ message: "Invalid DSH archive" });
  const bytes = Buffer.alloc(Number(stat.size));
  let offset = 0;
  while (offset < bytes.length) {
    const read = yield* handle.read(bytes.subarray(offset));
    if (read === 0) return yield* new ArchiveError({ message: "Incomplete DSH archive" });
    offset += read;
  }
  return yield* Effect.tryPromise({
    try: async () => {
      const decoded = compressed
        ? await decompress(bytes, { maxOutputLength: 64 * 1024 * 1024 })
        : bytes;
      return parseDshUsage(decoded.toString("utf8"), id);
    },
    catch: (cause) => new ArchiveError({ message: "Malformed DSH archive", cause }),
  });
}, Effect.scoped);

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const resolveDshSessionUsage = Effect.fn("usage.resolveDshSessionUsage")(function* (
  projection: OrchestrationV2ThreadProjection,
  root?: string,
) {
  const path = yield* Path.Path;
  const home = yield* Config.String("DSH_HOME").pipe(Effect.orElseSucceed(() => ""));
  const directory =
    root ?? path.join(home.trim() || path.join(NodeOS.homedir(), ".dsh"), "sessions");
  const threads = new Map(
    projection.providerThreads
      .filter(
        (t) =>
          t.driver === "acpRegistry" &&
          t.providerInstanceId === "dsh" &&
          t.appThreadId === projection.thread.id &&
          t.ownerNodeId === null,
      )
      .map((t) => [t.id, t]),
  );
  const archives = new Map<string, Map<number, Sample>>();
  const providerTurns = [];
  const callsByTurn = new Map<ProviderTurnId, readonly SessionRequest[]>();
  for (const turn of projection.providerTurns) {
    const thread = threads.get(turn.providerThreadId);
    const id = turn.nativeThreadRef?.nativeId ?? thread?.nativeThreadRef?.nativeId;
    const native = turn.nativeTurnRef?.nativeId;
    if (
      !thread ||
      !id ||
      !uuid.test(id) ||
      native !== `${id}:turn:${turn.ordinal}` ||
      turn.status !== "completed" ||
      turn.promptDropped ||
      !turn.startedAt ||
      !turn.completedAt ||
      (turn.turnTokenUsage && turn.turnTokenUsage.usageStatus !== "unavailable")
    ) {
      providerTurns.push(turn);
      continue;
    }
    let archive = archives.get(id);
    if (!archive && archives.size < 8) {
      archive = yield* readArchive(directory, id).pipe(
        Effect.catch(() =>
          Effect.logDebug("Could not read optional DSH usage history").pipe(
            Effect.as(new Map<number, Sample>()),
          ),
        ),
      );
      archives.set(id, archive);
    }
    const sample = archive?.get(turn.ordinal);
    // ACP synthesizes weak turn IDs. Confirm both boundaries before assigning any usage.
    if (
      !sample?.end ||
      !sample.calls ||
      sample.invalid ||
      Math.abs(sample.start - DateTime.toEpochMillis(turn.startedAt)) > 2000 ||
      Math.abs(sample.end - DateTime.toEpochMillis(turn.completedAt)) > 2000
    ) {
      providerTurns.push(turn);
      continue;
    }
    const identified = sample.requests.length === sample.calls;
    // An incomplete request history must never fall back to the last selected model.
    callsByTurn.set(turn.id, identified ? sample.requests : []);
    const usage: TurnTokenUsage = {
      ...(identified
        ? { models: [...new Set(sample.requests.map((request) => request.model))] }
        : {}),
      usageScope: "main_agent",
      usageStatus: "complete",
      hasSubagents: turn.turnTokenUsage?.hasSubagents ?? false,
      inputTokens: sample.input,
      outputTokens: sample.output,
      ...(sample.cached !== undefined ? { cachedInputTokens: sample.cached } : {}),
      ...(sample.written !== undefined ? { cacheCreationTokens: sample.written } : {}),
      ...(sample.ms ? { generationMs: sample.ms } : {}),
    };
    providerTurns.push({ ...turn, turnTokenUsage: usage });
  }
  return { projection: { ...projection, providerTurns }, callsByTurn };
});
