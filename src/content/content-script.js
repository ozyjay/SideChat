(async () => {
  if (globalThis.__SIDECHAT_CONTENT_SCRIPT_READY__) return;
  globalThis.__SIDECHAT_CONTENT_SCRIPT_READY__ = true;

  const { extractPageContextFromDocument } = await import(chrome.runtime.getURL("src/shared/pageContext.mjs"));

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "SIDECHAT_GET_PAGE_CONTEXT") return false;

    try {
      const context = extractPageContextFromDocument(document, {
        maxChars: message.maxChars
      });
      sendResponse({ ok: true, context });
    } catch (error) {
      sendResponse({ ok: false, error: error.message });
    }

    return true;
  });
})();
