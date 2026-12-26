import { ANTIGRAVITY_ROLES } from "@t3tools/contracts/model";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { AcpSessionRuntime } from "@t3tools/provider-acp/server/AcpSessionRuntime";
import * as Effect from "effect/Effect";
import type { SessionModelState } from "effect-acp/compat";
import { AcpRequestError } from "effect-acp/errors";
import {
  availableRoles,
  defaultRole,
  type AntigravityRoleChoice,
} from "../antigravityOrchestratorModels.ts";
import { antigravityThinkingConfig } from "./AntigravityConfig.ts";

type Role = (typeof ANTIGRAVITY_ROLES)[number];

const rejected = (errorMessage: string) =>
  new AcpRequestError({ code: -32602, method: "session/set_config_option", errorMessage });

export const configureAntigravityRoles = Effect.fn("Antigravity.configureRoles")(function* (
  runtime: Pick<AcpSessionRuntime["Service"], "setConfigOption">,
  selection: ModelSelection,
  catalog: SessionModelState["availableModels"] | undefined,
) {
  const roles = availableRoles(catalog);
  if (!roles)
    return yield* rejected(
      "Antigravity did not advertise configurable Orchestrator roles. Refresh models and try again.",
    );
  if (selection.options?.some((option) => !ANTIGRAVITY_ROLES.some((role) => role === option.id))) {
    return yield* rejected("Orchestrator accepts only planner and executor model selections.");
  }
  const pick = (role: Role) => {
    const value = selection.options?.find((option) => option.id === role)?.value;
    return value === undefined
      ? defaultRole(roles[role])
      : roles[role].find((choice) => choice.id === value);
  };
  const planner = pick("planner"),
    executor = pick("executor");
  if (!planner || !executor)
    return yield* rejected(
      "The selected Orchestrator model or effort is unavailable. Choose a new planner and executor.",
    );
  const activate = Effect.fn("Antigravity.activateRole")(function* (choice: AntigravityRoleChoice) {
    const { configOptions } = yield* runtime.setConfigOption("model", choice.id, {
      allowUnlistedValue: true,
      resendCurrentValue: true,
    });
    const current = configOptions.find((option) => option.id === "model");
    if (
      current?.currentValue !== choice.family ||
      antigravityThinkingConfig(configOptions)?.currentValue !== choice.effort
    ) {
      return yield* rejected(
        `Antigravity did not confirm ${choice.label}. No work was sent to this role.`,
      );
    }
  });
  yield* activate(planner);
  if (planner.id === executor.id) return planner.id;
  return {
    model: planner.id,
    planningInstruction:
      "For this turn you are the planner. Provide a short actionable plan for the preceding request to the executor in this conversation. Do not carry out the plan or make changes. Preserve the user's constraints and any need for clarification.",
    selectExecutor: activate(executor),
    executionInstruction:
      "You are now the executor. Carry out the original user request using the preceding plan. Follow the user's constraints and approval requirements. If clarification is needed, ask instead of acting. Report the result.",
  };
});
