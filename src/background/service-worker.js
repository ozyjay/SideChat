import { buildConversationMessages, describeContextRoute } from "../shared/actions.mjs";
import { createProviderAdapter } from "../shared/providers.mjs";
import {
  DEFAULT_SETTINGS,
  getActiveProfile,
  isLocalProfile,
  isSiteExcluded,
  localOnlyForSite,
  mergeSettings,
  setActiveProfileModel
} from "../shared/settings.mjs";

const SETTINGS_KEY = "sidechat.settings";

chrome.runtime.onInstalled.addListener(async () => {
  const settings = await loadSettings();
  await saveSettings(settings);

  if (chrome.sidePanel?.setPanelBehavior) {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "sidechat-stream") return;

  port.onMessage.addListener(async (message) => {
    if (message?.type !== "SIDECHAT_STREAM_CHAT") return;
    await handleStreamChat(port, message);
  });
});

async function handleMessage(message) {
  switch (message?.type) {
    case "SIDECHAT_GET_STATE": {
      const settings = await loadSettings();
      const tab = await getActiveTab();
      const profile = getActiveProfile(settings);
      return {
        settings,
        activeTab: tab ? serialiseTab(tab) : null,
        activeProfile: profile,
        route: describeContextRoute({ profile })
      };
    }
    case "SIDECHAT_SAVE_SETTINGS": {
      const settings = mergeSettings(message.settings ?? {});
      await saveSettings(settings);
      return { settings };
    }
    case "SIDECHAT_SET_ACTIVE_PROFILE": {
      let settings = await loadSettings();
      settings = message.model
        ? setActiveProfileModel(settings, message.profileId, message.model)
        : { ...settings, activeProfileId: message.profileId };
      await saveSettings(settings);
      return { settings, activeProfile: getActiveProfile(settings) };
    }
    case "SIDECHAT_GET_PAGE_CONTEXT": {
      const settings = await loadSettings();
      const tab = await getActiveTab();
      return { pageContext: await getPageContextForTab(tab, settings) };
    }
    case "SIDECHAT_TEST_PROFILE": {
      const adapter = createProviderAdapter(message.profile);
      const result = await adapter.validateConnection();
      return { result };
    }
    case "SIDECHAT_LIST_MODELS": {
      const adapter = createProviderAdapter(message.profile);
      return { models: await adapter.listModels() };
    }
    case "SIDECHAT_CHAT": {
      return await handleChat(message);
    }
    default:
      throw new Error(`Unknown SideChat message: ${message?.type}`);
  }
}

async function handleChat(message) {
  const settings = await loadSettings();
  const tab = await getActiveTab();
  const pageContext = message.pageContext ?? await getPageContextForTab(tab, settings);
  const profile = getProfileForRequest(settings, tab?.url);
  const messages = buildConversationMessages({
    userInput: message.userInput,
    actionId: message.actionId,
    selectedText: message.selectedText,
    pageContext
  });
  const adapter = createProviderAdapter(profile);
  const content = await adapter.chat(messages, {
    model: profile.model,
    temperature: settings.temperature
  });

  return {
    content,
    route: describeContextRoute({ pageContext, selectedText: message.selectedText, profile }),
    profile,
    pageContext
  };
}

async function handleStreamChat(port, message) {
  try {
    const settings = await loadSettings();
    const tab = await getActiveTab();
    const pageContext = message.pageContext ?? await getPageContextForTab(tab, settings);
    const profile = getProfileForRequest(settings, tab?.url);
    const messages = buildConversationMessages({
      userInput: message.userInput,
      actionId: message.actionId,
      selectedText: message.selectedText,
      pageContext
    });
    const route = describeContextRoute({ pageContext, selectedText: message.selectedText, profile });
    const adapter = createProviderAdapter(profile);

    port.postMessage({ type: "start", profile, route, pageContext });
    for await (const chunk of adapter.stream(messages, {
      model: profile.model,
      temperature: settings.temperature
    })) {
      if (chunk) port.postMessage({ type: "chunk", chunk });
    }
    port.postMessage({ type: "done" });
  } catch (error) {
    port.postMessage({ type: "error", error: error.message });
  }
}

async function getPageContextForTab(tab, settings) {
  if (!tab?.id || !tab.url) return null;
  if (!settings.usePageContext || isSiteExcluded(settings, tab.url)) return null;
  if (!/^https?:|^file:/.test(tab.url)) {
    return {
      source: "page",
      title: tab.title ?? "",
      url: tab.url,
      hostname: "",
      description: "",
      selection: "",
      text: "",
      extractedAt: new Date().toISOString(),
      unavailableReason: "Chrome does not expose this page to extensions."
    };
  }

  const response = await chrome.tabs.sendMessage(tab.id, {
    type: "SIDECHAT_GET_PAGE_CONTEXT",
    maxChars: settings.contextMaxChars
  });

  if (!response?.ok) {
    throw new Error(response?.error ?? "Could not read the active page.");
  }

  return response.context;
}

function getProfileForRequest(settings, url) {
  const active = getActiveProfile(settings);
  if (localOnlyForSite(settings, url) && !isLocalProfile(active)) {
    const local = settings.profiles.find(isLocalProfile);
    if (!local) {
      throw new Error("This site is local-only, but no local profile is configured.");
    }
    return local;
  }
  return active;
}

async function loadSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return mergeSettings(stored[SETTINGS_KEY] ?? DEFAULT_SETTINGS);
}

async function saveSettings(settings) {
  await chrome.storage.local.set({ [SETTINGS_KEY]: mergeSettings(settings) });
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab ?? null;
}

function serialiseTab(tab) {
  return {
    id: tab.id,
    title: tab.title,
    url: tab.url
  };
}
