const DEFAULT_MAX_CHARS = 16000;
const READABLE_SELECTOR = [
  "article",
  "main",
  "section",
  "h1",
  "h2",
  "h3",
  "p",
  "li",
  "blockquote",
  "pre",
  "code",
  "td",
  "th",
  "caption",
  "input",
  "textarea"
].join(",");

const SAFE_INPUT_TYPES = new Set(["", "text", "search", "url", "email"]);
const SENSITIVE_HINTS = /password|passcode|secret|token|key|otp|2fa|mfa|credit|card|cvv|ssn|pin/i;

export function extractPageContextFromDocument(documentLike, options = {}) {
  const maxChars = Number.isFinite(options.maxChars) ? options.maxChars : DEFAULT_MAX_CHARS;
  const selection = cleanText(documentLike.getSelection?.().toString?.() ?? "");
  const description = cleanText(
    documentLike.querySelector?.('meta[name="description"]')?.getAttribute?.("content") ?? ""
  );
  const nodes = Array.from(documentLike.body?.querySelectorAll?.(READABLE_SELECTOR) ?? []);
  const lines = [];
  const seen = new Set();

  for (const node of nodes) {
    if (shouldSkipNode(node)) continue;
    const text = cleanText(extractNodeText(node));
    if (!text || text.length < 2 || seen.has(text)) continue;
    seen.add(text);
    lines.push(text);
    if (lines.join("\n").length >= maxChars) break;
  }

  return {
    source: "page",
    title: cleanText(documentLike.title ?? ""),
    url: documentLike.location?.href ?? "",
    hostname: documentLike.location?.hostname ?? "",
    description,
    selection,
    text: lines.join("\n").slice(0, maxChars),
    extractedAt: new Date().toISOString()
  };
}

export function cleanText(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractNodeText(node) {
  const tag = String(node.tagName ?? "").toUpperCase();
  if (tag === "INPUT") {
    const type = String(node.type ?? "").toLowerCase();
    if (!SAFE_INPUT_TYPES.has(type) || nodeLooksSensitive(node)) return "";
    return node.value ?? "";
  }
  if (tag === "TEXTAREA") {
    if (nodeLooksSensitive(node)) return "";
    return node.value ?? "";
  }
  return node.innerText ?? node.textContent ?? "";
}

function shouldSkipNode(node) {
  if (!node) return true;
  if (node.hidden || node.getAttribute?.("aria-hidden") === "true") return true;
  if (node.closest?.("script, style, noscript, template, [hidden], [aria-hidden='true']")) return true;
  return false;
}

function nodeLooksSensitive(node) {
  const values = [
    node.name,
    node.id,
    node.autocomplete,
    node.placeholder,
    node.getAttribute?.("aria-label"),
    node.getAttribute?.("data-testid")
  ];
  return values.some((value) => SENSITIVE_HINTS.test(String(value ?? "")));
}
