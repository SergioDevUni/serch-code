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

export function prepareModelHandoff<
  Parts extends { prompt: EffectAcpSchema.ContentBlock[]; isNativeSlashCommand: boolean },
>(parts: Parts | null, configured: AcpModelHandoff | undefined, planMode: boolean) {
  if (!parts || !configured || planMode || parts.isNativeSlashCommand) {
    return { promptParts: parts, handoff: undefined };
  }
  const prompt: EffectAcpSchema.ContentBlock[] = [
    ...parts.prompt,
    { type: "text", text: configured.planningInstruction },
  ];
  return { promptParts: { ...parts, prompt }, handoff: configured };
}
