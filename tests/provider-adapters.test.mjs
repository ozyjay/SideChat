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

test("filters Ollama embedding models from chat model discovery", async () => {
  const adapter = createProviderAdapter({
    name: "Ollama local",
    type: "openai-compatible",
    baseUrl: "http://localhost:11434/v1"
  }, {
    fetchImpl: async () => new Response(JSON.stringify({
      data: [
        { id: "embeddinggemma:300m" },
        { id: "qwen2.5-coder:7b" }
      ]
    }), { status: 200 })
  });

  assert.deepEqual(await adapter.listModels(), [
    { id: "qwen2.5-coder:7b", name: "qwen2.5-coder:7b" }
  ]);
});

test("reads Ollama running model status", async () => {
  const adapter = createProviderAdapter({
    name: "Ollama local",
    type: "openai-compatible",
    baseUrl: "http://localhost:11434/v1",
    model: "qwen2.5-coder:7b"
  }, {
    fetchImpl: async (url) => {
      assert.equal(url, "http://localhost:11434/api/ps");
      return new Response(JSON.stringify({
        models: [
          {
            name: "qwen2.5-coder:7b",
            model: "qwen2.5-coder:7b",
            expires_at: "2026-06-04T02:20:04+10:00",
            size_vram: 4924207104,
            details: {
              parameter_size: "7.6B",
              quantization_level: "Q4_K_M"
            }
          }
        ]
      }), { status: 200 });
    }
  });

  const status = await adapter.getModelStatus();

  assert.equal(status.supported, true);
  assert.equal(status.loaded, true);
  assert.equal(status.active.parameterSize, "7.6B");
  assert.equal(status.active.quantization, "Q4_K_M");
});

test("streams final SSE data without requiring a trailing newline", async () => {
  const adapter = createProviderAdapter({
    name: "Ollama local",
    type: "openai-compatible",
    baseUrl: "http://localhost:11434/v1",
    apiKey: "ollama",
    model: "gemma4:e4b"
  }, {
    fetchImpl: async () => new Response(
      `data: ${JSON.stringify({ choices: [{ delta: { content: "Loaded reply" } }] })}`,
      { status: 200 }
    )
  });

  const chunks = [];
  for await (const chunk of adapter.stream([{ role: "user", content: "hi" }])) {
    chunks.push(chunk);
  }

  assert.deepEqual(chunks, ["Loaded reply"]);
});

test("streams alternate OpenAI-compatible content fields", async () => {
  const adapter = createProviderAdapter({
    name: "Local model",
    type: "openai-compatible",
    baseUrl: "http://localhost:1234/v1",
    model: "local-model"
  }, {
    fetchImpl: async () => new Response([
      `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: "Thinking" } }] })}`,
      `data: ${JSON.stringify({ choices: [{ text: " aloud" }] })}`,
      "data: [DONE]"
    ].join("\n\n"), { status: 200 })
  });

  const chunks = [];
  for await (const chunk of adapter.stream([{ role: "user", content: "hi" }])) {
    chunks.push(chunk);
  }

  assert.deepEqual(chunks, ["Thinking", " aloud"]);
});

test("surfaces provider error events from successful SSE responses", async () => {
  const adapter = createProviderAdapter({
    name: "Local model",
    type: "openai-compatible",
    baseUrl: "http://localhost:1234/v1",
    model: "local-model"
  }, {
    fetchImpl: async () => new Response(
      `data: ${JSON.stringify({ error: { message: "context window exceeded" } })}`,
      { status: 200 }
    )
  });

  const stream = adapter.stream([{ role: "user", content: "hi" }]);

  await assert.rejects(
    () => stream.next(),
    /context window exceeded/
  );
});
