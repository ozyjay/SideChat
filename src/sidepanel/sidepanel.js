import {
  buildModelChoices,
  parseModelChoiceValue,
  stringifyModelChoiceValue
} from "../shared/modelSelection.mjs";
import { renderMarkdown } from "../shared/markdownRenderer.mjs";
import { createProviderAdapter } from "../shared/providers.mjs";
import { isLocalProfile, updateQuickSettings } from "../shared/settings.mjs";

const state = {
  settings: null,
  activeProfile: null,
  activeTab: null,
  pageContext: null,
  modelCatalog: {},
  isSending: false,
  pageContextRefreshTimer: null,
  pageContextRefreshToken: 0,
  modelStatusTimer: null
};

const elements = {
  pageLabel: document.querySelector("#pageLabel"),
  routeDot: document.querySelector("#routeDot"),
  routeLabel: document.querySelector("#routeLabel"),
  modelStatus: document.querySelector("#modelStatus"),
  refreshContextButton: document.querySelector("#refreshContextButton"),
  profileSelect: document.querySelector("#profileSelect"),
  conversation: document.querySelector("#conversation"),
  composer: document.querySelector("#composer"),
  promptInput: document.querySelector("#promptInput"),
  contextBadge: document.querySelector("#contextBadge"),
  toolsToggleButton: document.querySelector("#toolsToggleButton"),
  toolsPanel: document.querySelector("#toolsPanel"),
  settingsButton: document.querySelector("#settingsButton"),
  quickSettingsPanel: document.querySelector("#quickSettingsPanel"),
  quickUsePageContext: document.querySelector("#quickUsePageContext"),
  quickTemperature: document.querySelector("#quickTemperature"),
  quickContextMaxChars: document.querySelector("#quickContextMaxChars"),
  settingsStatus: document.querySelector("#settingsStatus")
};

document.addEventListener("DOMContentLoaded", init);

async function init() {
  wireEvents();
  await loadState();
  refreshModelCatalog();
  await refreshPageContext();
  addMessage("assistant", "Open a page and ask me about it, or use a page action above.", "Ready");
}

function wireEvents() {
  elements.toolsToggleButton.addEventListener("click", toggleToolsPanel);
  elements.refreshContextButton.addEventListener("click", refreshCurrentPageContext);
  elements.settingsButton.addEventListener("click", toggleQuickSettings);
  elements.quickUsePageContext.addEventListener("change", saveQuickSettings);
  elements.quickTemperature.addEventListener("change", saveQuickSettings);
  elements.quickContextMaxChars.addEventListener("change", saveQuickSettings);
  elements.profileSelect.addEventListener("change", async () => {
    const choice = parseModelChoiceValue(elements.profileSelect.value);
    await sendMessage({
      type: "SIDECHAT_SET_ACTIVE_PROFILE",
      profileId: choice.profileId,
      model: choice.model
    });
    await loadState();
    refreshModelStatus();
  });
  document.querySelectorAll("[data-action]").forEach((button) => {
    button.addEventListener("click", () => submitPrompt("", button.dataset.action));
  });
  elements.composer.addEventListener("submit", (event) => {
    event.preventDefault();
    submitPrompt(elements.promptInput.value, "");
  });
  elements.promptInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    elements.composer.requestSubmit();
  });
  window.addEventListener("focus", () => schedulePageContextRefresh());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) schedulePageContextRefresh();
  });
  globalThis.chrome?.tabs?.onActivated?.addListener(() => schedulePageContextRefresh());
  globalThis.chrome?.tabs?.onUpdated?.addListener((_tabId, changeInfo, tab) => {
    if (!tab?.active) return;
    if (changeInfo.status === "complete" || changeInfo.url) {
      schedulePageContextRefresh();
    }
  });
}

async function refreshCurrentPageContext() {
  elements.refreshContextButton.disabled = true;
  elements.refreshContextButton.textContent = "Refreshing";
  setContextBadge("Refreshing page context...");

  try {
    await refreshActivePageContext({ forceStatus: true });
  } catch (error) {
    setContextBadge(`Page context refresh failed: ${error.message}`, true);
  } finally {
    elements.refreshContextButton.disabled = false;
    elements.refreshContextButton.textContent = "Refresh";
  }
}

function schedulePageContextRefresh() {
  clearTimeout(state.pageContextRefreshTimer);
  state.pageContextRefreshTimer = setTimeout(() => {
    refreshActivePageContext().catch((error) => {
      setContextBadge(`Page context refresh failed: ${error.message}`, true);
    });
  }, 250);
}

async function refreshActivePageContext({ forceStatus = false } = {}) {
  const token = ++state.pageContextRefreshToken;
  setContextBadge("Refreshing page context...");
  await loadState();
  await refreshPageContext(token);
  if (token !== state.pageContextRefreshToken) return;
  if (forceStatus) {
    elements.routeLabel.textContent = state.pageContext?.text && state.pageContext?.title
      ? `Page context refreshed: ${state.pageContext.title}`
      : "No page context available for current tab";
  }
}

function toggleToolsPanel() {
  const isOpening = elements.toolsPanel.hidden;
  elements.toolsPanel.hidden = !isOpening;
  elements.toolsToggleButton.textContent = isOpening ? "^" : "v";
  elements.toolsToggleButton.title = isOpening ? "Collapse controls" : "Expand controls";
  elements.toolsToggleButton.setAttribute("aria-label", isOpening ? "Collapse controls" : "Expand controls");
  elements.toolsToggleButton.setAttribute("aria-expanded", String(isOpening));
}

async function loadState() {
  const response = await sendMessage({ type: "SIDECHAT_GET_STATE" });
  state.settings = response.settings;
  state.activeProfile = response.activeProfile;
  state.activeTab = response.activeTab;
  renderState(response.route);
  renderQuickSettings();
}

async function refreshPageContext(token = ++state.pageContextRefreshToken) {
  try {
    const response = await sendMessage({ type: "SIDECHAT_GET_PAGE_CONTEXT" });
    if (token !== state.pageContextRefreshToken) return;
    state.pageContext = response.pageContext;
    const hasContext = Boolean(state.pageContext?.text);
    setContextBadge(hasContext
      ? `Page context ready: ${state.pageContext.text.length.toLocaleString()} chars`
      : "Manual input only");
    if (state.pageContext?.title) {
      elements.pageLabel.textContent = state.pageContext.title;
    }
  } catch (error) {
    if (token !== state.pageContextRefreshToken) return;
    state.pageContext = null;
    setContextBadge(`Page context unavailable: ${error.message}`, true);
  }
}

function renderState(routeText = "") {
  const profiles = state.settings?.profiles ?? [];
  const choices = buildModelChoices(profiles, state.modelCatalog);
  const activeValue = stringifyModelChoiceValue({
    profileId: state.settings.activeProfileId,
    model: state.activeProfile?.model
  });
  elements.profileSelect.replaceChildren(...choices.map((choice) => {
    const option = document.createElement("option");
    option.value = choice.value;
    option.textContent = choice.label;
    option.selected = choice.value === activeValue;
    return option;
  }));

  const isCloud = !state.activeProfile?.capabilities?.includes("local");
  elements.routeDot.className = `route-dot ${isCloud ? "cloud" : "local"}`;
  elements.routeLabel.textContent = routeText || `${state.activeProfile?.name ?? "Selected model"} active`;
  if (!isLocalProfile(state.activeProfile)) {
    setModelStatus("Cloud model selected");
  }
  if (state.activeTab?.title) {
    elements.pageLabel.textContent = state.activeTab.title;
  }
}

function toggleQuickSettings() {
  const isOpening = elements.quickSettingsPanel.hidden;
  elements.quickSettingsPanel.hidden = !isOpening;
  elements.settingsButton.setAttribute("aria-expanded", String(isOpening));
  if (isOpening) {
    renderQuickSettings();
  }
}

function renderQuickSettings() {
  if (!state.settings) return;
  elements.quickUsePageContext.checked = Boolean(state.settings.usePageContext);
  elements.quickTemperature.value = state.settings.temperature;
  elements.quickContextMaxChars.value = state.settings.contextMaxChars;
}

async function saveQuickSettings() {
  elements.settingsStatus.textContent = "Saving...";
  const settings = updateQuickSettings(state.settings, {
    usePageContext: elements.quickUsePageContext.checked,
    temperature: Number(elements.quickTemperature.value),
    contextMaxChars: Number(elements.quickContextMaxChars.value)
  });
  const shouldRefreshContext = settings.usePageContext !== state.settings?.usePageContext
    || settings.contextMaxChars !== state.settings?.contextMaxChars;

  try {
    const response = await sendMessage({ type: "SIDECHAT_SAVE_SETTINGS", settings });
    state.settings = response.settings;
    state.activeProfile = response.settings.profiles.find((profile) => profile.id === response.settings.activeProfileId);
    renderState();
    renderQuickSettings();
    if (shouldRefreshContext) {
      await refreshPageContext();
    }
    elements.settingsStatus.textContent = "Saved";
  } catch (error) {
    elements.settingsStatus.textContent = error.message;
  }
}

async function refreshModelCatalog() {
  const profiles = (state.settings?.profiles ?? []).filter(isLocalProfile);
  const entries = await Promise.allSettled(profiles.map(async (profile) => {
    const response = await sendMessage({ type: "SIDECHAT_LIST_MODELS", profile });
    return [profile.id, response.models ?? []];
  }));

  for (const entry of entries) {
    if (entry.status !== "fulfilled") continue;
    const [profileId, models] = entry.value;
    state.modelCatalog[profileId] = models;
  }

  await selectInstalledLocalModel();
  renderState();
  refreshModelStatus();
}

async function selectInstalledLocalModel() {
  const active = state.activeProfile;
  if (!isLocalProfile(active)) return;

  const discovered = state.modelCatalog[active.id] ?? [];
  if (!discovered.length || discovered.some((model) => model.id === active.model)) return;

  const preferred = discovered.find((model) => model.id.includes("coder")) ?? discovered[0];
  await sendMessage({
    type: "SIDECHAT_SET_ACTIVE_PROFILE",
    profileId: active.id,
    model: preferred.id
  });
  await loadState();
}

async function submitPrompt(userInput, actionId) {
  if (state.isSending) return;
  const trimmed = userInput.trim();
  if (!trimmed && !actionId) return;

  state.isSending = true;
  elements.promptInput.value = "";
  setContextBadge("Sending...");
  addMessage("user", trimmed || actionLabel(actionId), state.pageContext?.title || "Current page");
  const assistantNode = addMessage("assistant", "", "Thinking...");
  let assistantMarkdown = "";
  let hasFirstChunk = false;

  try {
    const prepared = await sendMessage({
      type: "SIDECHAT_PREPARE_CHAT",
      userInput: trimmed,
      actionId,
      pageContext: state.pageContext
    });
    const { profile, route, messages, temperature } = prepared;
    const adapter = createProviderAdapter(profile);

    assistantNode.querySelector(".message-meta").textContent = route;
    elements.routeLabel.textContent = route;
    startModelWaitStatus(profile);

    for await (const chunk of adapter.stream(messages, {
      model: profile.model,
      temperature
    })) {
      if (!chunk) continue;
      if (!hasFirstChunk) {
        hasFirstChunk = true;
        stopModelWaitStatus();
        setContextBadge(contextReadyText());
        setModelStatus(`Streaming from ${profile.model ?? state.activeProfile?.model ?? "model"}`);
      }
      assistantMarkdown += chunk;
      assistantNode.querySelector(".message-body").innerHTML = renderMarkdown(assistantMarkdown);
      elements.conversation.scrollTop = elements.conversation.scrollHeight;
    }

    if (!hasFirstChunk) {
      assistantNode.remove();
      setContextBadge("Empty response: The model finished without returning any text.", true);
    }
  } catch (error) {
    if (!hasFirstChunk) {
      assistantNode.remove();
    }
    setContextBadge(`Request failed: ${error.message}`, true);
  } finally {
    stopModelWaitStatus();
    refreshModelStatus();
    state.isSending = false;
  }
}

async function refreshModelStatus() {
  const profile = state.activeProfile;
  if (!profile) return;
  if (!isLocalProfile(profile)) {
    setModelStatus("Cloud model selected");
    return;
  }

  setModelStatus(`Checking ${profile.model}...`);
  try {
    const response = await sendMessage({ type: "SIDECHAT_GET_MODEL_STATUS", profile });
    const status = response.status;
    if (!status?.supported) {
      setModelStatus("Local status unavailable");
      return;
    }
    if (status.loaded) {
      const detail = formatLoadedModelDetail(status.active);
      setModelStatus(`Loaded: ${status.model}${detail}`);
    } else if (status.loadedModels?.length) {
      setModelStatus(`Idle: ${status.model} not loaded`);
    } else {
      setModelStatus(`Idle: no local models loaded`);
    }
  } catch (error) {
    setModelStatus(`Model status unavailable`);
  }
}

function startModelWaitStatus(profile) {
  stopModelWaitStatus();
  if (!isLocalProfile(profile)) return;

  const model = profile.model ?? "local model";
  const startedAt = Date.now();
  setModelStatus(`Loading ${model}...`);
  state.modelStatusTimer = setInterval(() => {
    const seconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    setModelStatus(`Loading ${model}... ${seconds}s`);
  }, 1000);
}

function stopModelWaitStatus() {
  if (!state.modelStatusTimer) return;
  clearInterval(state.modelStatusTimer);
  state.modelStatusTimer = null;
}

function setModelStatus(text) {
  elements.modelStatus.textContent = text;
}

function setContextBadge(text, isError = false) {
  elements.contextBadge.textContent = text;
  elements.contextBadge.classList.toggle("error", isError);
}

function contextReadyText() {
  return state.pageContext?.text
    ? `Page context ready: ${state.pageContext.text.length.toLocaleString()} chars`
    : "Manual input only";
}

function formatLoadedModelDetail(model) {
  if (!model) return "";
  const parts = [model.parameterSize, model.quantization].filter(Boolean);
  return parts.length ? ` (${parts.join(", ")})` : "";
}

function addMessage(role, content, meta) {
  const article = document.createElement("article");
  article.className = `message ${role}`;
  const metaNode = document.createElement("span");
  metaNode.className = "message-meta";
  metaNode.textContent = meta;
  const body = document.createElement("div");
  body.className = "message-body";
  body.textContent = content;
  article.append(metaNode, body);
  elements.conversation.append(article);
  elements.conversation.scrollTop = elements.conversation.scrollHeight;
  return article;
}

function actionLabel(actionId) {
  const labels = {
    summarize: "Summarise this page",
    explain: "Explain the selection or page",
    extract: "Extract key information",
    rewrite: "Rewrite the selected text",
    compare: "Compare page claims",
    notes: "Turn this page into notes"
  };
  return labels[actionId] ?? "Run page action";
}

function sendMessage(message) {
  return chrome.runtime.sendMessage(message).then((response) => {
    if (!response?.ok) throw new Error(response?.error ?? "SideChat request failed.");
    return response;
  });
}
