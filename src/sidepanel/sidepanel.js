const state = {
  settings: null,
  activeProfile: null,
  activeTab: null,
  pageContext: null,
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
  settingsButton: document.querySelector("#settingsButton")
};

document.addEventListener("DOMContentLoaded", init);

async function init() {
  wireEvents();
  await loadState();
  await refreshPageContext();
  addMessage("assistant", "Open a page and ask me about it, or use a page action above.", "Ready");
}

function wireEvents() {
  elements.settingsButton.addEventListener("click", () => chrome.runtime.openOptionsPage());
  elements.profileSelect.addEventListener("change", async () => {
    await sendMessage({ type: "SIDECHAT_SET_ACTIVE_PROFILE", profileId: elements.profileSelect.value });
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
  elements.profileSelect.replaceChildren(...profiles.map((profile) => {
    const option = document.createElement("option");
    option.value = profile.id;
    option.textContent = `${profile.name} - ${profile.model}`;
    option.selected = profile.id === state.settings.activeProfileId;
    return option;
  }));

  const isCloud = !state.activeProfile?.capabilities?.includes("local");
  elements.routeDot.className = `route-dot ${isCloud ? "cloud" : "local"}`;
  elements.routeLabel.textContent = routeText || `${state.activeProfile?.name ?? "Selected model"} active`;
  if (state.activeTab?.title) {
    elements.pageLabel.textContent = state.activeTab.title;
  }
}

async function submitPrompt(userInput, actionId) {
  if (state.isSending) return;
  const trimmed = userInput.trim();
  if (!trimmed && !actionId) return;

  state.isSending = true;
  elements.promptInput.value = "";
  addMessage("user", trimmed || actionLabel(actionId), state.pageContext?.title || "Current page");
  const assistantNode = addMessage("assistant", "", "Thinking...");

  const port = chrome.runtime.connect({ name: "sidechat-stream" });
  port.onMessage.addListener((message) => {
    if (message.type === "start") {
      assistantNode.querySelector(".message-meta").textContent = message.route;
      elements.routeLabel.textContent = message.route;
    }
    if (message.type === "chunk") {
      assistantNode.querySelector(".message-body").textContent += message.chunk;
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
