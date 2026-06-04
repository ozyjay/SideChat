export function normaliseBaseUrl(baseUrl) {
  return String(baseUrl ?? "").trim().replace(/\/+$/, "");
}

export function createProviderAdapter(profile, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
  if (!fetchImpl) {
    throw new Error("Fetch is not available in this runtime.");
  }

  const resolved = resolveProfile(profile);
  const adapter = {
    kind: resolved.type,
    profile: resolved,
    async listModels() {
      return listOpenAICompatibleModels(resolved, fetchImpl);
    },
    async validateConnection() {
      const models = await listOpenAICompatibleModels(resolved, fetchImpl);
      return { ok: true, models };
    },
    async getModelStatus() {
      return getOpenAICompatibleModelStatus(resolved, fetchImpl);
    },
    async chat(messages, options = {}) {
      return chatOpenAICompatible(resolved, messages, options, fetchImpl);
    },
    async *stream(messages, options = {}) {
      yield* streamOpenAICompatible(resolved, messages, options, fetchImpl);
    }
  };

  return adapter;
}

export function buildOpenAICompatibleChatRequest({ baseUrl, apiKey, model, messages, stream = false, temperature = 0.2 }) {
  const headers = {
    "Content-Type": "application/json"
  };

  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  return {
    url: `${normaliseBaseUrl(baseUrl)}/chat/completions`,
    init: {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        messages,
        stream,
        temperature
      })
    }
  };
}

async function listOpenAICompatibleModels(profile, fetchImpl) {
  const response = await fetchImpl(`${profile.baseUrl}/models`, {
    method: "GET",
    headers: authHeaders(profile)
  });
  await assertOk(response, `Could not list models for ${profile.name}`, profile);
  const data = await response.json();
  const models = Array.isArray(data.data)
    ? data.data.map((model) => ({ id: model.id, name: model.id }))
    : [];

  return isOllamaProfile(profile)
    ? models.filter((model) => !isEmbeddingModel(model.id))
    : models;
}

async function getOpenAICompatibleModelStatus(profile, fetchImpl) {
  if (!isOllamaProfile(profile)) {
    return {
      supported: false,
      loaded: false,
      model: profile.model,
      loadedModels: []
    };
  }

  const response = await fetchImpl(`${ollamaApiBaseUrl(profile)}/api/ps`, {
    method: "GET"
  });
  await assertOk(response, `Could not read model status for ${profile.name}`, profile);
  const data = await response.json();
  const loadedModels = Array.isArray(data.models)
    ? data.models.map(normaliseOllamaRunningModel).filter(Boolean)
    : [];
  const active = loadedModels.find((model) => model.id === profile.model);

  return {
    supported: true,
    loaded: Boolean(active),
    model: profile.model,
    active,
    loadedModels
  };
}

function normaliseOllamaRunningModel(model) {
  const id = String(model?.model ?? model?.name ?? "").trim();
  if (!id) return null;
  return {
    id,
    name: String(model?.name ?? id),
    expiresAt: model?.expires_at ?? "",
    sizeVram: Number.isFinite(model?.size_vram) ? model.size_vram : 0,
    parameterSize: String(model?.details?.parameter_size ?? ""),
    quantization: String(model?.details?.quantization_level ?? "")
  };
}

function ollamaApiBaseUrl(profile) {
  return normaliseBaseUrl(profile.baseUrl).replace(/\/v1$/i, "");
}

async function chatOpenAICompatible(profile, messages, options, fetchImpl) {
  const request = buildOpenAICompatibleChatRequest({
    baseUrl: profile.baseUrl,
    apiKey: profile.apiKey,
    model: options.model ?? profile.model,
    messages,
    stream: false,
    temperature: options.temperature
  });
  request.init.headers = { ...request.init.headers, ...extraHeaders(profile) };
  const response = await fetchImpl(request.url, request.init);
  await assertOk(response, `${profile.name} request failed`, profile);
  const data = await response.json();
  return data.choices?.[0]?.message?.content ?? "";
}

async function* streamOpenAICompatible(profile, messages, options, fetchImpl) {
  const request = buildOpenAICompatibleChatRequest({
    baseUrl: profile.baseUrl,
    apiKey: profile.apiKey,
    model: options.model ?? profile.model,
    messages,
    stream: true,
    temperature: options.temperature
  });
  request.init.headers = { ...request.init.headers, ...extraHeaders(profile) };
  const response = await fetchImpl(request.url, request.init);
  await assertOk(response, `${profile.name} stream failed`, profile);

  if (!response.body?.getReader) {
    yield await response.text();
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const unhandledEvents = [];
  let emittedText = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const chunk = parseSseLine(line, unhandledEvents);
      if (chunk) {
        emittedText = true;
        yield chunk;
      }
    }
  }

  buffer += decoder.decode();
  const chunk = parseSseLine(buffer, unhandledEvents);
  if (chunk) {
    emittedText = true;
    yield chunk;
  }

  if (!emittedText && unhandledEvents.length) {
    throw new Error(`Model stream ended without readable text. Last provider event: ${unhandledEvents.at(-1)}`);
  }
}

function resolveProfile(profile) {
  const type = profile?.type === "openai" ? "openai" : profile?.type === "openrouter" ? "openrouter" : "openai-compatible";
  const defaults = {
    openai: "https://api.openai.com/v1",
    openrouter: "https://openrouter.ai/api/v1",
    "openai-compatible": "http://localhost:11434/v1"
  };
  const baseUrl = normaliseBaseUrl(profile?.baseUrl || defaults[type]);

  return {
    ...profile,
    type,
    baseUrl,
    apiKey: profile?.apiKey ?? "",
    model: profile?.model ?? "gpt-4.1-mini",
    name: profile?.name ?? "Model"
  };
}

function authHeaders(profile) {
  return profile.apiKey
    ? { Authorization: `Bearer ${profile.apiKey}`, ...extraHeaders(profile) }
    : extraHeaders(profile);
}

function extraHeaders(profile) {
  if (profile.type !== "openrouter") return {};
  return {
    "HTTP-Referer": "chrome-extension://sidechat",
    "X-Title": "SideChat"
  };
}

async function assertOk(response, message, profile) {
  if (response.ok) return;
  const body = await response.text().catch(() => "");
  const detail = `${response.status} ${response.statusText || ""} ${body}`.trim();
  throw new Error(`${message}: ${detail}${providerHint(profile, response)}`);
}

function providerHint(profile, response) {
  if (response.status !== 403 || !isOllamaProfile(profile)) return "";
  return " Set OLLAMA_ORIGINS=chrome-extension://* before starting Ollama, or allow this extension's specific chrome-extension:// origin.";
}

function isOllamaProfile(profile) {
  const name = String(profile?.name ?? "").toLowerCase();
  const baseUrl = String(profile?.baseUrl ?? "").toLowerCase();
  return name.includes("ollama") || baseUrl.includes("localhost:11434") || baseUrl.includes("127.0.0.1:11434");
}

function isEmbeddingModel(modelId) {
  const id = String(modelId ?? "").toLowerCase();
  return id.includes("embed") || id.includes("embedding");
}

function parseSseLine(line, unhandledEvents = []) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("data:")) return "";
  const data = trimmed.slice(5).trim();
  if (!data || data === "[DONE]") return "";
  let json;
  try {
    json = JSON.parse(data);
  } catch {
    if (data.startsWith("{")) throw new Error(`Could not parse model stream event: ${data.slice(0, 500)}`);
    unhandledEvents.push(data.slice(0, 500));
    return "";
  }

  if (json.error) {
    const message = typeof json.error === "string"
      ? json.error
      : json.error.message ?? JSON.stringify(json.error);
    throw new Error(message);
  }

  const choice = json.choices?.[0];
  const content = choice?.delta?.content
    ?? choice?.delta?.reasoning_content
    ?? choice?.delta?.reasoning
    ?? choice?.delta?.thinking
    ?? choice?.message?.content
    ?? choice?.message?.reasoning_content
    ?? choice?.message?.reasoning
    ?? choice?.message?.thinking
    ?? choice?.text
    ?? json.message?.content
    ?? json.message?.reasoning_content
    ?? json.message?.reasoning
    ?? json.message?.thinking
    ?? json.response
    ?? "";

  if (content) return content;
  if (!choice?.finish_reason) unhandledEvents.push(data.slice(0, 500));
  return "";
}
