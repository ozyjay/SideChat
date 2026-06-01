import {
  buildModelChoices,
  parseModelChoiceValue,
  stringifyModelChoiceValue
} from "../shared/modelSelection.mjs";
import { renderMarkdown } from "../shared/markdownRenderer.mjs";
import { isLocalProfile, updateQuickSettings } from "../shared/settings.mjs";

const state = {
  settings: null,
  activeProfile: null,
  activeTab: null,
  pageContext: null,
  modelCatalog: {},
  isSending: false
};

const elements = {
  pageLabel: document.querySelector("#pageLabel"),
  routeDot: document.querySelector("#routeDot"),
  routeLabel: document.querySelector("#routeLabel"),
  profileSelect: document.querySelector("#profileSelect"),
  conversation: document.querySelector("#conversation"),
  composer: document.querySelector("#composer"),
  promptInput: document.querySelector("#promptInput"),
  contextBadge: document.querySelector("#contextBadge"),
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
  });
  document.querySelectorAll("[data-action]").forEach((button) => {
    button.addEventListener("click", () => submitPrompt("", button.dataset.action));
  });
  elements.composer.addEventListener("submit", (event) => {
    event.preventDefault();
    submitPrompt(elements.promptInput.value, "");
  });
}

async function loadState() {
  const response = await sendMessage({ type: "SIDECHAT_GET_STATE" });
  state.settings = response.settings;
  state.activeProfile = response.activeProfile;
  state.activeTab = response.activeTab;
  renderState(response.route);
  renderQuickSettings();
}

async function refreshPageContext() {
  try {
    const response = await sendMessage({ type: "SIDECHAT_GET_PAGE_CONTEXT" });
    state.pageContext = response.pageContext;
    const hasContext = Boolean(state.pageContext?.text);
    elements.contextBadge.textContent = hasContext
      ? `Page context ready: ${state.pageContext.text.length.toLocaleString()} chars`
      : "Manual input only";
    if (state.pageContext?.title) {
      elements.pageLabel.textContent = state.pageContext.title;
    }
  } catch (error) {
    state.pageContext = null;
    elements.contextBadge.textContent = "Page context unavailable";
    addMessage("error", error.message, "Page reader");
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

  renderState();
}

async function submitPrompt(userInput, actionId) {
  if (state.isSending) return;
  const trimmed = userInput.trim();
  if (!trimmed && !actionId) return;

  state.isSending = true;
  elements.promptInput.value = "";
  addMessage("user", trimmed || actionLabel(actionId), state.pageContext?.title || "Current page");
  const assistantNode = addMessage("assistant", "", "Thinking...");
  let assistantMarkdown = "";

  const port = chrome.runtime.connect({ name: "sidechat-stream" });
  port.onMessage.addListener((message) => {
    if (message.type === "start") {
      assistantNode.querySelector(".message-meta").textContent = message.route;
      elements.routeLabel.textContent = message.route;
    }
    if (message.type === "chunk") {
      assistantMarkdown += message.chunk;
      assistantNode.querySelector(".message-body").innerHTML = renderMarkdown(assistantMarkdown);
      elements.conversation.scrollTop = elements.conversation.scrollHeight;
    }
    if (message.type === "error") {
      assistantNode.classList.add("error");
      assistantNode.querySelector(".message-meta").textContent = "Request failed";
      assistantNode.querySelector(".message-body").textContent = message.error;
      state.isSending = false;
      port.disconnect();
    }
    if (message.type === "done") {
      state.isSending = false;
      port.disconnect();
    }
  });
  port.onDisconnect.addListener(() => {
    state.isSending = false;
  });

  port.postMessage({
    type: "SIDECHAT_STREAM_CHAT",
    userInput: trimmed,
    actionId,
    pageContext: state.pageContext
  });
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
    summarize: "Summarize this page",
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
