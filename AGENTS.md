# SideChat Agent Notes

## Project Shape

SideChat is a Chrome Manifest V3 extension. It provides a side panel chat UI that can use local OpenAI-compatible providers such as Ollama, LM Studio, and llama.cpp servers, plus cloud OpenAI/OpenRouter profiles.

Key paths:

- `manifest.json` declares the MV3 extension, side panel, content script, host permissions, and background service worker.
- `src/sidepanel/sidepanel.js` owns the side panel UI state, model picker, page-context refresh, and streaming chat port.
- `src/background/service-worker.js` handles Chrome runtime messages, page context routing, settings persistence, and streaming provider calls.
- `src/shared/providers.mjs` contains OpenAI-compatible provider adapters, model discovery/status, request construction, and SSE parsing.
- `src/shared/settings.mjs` defines defaults, settings merge behavior, local/cloud profile helpers, and routing rules.
- `src/shared/actions.mjs` builds model messages and user-facing route descriptions.
- `src/content/content-script.js` reads page context through `src/shared/pageContext.mjs`.
- `tests/*.test.mjs` use Node's built-in test runner.

## Important Behaviors

- Streaming chat uses `chrome.runtime.connect({ name: "sidechat-stream" })` from the side panel into the MV3 background service worker.
- Local model cold starts can take long enough for Chrome to terminate an idle MV3 service worker. Keep the worker alive only while an active stream is in progress; do not make the worker permanently persistent.
- The UI should never silently leave a blank assistant response. If a port disconnects before `done` or `error`, show an interrupted-request message.
- Ollama model status is read through `/api/ps`, derived from the configured `/v1` base URL.
- Ollama embedding models should be filtered out of chat model discovery.
- Provider stream parsing must handle OpenAI-compatible SSE, including a final `data:` event without a trailing newline.
- Avoid storing volatile runtime state only in service worker globals; MV3 workers can be restarted.

## Development Commands

Run the main test suite:

```powershell
node --test
```

Run full verification:

```powershell
npm run verify
```

The `verify` script runs `node --test` and `node scripts/verify-extension.mjs`.

## Chrome Loading

To test manually:

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Load this repository as an unpacked extension.
4. Open the SideChat side panel through the extension action.

For Ollama browser-extension access, start Ollama with extension origins allowed if needed:

```powershell
$env:OLLAMA_ORIGINS="chrome-extension://*"
ollama serve
```

## Coding Guidelines

- Keep code dependency-free unless there is a clear reason to add a package.
- Prefer small, focused fixes that match the current module boundaries.
- Use `apply_patch` for manual edits.
- Use `rg` / `rg --files` for searches when available.
- Do not revert unrelated user changes in the working tree.
- Add tests for provider parsing, settings behavior, model selection, and page-context extraction when changing those paths.
- For UI changes, keep the side panel compact and operational; avoid landing-page or marketing-style layouts.

