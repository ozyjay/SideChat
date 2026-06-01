import test from "node:test";
import assert from "node:assert/strict";

import {
  buildModelChoices,
  parseModelChoiceValue,
  stringifyModelChoiceValue
} from "../src/shared/modelSelection.mjs";
import {
  DEFAULT_SETTINGS,
  setActiveProfileModel
} from "../src/shared/settings.mjs";

test("builds selectable choices for discovered local models", () => {
  const choices = buildModelChoices(DEFAULT_SETTINGS.profiles, {
    "local-ollama": [
      { id: "llama3.2:latest", name: "llama3.2:latest" },
      { id: "qwen3:8b", name: "qwen3:8b" }
    ]
  });

  assert.deepEqual(
    choices.filter((choice) => choice.profileId === "local-ollama").map((choice) => choice.model),
    ["llama3.2", "llama3.2:latest", "qwen3:8b"]
  );
  assert.equal(choices.find((choice) => choice.model === "qwen3:8b").label, "Ollama local - qwen3:8b");
});

test("falls back to configured profile models when discovery is unavailable", () => {
  const choices = buildModelChoices(DEFAULT_SETTINGS.profiles, {});

  assert.ok(choices.some((choice) => choice.profileId === "local-ollama" && choice.model === "llama3.2"));
  assert.ok(choices.some((choice) => choice.profileId === "openai-cloud" && choice.model === "gpt-4.1-mini"));
});

test("round-trips model choice values", () => {
  const value = stringifyModelChoiceValue({ profileId: "local-ollama", model: "qwen3:8b" });

  assert.deepEqual(parseModelChoiceValue(value), {
    profileId: "local-ollama",
    model: "qwen3:8b"
  });
});

test("updates the active profile and selected model together", () => {
  const settings = setActiveProfileModel(DEFAULT_SETTINGS, "local-ollama", "qwen3:8b");
  const profile = settings.profiles.find((item) => item.id === "local-ollama");

  assert.equal(settings.activeProfileId, "local-ollama");
  assert.equal(profile.model, "qwen3:8b");
});
