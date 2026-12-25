import { ANTIGRAVITY_ORCHESTRATOR, type ProviderOptionSelection } from "@t3tools/contracts/model";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { createModelCapabilities } from "@t3tools/shared/model";
import { useState } from "react";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { AntigravityOrchestrator } from "./AntigravityOrchestrator";

const neon = { id: "gemini-4-neon-high", label: "Gemini Neon · High" };
const helium = { id: "gemini-helium-high", label: "Gemini Helium · High" };
const capabilities = createModelCapabilities({
  optionDescriptors: [
    {
      type: "select",
      id: "planner",
      label: "Planner",
      currentValue: neon.id,
      options: [
        { ...neon, isDefault: true },
        { id: "gemini-4-neon-xhigh", label: "Gemini Neon · Extra" },
      ],
    },
    {
      type: "select",
      id: "executor",
      label: "Executor",
      currentValue: helium.id,
      options: [
        { ...helium, isDefault: true },
        { id: "gemini-helium-low", label: "Gemini Helium · Low" },
        neon,
      ],
    },
  ],
});

it("saves each role's concrete effort, resets both, and warns when they match", async () => {
  let saved: ReadonlyArray<ProviderOptionSelection> | undefined;
  function Picker() {
    const [options, setOptions] = useState(saved);
    return (
      <AntigravityOrchestrator
        size="sm"
        disabled={false}
        traits={{
          provider: ProviderDriverKind.make("antigravity"),
          instanceId: ProviderInstanceId.make("antigravity"),
          model: ANTIGRAVITY_ORCHESTRATOR,
          models: [
            { slug: ANTIGRAVITY_ORCHESTRATOR, name: "Orchestrator", isCustom: false, capabilities },
          ],
          modelOptions: options,
          onModelOptionsChange(next) {
            saved = next;
            setOptions(next);
          },
        }}
      />
    );
  }
  await using screen = await render(<Picker />, { router: false });
  await screen.getByRole("button", { name: /Neon High/ }).click();
  await page.getByRole("group", { name: "Planner" }).getByRole("button", { name: "Extra" }).click();
  await page.getByRole("group", { name: "Executor" }).getByRole("button", { name: "Low" }).click();
  expect(saved).toEqual([
    { id: "planner", value: "gemini-4-neon-xhigh" },
    { id: "executor", value: "gemini-helium-low" },
  ]);
  await page.getByRole("button", { name: "Reset to defaults" }).click();
  expect(saved).toEqual([
    { id: "planner", value: neon.id },
    { id: "executor", value: helium.id },
  ]);
  await page.getByRole("combobox", { name: "Executor" }).selectOptions("Gemini Neon");
  await expect.element(page.getByText(/Both roles match/)).toBeVisible();
});
