import * as NodeServices from "@effect/platform-node/NodeServices";
import { ANTIGRAVITY_ORCHESTRATOR } from "@t3tools/contracts/model";
import {
  defaultInstanceIdForDriver,
  ProviderDriverKind,
} from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { createModelCapabilities } from "@t3tools/shared/model";
import { assert, it } from "@effect/vitest";

import { hydrateCachedProvider } from "./providerStatusCache.ts";

const emptyCapabilities = createModelCapabilities({ optionDescriptors: [] });
const CODEX_DRIVER = ProviderDriverKind.make("codex");

const makeProvider = (
  provider: ProviderDriverKind,
  overrides?: Partial<ServerProvider>,
): ServerProvider => ({
  instanceId: defaultInstanceIdForDriver(provider),
  driver: provider,
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-04-11T00:00:00.000Z",
  models: [],
  slashCommands: [],
  skills: [],
  ...overrides,
});

it.layer(NodeServices.layer)("providerStatusCache", (it) => {
  it("restores Orchestrator on the first cold start with a pre-upgrade Antigravity catalog", () => {
    const driver = ProviderDriverKind.make("antigravity");
    const family = (slug: string, name: string) => ({
      slug,
      name,
      isCustom: false,
      capabilities: createModelCapabilities({
        optionDescriptors: [
          {
            id: "thought_level",
            type: "select",
            label: "Thinking Level",
            options: [
              { id: "low", label: "Low" },
              { id: "high", label: "High" },
            ],
          },
        ],
      }),
    });
    const preset = {
      slug: "gemini-pro-orchestrator-neon",
      name: "Orchestrator (Neon)",
      isCustom: false,
      capabilities: emptyCapabilities,
    };
    const opus = family("claude-opus-5-5", "Claude Opus 5.5");
    const sonnet = family("claude-sonnet-5-5", "Claude Sonnet 5.5");
    const hydrate = (models: ServerProvider["models"]) =>
      hydrateCachedProvider({
        cachedProvider: makeProvider(driver, { models }),
        fallbackProvider: makeProvider(driver, { auth: { status: "unknown" } }),
      }).models;
    const models = hydrate([
      family("gemini-4-neon", "Gemini Neon"),
      family("gemini-helium", "Gemini Helium"),
      preset,
      opus,
      sonnet,
    ]);
    const roles = models.find((model) => model.slug === ANTIGRAVITY_ORCHESTRATOR)?.capabilities
      ?.optionDescriptors;
    assert.deepEqual(
      roles?.map((option) => [
        option.id,
        option.type === "select" && option.options.map((choice) => choice.id),
      ]),
      [
        [
          "planner",
          [
            "gemini-4-neon-low",
            "gemini-4-neon-high",
            "claude-opus-5-5-low",
            "claude-opus-5-5-high",
          ],
        ],
        [
          "executor",
          [
            "gemini-helium-low",
            "gemini-helium-high",
            "gemini-4-neon-low",
            "gemini-4-neon-high",
            "claude-sonnet-5-5-low",
            "claude-sonnet-5-5-high",
          ],
        ],
      ],
    );
    assert.strictEqual(models.find((model) => model.slug === preset.slug)?.isLegacy, true);
    assert.deepEqual(hydrate(models), models);
    assert.deepEqual(hydrate([preset, opus]), [preset, opus]);
    assert.deepEqual(hydrate([opus, sonnet]), [opus, sonnet]);
    assert.deepEqual(hydrate([preset, opus, { ...sonnet, isCustom: true }]), [preset, opus]);
  });

  it("hydrates cached provider status while preserving current settings-derived models", () => {
    const cachedCodex = makeProvider(CODEX_DRIVER, {
      checkedAt: "2026-04-10T12:00:00.000Z",
      auth: { status: "authenticated", subscriptionSharing: true },
      models: [
        {
          slug: "gpt-5-mini",
          name: "GPT-5 Mini",
          isCustom: false,
          supportsAudioInput: true,
          capabilities: emptyCapabilities,
        },
      ],
      message: "Cached message",
      skills: [
        {
          name: "github:gh-fix-ci",
          path: "/tmp/skills/gh-fix-ci/SKILL.md",
          enabled: true,
          displayName: "CI Debug",
        },
      ],
    });
    const fallbackCodex = makeProvider(CODEX_DRIVER, {
      auth: { status: "unknown", subscriptionSharing: true },
      models: [
        {
          slug: "gpt-5.4",
          name: "GPT-5.4",
          isCustom: false,
          capabilities: emptyCapabilities,
        },
      ],
      message: "Pending refresh",
    });

    const cliCache = { ...cachedCodex, auth: { status: "authenticated" as const } };
    assert.strictEqual(
      hydrateCachedProvider({ cachedProvider: cliCache, fallbackProvider: fallbackCodex }),
      fallbackCodex,
    );
    assert.deepStrictEqual(
      hydrateCachedProvider({
        cachedProvider: cachedCodex,
        fallbackProvider: fallbackCodex,
      }),
      {
        ...fallbackCodex,
        models: [
          ...fallbackCodex.models,
          {
            slug: "gpt-5-mini",
            name: "GPT-5 Mini",
            isCustom: false,
            supportsAudioInput: false,
            capabilities: emptyCapabilities,
          },
        ],
        installed: cachedCodex.installed,
        version: cachedCodex.version,
        status: cachedCodex.status,
        auth: cachedCodex.auth,
        checkedAt: cachedCodex.checkedAt,
        slashCommands: cachedCodex.slashCommands,
        skills: cachedCodex.skills,
        modelsIncomplete: true,
        message: cachedCodex.message,
      },
    );
  });
});
