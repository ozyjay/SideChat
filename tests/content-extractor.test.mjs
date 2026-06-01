import test from "node:test";
import assert from "node:assert/strict";

import { extractPageContextFromDocument } from "../src/shared/pageContext.mjs";

test("extracts readable page content and metadata", () => {
  const documentLike = makeDocument({
    title: "Research Note",
    url: "https://example.test/article",
    meta: { description: "A useful explainer" },
    selection: "selected claim",
    body: [
      paragraph("First paragraph with enough text to include."),
      paragraph("Second paragraph with another useful sentence."),
      heading("Deep dive")
    ]
  });

  const context = extractPageContextFromDocument(documentLike);

  assert.equal(context.title, "Research Note");
  assert.equal(context.url, "https://example.test/article");
  assert.equal(context.description, "A useful explainer");
  assert.equal(context.selection, "selected claim");
  assert.match(context.text, /First paragraph/);
  assert.match(context.text, /Deep dive/);
});

test("does not extract passwords hidden inputs or sensitive form values", () => {
  const documentLike = makeDocument({
    body: [
      paragraph("Visible text that should be sent to a model."),
      input("password", "hunter2"),
      input("hidden", "csrf-token"),
      input("text", "public search query"),
      textarea("draft comment")
    ]
  });

  const context = extractPageContextFromDocument(documentLike);

  assert.match(context.text, /Visible text/);
  assert.match(context.text, /public search query/);
  assert.match(context.text, /draft comment/);
  assert.doesNotMatch(context.text, /hunter2/);
  assert.doesNotMatch(context.text, /csrf-token/);
});

test("limits extracted context to the configured character budget", () => {
  const documentLike = makeDocument({
    body: [paragraph("a".repeat(500)), paragraph("b".repeat(500))]
  });

  const context = extractPageContextFromDocument(documentLike, { maxChars: 120 });

  assert.equal(context.text.length, 120);
});

function makeDocument({ title = "", url = "https://example.test/", meta = {}, selection = "", body = [] }) {
  return {
    title,
    location: { href: url, hostname: new URL(url).hostname },
    body: {
      querySelectorAll: () => body
    },
    querySelector(selector) {
      const descriptionSelector = 'meta[name="description"]';
      if (selector === descriptionSelector && meta.description) {
        return { getAttribute: () => meta.description };
      }
      return null;
    },
    getSelection() {
      return { toString: () => selection };
    }
  };
}

function paragraph(text) {
  return node("P", text);
}

function heading(text) {
  return node("H2", text);
}

function input(type, value) {
  return node("INPUT", "", { type, value });
}

function textarea(value) {
  return node("TEXTAREA", "", { value });
}

function node(tagName, innerText, extra = {}) {
  return {
    tagName,
    innerText,
    textContent: innerText,
    value: extra.value ?? "",
    type: extra.type ?? "",
    ariaHidden: false,
    hidden: false,
    getAttribute(name) {
      if (name === "aria-hidden") return this.ariaHidden ? "true" : null;
      return null;
    },
    closest() {
      return null;
    }
  };
}
