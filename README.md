# Orbit Echo

**English** | [简体中文](README.zh-CN.md)

**[AI updates](https://nova-echo.chqua75.workers.dev/) · [Codex resets](https://nova-echo.chqua75.workers.dev/#codex)**

Orbit Echo brings the Nova Echo release feed and the Codex Echo reset tracker into one bilingual interface. Switch sections in the top bar without losing your filters.

- **AI updates** covers OpenAI, Claude, DeepSeek and Gemini, significant research and model availability. Search the archive, browse the calendar, reorder providers and save releases in your browser. OpenAI mathematics manuscripts awaiting review are labeled.
- **Codex resets** shows reset plans, observations and confirmations, a calendar, forecast history, time conversion and searchable Tibo posts. Forecasts are third-party estimates. Public records cannot determine your personal quota.
- **Notifications** keep their existing settings. AI subscriptions are managed on Orbit Echo. The Codex alert button opens the [existing Codex Echo site](https://pulse-radar.chesterchs.chatgpt.site/). Switching sections does not create a subscription.

## Run locally

Use Node.js 24. Run these commands from the repository root.

```sh
npm ci --prefix site
npm test --prefix site
npm run build --prefix site
npm run preview --prefix site
```

Open [the local preview](http://127.0.0.1:4177). It serves the curated AI archive and reads the public Codex feed. Preview mode does not accept Bark addresses. The production publisher and its credentials are separate from this repository.

## Project map

- [Combined website](site/README.md) includes the Vue interface, read-only Codex routes, the AI feed and subscription service.
- [Original Codex modules](src/lib/) implement reset interpretation, time zones and source normalization. The original client, collector and tests are retained. Run `npm ci`, `npm test` and `npm run build` for that project.
- [Codex tracking](docs/MINUTE_DISCOVERY.en.md) · [Bark setup](docs/BARK_SETUP.en.md) · [Optional GitHub notifier](docs/GITHUB_BARK.en.md)

Independent project. Sources include [codex-reset.com](https://codex-reset.com/) and [AIPlanWatch](https://codex-reset.aiplanwatch.com/). All provider names and marks are used for identification. [License](LICENSE).
