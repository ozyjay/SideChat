# SideChat

SideChat is a Chrome Manifest V3 extension that adds a page-aware AI side panel for local SLMs and cloud LLMs.

## What It Does

- Opens a persistent Chrome side panel beside the current page.
- Extracts readable page context and selected text while avoiding passwords, hidden inputs, and obvious sensitive form fields.
- Connects to OpenAI-compatible local servers such as Ollama, LM Studio, and llama.cpp servers.
- Includes cloud profiles for OpenAI and OpenRouter.
- Shows the active provider/model and the kind of context being routed before responses stream back.
- Keeps common settings available inside the side panel through the three-dot toggle.
- Provides page actions for summarise, explain, extract, rewrite, compare, and notes.
- Supports excluded sites and local-only sites in settings.

## Load In Chrome

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Click Load unpacked.
4. Select the repository folder containing `manifest.json`.
5. Click the SideChat extension icon to open the side panel.

## Local Model Setup

For Ollama, expose the OpenAI-compatible API at `http://localhost:11434/v1`, then keep the default `Ollama local` profile. The side panel discovers locally installed Ollama models and lists them in the Model dropdown; choosing one persists it on the Ollama profile. In settings, use Test on the Ollama profile to populate model suggestions in the Model field.

If Ollama returns `403 Forbidden` from SideChat while command-line requests work, allow browser extension origins before starting Ollama:

```bash
OLLAMA_ORIGINS=chrome-extension://* ollama serve
```

For LM Studio or llama.cpp-compatible servers, use the `LM Studio local` profile and set the base URL and model name to match your server.

## Verification

Run:

```bash
npm test
npm run verify
```
