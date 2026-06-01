# SideChat

SideChat is a Chrome Manifest V3 extension that adds a page-aware AI side panel for local SLMs and cloud LLMs.

## What It Does

- Opens a persistent Chrome side panel beside the current page.
- Extracts readable page context and selected text while avoiding passwords, hidden inputs, and obvious sensitive form fields.
- Connects to OpenAI-compatible local servers such as Ollama, LM Studio, and llama.cpp servers.
- Includes cloud profiles for OpenAI and OpenRouter.
- Shows the active provider/model and the kind of context being routed before responses stream back.
- Provides page actions for summarize, explain, extract, rewrite, compare, and notes.
- Supports excluded sites and local-only sites in settings.

## Load In Chrome

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Click Load unpacked.
4. Select this folder: `/Users/cpjjh/Documents/GitHubProjects/SideChat`.
5. Click the SideChat extension icon to open the side panel.

## Local Model Setup

For Ollama, start a model that exposes the OpenAI-compatible API at `http://localhost:11434/v1`, then keep the default `Ollama local` profile or change the model name in SideChat settings.

For LM Studio or llama.cpp-compatible servers, use the `LM Studio local` profile and set the base URL and model name to match your server.

## Verification

Run:

```bash
npm test
npm run verify
```
