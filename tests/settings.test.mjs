import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_SETTINGS,
  getActiveProfile,
  isSiteExcluded,
  localOnlyForSite,
  mergeSettings,
  updateQuickSettings
} from "../src/shared/settings.mjs";

test("ships with local and cloud model profiles", () => {
  const profileTypes = DEFAULT_SETTINGS.profiles.map((profile) => profile.type);

  assert.ok(profileTypes.includes("openai-compatible"));
  assert.ok(profileTypes.includes("openai"));
  assert.equal(DEFAULT_SETTINGS.activeProfileId, "local-ollama");
});

test("resolves the active model profile", () => {
  const active = getActiveProfile(DEFAULT_SETTINGS);

  assert.equal(active.id, "local-ollama");
  assert.equal(active.model, "llama3.2:latest");
});

test("normalizes the previous untagged Ollama default model", () => {
  const settings = mergeSettings({
    profiles: DEFAULT_SETTINGS.profiles.map((profile) => profile.id === "local-ollama"
      ? { ...profile, model: "llama3.2" }
      : profile)
  });
  const active = getActiveProfile(settings);

  assert.equal(active.model, "llama3.2:latest");
});

test("matches site exclusions and local-only rules by hostname", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    excludedSites: ["bank.example", "private.test"],
    localOnlySites: ["docs.internal"]
  };

  assert.equal(isSiteExcluded(settings, "https://bank.example/accounts"), true);
  assert.equal(isSiteExcluded(settings, "https://news.example/article"), false);
  assert.equal(localOnlyForSite(settings, "https://docs.internal/wiki"), true);
  assert.equal(localOnlyForSite(settings, "https://docs.example/wiki"), false);
});

test("updates quick side panel settings without changing profiles", () => {
  const settings = updateQuickSettings(DEFAULT_SETTINGS, {
    usePageContext: false,
    temperature: 0.7,
    contextMaxChars: 32000
  });

  assert.equal(settings.usePageContext, false);
  assert.equal(settings.temperature, 0.7);
  assert.equal(settings.contextMaxChars, 32000);
  assert.equal(settings.activeProfileId, DEFAULT_SETTINGS.activeProfileId);
  assert.deepEqual(settings.profiles, DEFAULT_SETTINGS.profiles);
});
