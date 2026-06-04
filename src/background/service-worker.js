import { buildConversationMessages, describeContextRoute } from "../shared/actions.mjs";
import { readPageContextFromTab } from "./pageContextReader.mjs";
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
const LOCAL_CONTEXT_PROMPT_RATIO = 0.55;
const MIN_CONTEXT_CHARS = 1000;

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
    case "SIDECHAT_GET_MODEL_STATUS": {
      const adapter = createProviderAdapter(message.profile);
      return { status: await adapter.getModelStatus() };
    }
    case "SIDECHAT_PREPARE_CHAT": {
      return await prepareChat(message);
    }
    case "SIDECHAT_CHAT": {
      return await handleChat(message);
    }
    default:
      throw new Error(`Unknown SideChat message: ${message?.type}`);
  }
}

async function handleChat(message) {
  const prepared = await prepareChat(message);
  const adapter = createProviderAdapter(prepared.profile);
  const content = await adapter.chat(prepared.messages, {
    model: prepared.profile.model,
    temperature: prepared.temperature
  });

  return {
    content,
    route: prepared.route,
    profile: prepared.profile,
    pageContext: prepared.pageContext
  };
}

async function prepareChat(message) {
  const settings = await loadSettings();
  const tab = await getActiveTab();
  const profile = getProfileForRequest(settings, tab?.url);
  const pageContext = limitPageContextForProfile(
    message.pageContext ?? await getPageContextForTab(tab, settings),
    profile
  );
  const messages = buildConversationMessages({
    userInput: message.userInput,
    actionId: message.actionId,
    selectedText: message.selectedText,
    pageContext
  });
  const route = describeContextRoute({ pageContext, selectedText: message.selectedText, profile });

  return {
    messages,
    temperature: settings.temperature,
    route,
    profile,
    pageContext
  };
}

function limitPageContextForProfile(pageContext, profile) {
  const maxChars = contextBudgetForProfile(profile);
  if (!pageContext?.text || !Number.isFinite(maxChars) || maxChars <= 0 || pageContext.text.length <= maxChars) {
    return pageContext;
  }

  return {
    ...pageContext,
    text: pageContext.text.slice(0, maxChars)
  };
}

function contextBudgetForProfile(profile) {
  const limit = Number(profile?.contextLimit);
  if (!Number.isFinite(limit) || limit <= 0) return Number.NaN;
  if (!isLocalProfile(profile)) return Math.floor(limit);
  return Math.max(MIN_CONTEXT_CHARS, Math.floor(limit * LOCAL_CONTEXT_PROMPT_RATIO));
}

async function getPageContextForTab(tab, settings) {
  return readPageContextFromTab({
    chromeApi: chrome,
    tab,
    settings,
    isExcluded: isSiteExcluded
  });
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
