export const PAGE_ACTIONS = Object.freeze([
  {
    id: "summarize",
    label: "Summarise",
    prompt: "Summarise the current page in concise bullets. Include the main claim, supporting details, and any caveats."
  },
  {
    id: "explain",
    label: "Explain",
    prompt: "Explain the selected text or page section in plain language. Define jargon and preserve important nuance."
  },
  {
    id: "extract",
    label: "Extract",
    prompt: "Extract key facts, entities, dates, numbers, links, and action items from the current page."
  },
  {
    id: "rewrite",
    label: "Rewrite",
    prompt: "Rewrite the selected text to be clearer, tighter, and more useful. Keep the original meaning."
  },
  {
    id: "compare",
    label: "Compare",
    prompt: "Compare the page's claims against the user's question. Separate supported facts from uncertain or missing evidence."
  },
  {
    id: "notes",
    label: "Notes",
    prompt: "Turn the current page into structured notes with headings, bullets, and follow-up questions."
  }
]);

export function getPageAction(actionId) {
  return PAGE_ACTIONS.find((action) => action.id === actionId) ?? null;
}

export function buildConversationMessages({ userInput = "", pageContext = null, actionId = "", selectedText = "" }) {
  const action = getPageAction(actionId);
  const contextText = formatPageContext(pageContext, selectedText);
  const instruction = action?.prompt ?? "Answer the user's question using the provided page context when it is relevant.";
  const userParts = [instruction];

  if (contextText) {
    userParts.push(contextText);
  }

  if (userInput.trim()) {
    userParts.push(`User request:\n${userInput.trim()}`);
  }

  return [
    {
      role: "system",
      content: "You are SideChat, a precise browser copilot. Use Australian English spelling and grammar. Be concise, cite page details when useful, and say when the page context is insufficient."
    },
    {
      role: "user",
      content: userParts.join("\n\n")
    }
  ];
}

export function describeContextRoute({ pageContext = null, selectedText = "", profile = null }) {
  const sent = [];
  if (pageContext?.text) sent.push("page context");
  if (pageContext?.selection || selectedText) sent.push("selected text");
  if (sent.length === 0) sent.push("manual input");

  const provider = profile?.name ?? "selected model";
  return `${sent.join(" + ")} to ${provider}`;
}

function formatPageContext(pageContext, selectedText) {
  if (!pageContext) return "";
  const parts = [
    `Page title: ${pageContext.title || "Untitled"}`,
    `Page URL: ${pageContext.url || "Unknown"}`
  ];

  if (pageContext.description) parts.push(`Description: ${pageContext.description}`);
  const selection = selectedText || pageContext.selection;
  if (selection) parts.push(`Selected text:\n${selection}`);
  if (pageContext.text) parts.push(`Page text:\n${pageContext.text}`);

  return parts.join("\n\n");
}
