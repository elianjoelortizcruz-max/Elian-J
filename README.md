# Elian AI

A responsive AI chat and creation interface branded for Elian.

## Features

- Draft essays, paragraphs, summaries, stories, and book chapters through a connected chat model.
- Generate images and posters through a compatible image-generation endpoint.
- Import text, Markdown, CSV, JSON, HTML, XML, and image files up to 5 MB as chat context.
- Download assistant responses as Markdown and export/import full chat-history backups as JSON.
- Keep chat history in this browser.

## Run locally

Open `index.html` directly, or serve this folder:

```powershell
py -m http.server 8080
```

Then visit `http://localhost:8080`.

## Connect a provider

Open **Elian → Personal workspace → AI connection** and enter an OpenAI-compatible API endpoint, text model, and API key. Image creation additionally requires a provider supporting `/images/generations`; set its image model in the same settings.

Without a configured provider, the app only displays a setup/demo response; it does not generate full AI writing or images by itself. Provider availability, model access, and usage costs depend on the service you configure.

## Before publishing

This is a browser-only prototype. The API key is stored in browser `localStorage` and sent directly to the configured provider, so it is not safe to distribute publicly with a shared key. Before public launch, route provider calls through a secure backend that keeps credentials server-side, and add user accounts, rate limits, privacy/data-retention controls, and appropriate abuse safeguards. Configure your provider for browser access (CORS) if testing direct calls locally.

## GitHub Pages

GitHub Pages can host the static interface (the HTML, CSS, and JavaScript files), but it cannot run a private API proxy. You can publish this folder from the repository's **Settings → Pages**. Until a protected backend is connected, leave the provider key unset on the published site; visitors will see the demo/setup response rather than real AI answers. For a personal live version, add a server-side provider proxy with sign-in before connecting it to this page.
