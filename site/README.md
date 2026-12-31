# Orbit Echo website

[English guide](../README.md) · [简体中文指南](../README.zh-CN.md) · [Live site](https://orbit-echo.pages.dev/)

This is the Vue 3 and Vite app behind **AI updates** and **Codex resets**. Keep the repository together. The app imports time, calendar, translation and reset helpers from [the shared library](../src/lib/).

## Run locally

Use Node.js 24. From the `site` directory, run the following commands.

```sh
npm ci
npm test
npm run build
npm run test:runtime
npm run preview
```

Open [the preview](http://127.0.0.1:4177). Rebuild after editing the app. The preview uses the bundled AI archive and reads public Codex data over the network. Service status and GitHub results may be unavailable locally. Keep real Bark addresses out of the preview.

The runtime test uses a temporary database and simulated notification requests. For browser checks, install the Chromium version required by Playwright and run `npm run qa:combined`. The root project has its own checks. Run `npm ci`, `npm test` and `npm run build` from the repository root to check the original client and collector.

## Where the data comes from

- **AI updates** combines a curated archive with articles from a separate publisher. A new installation needs its own publisher for live articles. The daily brief groups entries by date for browsing on the web. It has no Bark subscription.
- **Models** uses [dated benchmark results](src/explore/models.mjs). Costs reflect the evaluation settings. [Status and GitHub](server/explore.mjs) use official service pages and GitHub Search. A saved repository list carries its snapshot date.
- **Codex resets** uses public posts and completion evidence. The [reset clock](src/codex/reset-clock.mjs), calendar and Bark service share [observation checks](../backend/reset-observations.mjs). The service checks fresh measurements even when the page is closed. [How to read the timestamps](../docs/MINUTE_DISCOVERY.en.md)
- **Sharing** generates PNGs in the browser. QR codes open the public AI or Codex section. **Copy text** includes a public link.

## Preferences and alerts

Language, time zone, theme, provider order and bookmarks stay in the current browser. A temporary copy of the Codex feed can keep the page readable during an outage. Check the sync label before relying on a displayed time.

AI and Codex have separate [Bark subscriptions](../docs/BARK_SETUP.en.md). Device keys are encrypted. AI uses a first-party cookie for management. Codex stores its management token in this browser. Unsubscribing removes the address for that section.

Public reads and subscription management use separate routes. For an independent deployment, configure the public origin, service bindings and encrypted storage for your own services. Keep secrets outside the repository and retain the encryption keys for existing subscriptions.

[Liquid Glass](https://github.com/bilalgursen/liquid-glass) is distributed under the included MIT license. The build includes [third-party notices](https://orbit-echo.pages.dev/licenses.txt).
