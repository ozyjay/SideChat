import { DEFAULT_SETTINGS, mergeSettings } from "../shared/settings.mjs";

const SETTINGS_KEY = "sidechat.settings";
const elements = {
  profiles: document.querySelector("#profiles"),
  template: document.querySelector("#profileTemplate"),
  addProfileButton: document.querySelector("#addProfileButton"),
  saveButton: document.querySelector("#saveButton"),
  activeProfile: document.querySelector("#activeProfile"),
  contextMaxChars: document.querySelector("#contextMaxChars"),
  temperature: document.querySelector("#temperature"),
  usePageContext: document.querySelector("#usePageContext"),
  excludedSites: document.querySelector("#excludedSites"),
  localOnlySites: document.querySelector("#localOnlySites")
};

let settings = mergeSettings(DEFAULT_SETTINGS);
const modelCatalog = {};

document.addEventListener("DOMContentLoaded", init);

async function init() {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  settings = mergeSettings(stored[SETTINGS_KEY] ?? DEFAULT_SETTINGS);
  render();
  elements.addProfileButton.addEventListener("click", addProfile);
  elements.saveButton.addEventListener("click", save);
}

function render() {
  elements.contextMaxChars.value = settings.contextMaxChars;
  elements.temperature.value = settings.temperature;
  elements.usePageContext.checked = settings.usePageContext;
  elements.excludedSites.value = settings.excludedSites.join("\n");
  elements.localOnlySites.value = settings.localOnlySites.join("\n");

  renderActiveProfileSelect();
  elements.profiles.replaceChildren(...settings.profiles.map(renderProfile));
}

function renderActiveProfileSelect() {
  elements.activeProfile.replaceChildren(...settings.profiles.map((profile) => {
    const option = document.createElement("option");
    option.value = profile.id;
    option.textContent = `${profile.name} - ${profile.model}`;
    option.selected = profile.id === settings.activeProfileId;
    return option;
  }));
}

function renderProfile(profile) {
  const node = elements.template.content.firstElementChild.cloneNode(true);
  node.dataset.profileId = profile.id;

  for (const input of node.querySelectorAll("[data-field]")) {
    const field = input.dataset.field;
    if (input.type === "checkbox") {
      input.checked = Boolean(profile[field]);
    } else {
      input.value = profile[field] ?? "";
    }
    input.addEventListener("input", () => updateProfileFromDom(node));
  }

  const modelInput = node.querySelector("[data-field='model']");
  const modelOptions = node.querySelector("[data-role='modelOptions']");
  modelInput.setAttribute("list", `models-${profile.id}`);
  modelOptions.id = `models-${profile.id}`;
  renderModelOptions(node, profile.id);

  node.querySelector("[data-action='test']").addEventListener("click", () => testProfile(node));
  return node;
}

function updateProfileFromDom(node) {
  const profile = settings.profiles.find((item) => item.id === node.dataset.profileId);
  if (!profile) return;

  for (const input of node.querySelectorAll("[data-field]")) {
    const field = input.dataset.field;
    if (input.type === "checkbox") {
      profile[field] = input.checked;
    } else if (input.type === "number") {
      profile[field] = Number(input.value);
    } else {
      profile[field] = input.value;
    }
  }

  profile.capabilities = profile.type === "openai-compatible"
    ? ["chat", "stream", "local"]
    : ["chat", "stream", "cloud"];
  renderActiveProfileSelect();
}

function addProfile() {
  const id = `profile-${Date.now()}`;
  settings.profiles.push({
    id,
    name: "New provider",
    type: "openai-compatible",
    baseUrl: "http://localhost:1234/v1",
    apiKey: "",
    model: "local-model",
    contextLimit: 8192,
    capabilities: ["chat", "stream", "local"],
    defaultUseCases: [],
    pinned: false
  });
  render();
}

async function testProfile(node) {
  updateProfileFromDom(node);
  const status = node.querySelector("[data-role='status']");
  const profile = settings.profiles.find((item) => item.id === node.dataset.profileId);
  status.className = "status";
  status.textContent = "Testing connection...";

  try {
    const response = await chrome.runtime.sendMessage({ type: "SIDECHAT_TEST_PROFILE", profile });
    if (!response?.ok) throw new Error(response?.error ?? "Connection failed.");
    modelCatalog[profile.id] = response.result.models ?? [];
    renderModelOptions(node, profile.id);
    const count = modelCatalog[profile.id].length;
    status.textContent = `Connected. ${count} model${count === 1 ? "" : "s"} found.`;
  } catch (error) {
    status.className = "status error";
    status.textContent = error.message;
  }
}

function renderModelOptions(node, profileId) {
  const options = node.querySelector("[data-role='modelOptions']");
  const models = modelCatalog[profileId] ?? [];
  options.replaceChildren(...models.map((model) => {
    const option = document.createElement("option");
    option.value = model.id;
    option.label = model.name ?? model.id;
    return option;
  }));
}

async function save() {
  settings.activeProfileId = elements.activeProfile.value;
  settings.contextMaxChars = Number(elements.contextMaxChars.value);
  settings.temperature = Number(elements.temperature.value);
  settings.usePageContext = elements.usePageContext.checked;
  settings.excludedSites = splitLines(elements.excludedSites.value);
  settings.localOnlySites = splitLines(elements.localOnlySites.value);
  settings = mergeSettings(settings);
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
  elements.saveButton.textContent = "Saved";
  setTimeout(() => {
    elements.saveButton.textContent = "Save";
  }, 1200);
}

function splitLines(value) {
  return String(value)
    .split(/\n|,/)
    .map((line) => line.trim())
    .filter(Boolean);
}
