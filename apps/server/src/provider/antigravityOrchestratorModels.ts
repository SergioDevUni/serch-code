import {
  ANTIGRAVITY_ORCHESTRATOR,
  ANTIGRAVITY_ROLES,
  type SelectProviderOptionDescriptor,
} from "@t3tools/contracts/model";
import type { ServerProviderModel } from "@t3tools/contracts/server";

// agy lists flat model+effort IDs alongside the family picker. The two preset
// IDs themselves have no effort and ignore the CLI's orchestrator overrides.
const presets = new Set([
  "gemini-pro-orchestrator-neon",
  "gemini-pro-orchestrator",
  "gemini-pro-orchestrator-argon",
]);
const families = {
  planner: ["gemini-4-neon", "gemini-4-carbon", "gemini-4-argon", "claude-opus-5-5"],
  executor: ["gemini-helium", "gemini-4-hydrogen", "gemini-4-neon", "claude-sonnet-5-5"],
};
type Catalog = ReadonlyArray<{ readonly modelId: string; readonly name: string }> | undefined;
type Role = (typeof ANTIGRAVITY_ROLES)[number];
const efforts = ["low", "medium", "high", "xhigh", "max"];

function roleChoices(catalog: NonNullable<Catalog>, role: Role) {
  return families[role].flatMap((family) =>
    efforts.flatMap((effort) => {
      const id = `${family}-${effort}`;
      const model = catalog.find((entry) => entry.modelId === id);
      if (!model) return [];
      const name = model.name.replace(/\s*\([^()]+\)$/, "");
      const level = effort === "xhigh" ? "Extra" : effort.charAt(0).toUpperCase() + effort.slice(1);
      return [{ id, family, effort, label: `${name} · ${level}` }];
    }),
  );
}

export function availableRoles(catalog: Catalog) {
  if (!catalog?.some((model) => presets.has(model.modelId))) return;
  const planner = roleChoices(catalog, "planner");
  const executor = roleChoices(catalog, "executor");
  if (planner.length && executor.length) return { planner, executor };
}

export type AntigravityRoleChoice = ReturnType<typeof roleChoices>[number];
export function defaultRole(choices: AntigravityRoleChoice[]) {
  const first = choices.filter((choice) => choice.family === choices[0]?.family);
  return first.find((choice) => choice.effort === "high") ?? first.at(-1);
}

// The manifest classifier only knows public model IDs. Restore the legacy flag
// on native presets after classification when the configurable row is present.
export function markAntigravityPresets(models: ReadonlyArray<ServerProviderModel>) {
  if (!models.some((model) => model.slug === ANTIGRAVITY_ORCHESTRATOR)) return models;
  return models.map((model) =>
    presets.has(model.slug) && !model.isLegacy ? { ...model, isLegacy: true } : model,
  );
}

// At cold start the health check never opens ACP. Older snapshots have the
// agent's family IDs and levels but no flat model list. Rebuild just the picker.
// Sending still requires the actual IDs and confirmation from the live runtime.
export function restoreAntigravityOrchestrator(models: ReadonlyArray<ServerProviderModel>) {
  if (models.some((model) => model.slug === ANTIGRAVITY_ORCHESTRATOR)) {
    return markAntigravityPresets(models);
  }
  const catalog = models.flatMap((model) => {
    if (model.isCustom) return [];
    const name = model.name;
    if (presets.has(model.slug)) return [{ modelId: model.slug, name }];
    const thinking = model.capabilities?.optionDescriptors?.find(
      (option) => option.id === "thought_level",
    );
    if (thinking?.type !== "select") return [];
    return thinking.options.map((level) => ({ modelId: `${model.slug}-${level.id}`, name }));
  });
  return withAntigravityOrchestrator(models, catalog);
}

export function withAntigravityOrchestrator(
  models: ReadonlyArray<ServerProviderModel>,
  catalog: Catalog,
) {
  const roles = availableRoles(catalog);
  if (!roles) return models;
  const preset = models.find((model) => presets.has(model.slug));
  if (!preset) return models;
  const optionDescriptors = ANTIGRAVITY_ROLES.map((role): SelectProviderOptionDescriptor => {
    const currentValue = defaultRole(roles[role])?.id;
    return {
      id: role,
      label: role === "planner" ? "Planner" : "Executor",
      type: "select",
      currentValue,
      options: roles[role].map(({ id, label }) => ({ id, label, isDefault: id === currentValue })),
    };
  });
  // Existing threads and the provider's default alias still address native IDs.
  // Keep them in the legacy catalog without redirecting them to the two-prompt flow.
  const orchestrator: ServerProviderModel = {
    slug: ANTIGRAVITY_ORCHESTRATOR,
    name: "Orchestrator",
    isCustom: false,
    ...(preset.supportsAudioInput ? { supportsAudioInput: true } : {}),
    capabilities: { optionDescriptors },
  };
  return markAntigravityPresets(
    models.flatMap((model) => (model === preset ? [orchestrator, model] : [model])),
  );
}
