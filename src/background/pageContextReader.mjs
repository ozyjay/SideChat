const CONTENT_SCRIPT_FILE = "src/content/content-script.js";
const RECEIVING_END_MISSING = /receiving end does not exist|could not establish connection/i;

export async function readPageContextFromTab({ chromeApi, tab, settings, isExcluded }) {
  if (!tab?.id || !tab.url) return null;
  if (!settings.usePageContext || isExcluded(settings, tab.url)) return null;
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

  try {
    return await requestPageContext(chromeApi, tab.id, settings.contextMaxChars);
  } catch (error) {
    if (!isReceivingEndMissing(error)) throw error;
    await chromeApi.scripting.executeScript({
      target: { tabId: tab.id },
      files: [CONTENT_SCRIPT_FILE]
    });
    return await requestPageContext(chromeApi, tab.id, settings.contextMaxChars);
  }
}

async function requestPageContext(chromeApi, tabId, maxChars) {
  const response = await chromeApi.tabs.sendMessage(tabId, {
    type: "SIDECHAT_GET_PAGE_CONTEXT",
    maxChars
  });

  if (!response?.ok) {
    throw new Error(response?.error ?? "Could not read the active page.");
  }

  return response.context;
}

function isReceivingEndMissing(error) {
  return RECEIVING_END_MISSING.test(error?.message ?? "");
}
