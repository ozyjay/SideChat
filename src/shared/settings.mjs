const LEGACY_OLLAMA_DEFAULT_MODEL = "llama3.2";
const OLLAMA_DEFAULT_MODEL = "llama3.2:latest";

export const DEFAULT_SETTINGS = Object.freeze({
  activeProfileId: "local-ollama",
  usePageContext: true,
  contextMaxChars: 16000,
  temperature: 0.2,
  excludedSites: [],
  localOnlySites: [],
  profiles: [
    {
      id: "local-ollama",
      name: "Ollama local",
      type: "openai-compatible",
      baseUrl: "http://localhost:11434/v1",
      apiKey: "ollama",
      model: OLLAMA_DEFAULT_MODEL,
      contextLimit: 8192,
      capabilities: ["chat", "stream", "local"],
      defaultUseCases: ["local fast", "private pages"],
      pinned: true
    },
    {
      id: "local-lm-studio",
      name: "LM Studio local",
      type: "openai-compatible",
      baseUrl: "http://localhost:1234/v1",
      apiKey: "lm-studio",
      model: "local-model",
      contextLimit: 8192,
      capabilities: ["chat", "stream", "local"],
      defaultUseCases: ["local fast"],
      pinned: true
    },
    {
      id: "openai-cloud",
      name: "OpenAI cloud",
      type: "openai",
      baseUrl: "https://api.openai.com/v1",
      apiKey: "",
      model: "gpt-4.1-mini",
      contextLimit: 128000,
      capabilities: ["chat", "stream", "cloud"],
      defaultUseCases: ["cloud smart"],
      pinned: true
    },
    {
      id: "openrouter-cloud",
      name: "OpenRouter cloud",
      type: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: "",
      model: "openai/gpt-4.1-mini",
      contextLimit: 128000,
      capabilities: ["chat", "stream", "cloud"],
      defaultUseCases: ["cloud smart", "model routing"],
      pinned: false
    }
  ]
});

export function mergeSettings(stored = {}) {
  const settings = {
    ...DEFAULT_SETTINGS,
    ...stored,
    profiles: Array.isArray(stored.profiles) && stored.profiles.length > 0
      ? normalizeProfiles(stored.profiles)
      : DEFAULT_SETTINGS.profiles,
    excludedSites: Array.isArray(stored.excludedSites) ? stored.excludedSites : [],
    localOnlySites: Array.isArray(stored.localOnlySites) ? stored.localOnlySites : []
  };

  if (!settings.profiles.some((profile) => profile.id === settings.activeProfileId)) {
    settings.activeProfileId = settings.profiles[0]?.id ?? DEFAULT_SETTINGS.activeProfileId;
  }

  return settings;
}

function normalizeProfiles(profiles) {
  return profiles.map((profile) => {
    if (profile?.id !== "local-ollama" || profile.model !== LEGACY_OLLAMA_DEFAULT_MODEL) {
      return profile;
    }

    return {
      ...profile,
      model: OLLAMA_DEFAULT_MODEL
    };
  });
}

export function getActiveProfile(settings) {
  const merged = mergeSettings(settings);
  return merged.profiles.find((profile) => profile.id === merged.activeProfileId) ?? merged.profiles[0];
}

export function setActiveProfileModel(settings, profileId, model) {
  const merged = mergeSettings(settings);
  return {
    ...merged,
    activeProfileId: profileId,
    profiles: merged.profiles.map((profile) => {
      if (profile.id !== profileId) return profile;
      return {
        ...profile,
        model: model || profile.model
      };
    })
  };
}

export function updateQuickSettings(settings, patch = {}) {
  const merged = mergeSettings(settings);
  return mergeSettings({
    ...merged,
    usePageContext: typeof patch.usePageContext === "boolean"
      ? patch.usePageContext
      : merged.usePageContext,
    temperature: Number.isFinite(patch.temperature)
      ? patch.temperature
      : merged.temperature,
    contextMaxChars: Number.isFinite(patch.contextMaxChars)
      ? patch.contextMaxChars
      : merged.contextMaxChars
  });
}

export function isLocalProfile(profile) {
  return Boolean(profile?.capabilities?.includes("local")) || profile?.type === "openai-compatible";
}

export function isSiteExcluded(settings, url) {
  return hostnameMatchesList(url, settings?.excludedSites ?? []);
}

export function localOnlyForSite(settings, url) {
  return hostnameMatchesList(url, settings?.localOnlySites ?? []);
}

export function hostnameMatchesList(url, patterns) {
  const hostname = safeHostname(url);
  if (!hostname) return false;

  return patterns.some((pattern) => {
    const cleaned = String(pattern).trim().toLowerCase();
    if (!cleaned) return false;
    if (cleaned === hostname) return true;
    if (cleaned.startsWith("*.")) return hostname.endsWith(cleaned.slice(1));
    return hostname === cleaned || hostname.endsWith(`.${cleaned}`);
  });
}

export function safeHostname(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}
