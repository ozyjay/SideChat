import test from "node:test";
import assert from "node:assert/strict";

import {
  createProviderAdapter,
  normaliseBaseUrl,
  buildOpenAICompatibleChatRequest
} from "../src/shared/providers.mjs";

test("normalises provider base URLs without duplicating slashes", () => {
  assert.equal(normaliseBaseUrl("http://localhost:11434/"), "http://localhost:11434");
  assert.equal(normaliseBaseUrl(" https://api.openai.com/v1 "), "https://api.openai.com/v1");
});

test("builds an OpenAI-compatible chat request with bearer auth and model options", () => {
  const request = buildOpenAICompatibleChatRequest({
    baseUrl: "http://localhost:1234/v1/",
    apiKey: "local-key",
    model: "qwen2.5:7b",
    messages: [{ role: "user", content: "Summarize this" }],
    stream: true,
    temperature: 0.2
  });

  assert.equal(request.url, "http://localhost:1234/v1/chat/completions");
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.headers.Authorization, "Bearer local-key");
  assert.equal(JSON.parse(request.init.body).model, "qwen2.5:7b");
  assert.equal(JSON.parse(request.init.body).stream, true);
  assert.equal(JSON.parse(request.init.body).temperature, 0.2);
});

test("creates adapters for local OpenAI-compatible and cloud OpenAI profiles", async () => {
  const local = createProviderAdapter({ type: "openai-compatible", baseUrl: "http://localhost:11434/v1" });
  const cloud = createProviderAdapter({ type: "openai", apiKey: "sk-test" });

  assert.equal(local.kind, "openai-compatible");
  assert.equal(cloud.kind, "openai");
  assert.equal(typeof local.chat, "function");
  assert.equal(typeof cloud.validateConnection, "function");
});

test("explains Ollama 403 responses from browser extension origins", async () => {
  const adapter = createProviderAdapter({
    name: "Ollama local",
    type: "openai-compatible",
    baseUrl: "http://localhost:11434/v1",
    apiKey: "ollama",
    model: "gemma4:e4b"
  }, {
    fetchImpl: async () => new Response("", { status: 403, statusText: "Forbidden" })
  });

  const stream = adapter.stream([{ role: "user", content: "hi" }]);

  await assert.rejects(
    () => stream.next(),
    /Set OLLAMA_ORIGINS=chrome-extension:\/\/\*/
  );
});
