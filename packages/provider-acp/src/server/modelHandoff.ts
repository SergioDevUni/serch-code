import type * as Effect from "effect/Effect";
import type * as EffectAcpErrors from "effect-acp/errors";
import type * as EffectAcpSchema from "effect-acp/compat";

/** A second foreground prompt in the same session, only after a successful first reply. */
export interface AcpModelHandoff {
  readonly model: string;
  readonly planningInstruction: string;
  readonly selectExecutor: Effect.Effect<void, EffectAcpErrors.AcpError>;
  readonly executionInstruction: string;
}

export function prepareModelHandoff(
  parts: { prompt: EffectAcpSchema.ContentBlock[]; isNativeSlashCommand: boolean } | null,
  configured: AcpModelHandoff | undefined,
  planMode: boolean,
) {
  if (!parts || !configured || planMode || parts.isNativeSlashCommand) {
    return undefined;
  }
  // Keep the original array intact for matching the user's echoed prompt.
  parts.prompt = [...parts.prompt, { type: "text", text: configured.planningInstruction }];
  return configured;
}
