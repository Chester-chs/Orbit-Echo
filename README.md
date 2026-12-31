# Orbit Echo

**English** | [简体中文](README.zh-CN.md)

**Website: [https://orbit-echo.pages.dev](https://orbit-echo.pages.dev/)**

[AI updates](https://orbit-echo.pages.dev/) · [Codex resets](https://orbit-echo.pages.dev/#codex) · [Set up Bark on iPhone](docs/BARK_SETUP.en.md)

Follow AI releases and check when a Codex reset is due. Open either page on your phone or computer. No sign-in is required. Use **中 / EN** in the top bar to switch languages.

![Orbit Echo showing the Codex reset clock and calendar on desktop](docs/images/desktop-en.png)

## When is the next Codex reset?

Choose your time zone to see a live countdown to the announced time. Reaching zero alone never confirms a reset. With no upcoming plan, the clock counts up from the last recorded reset, observation or confirmation if one is available.

<img src="docs/images/mobile-en.png" alt="Codex reset clock and calendar on a phone" width="280" align="right">

- Select a day in the calendar to see its posts, observed resets and announced times side by side.
- Open the timeline, charts or heatmap to compare **when a post appeared** with **when a source observed a reset**. Search Tibo’s posts to read the original. [How to read reset times](docs/MINUTE_DISCOVERY.en.md)
- Under **Alerts**, enable Bark for plans and completions. Pick a reminder **10, 15, 30 or 60 minutes** before the target, or turn it off. If Tibo replies with the minutes left, you get one reminder right away. Confirmed early completion cancels pending reminders. For offers of reset credits, **Codex cards** and **Claude cards** each have a separate switch. Both are off by default.
- Bark works with the browser closed. **Accepted by Bark** confirms the request reached the service. Check your phone for delivery. **Page alerts** require the page to keep running.

The site no longer displays or sends Codex forecasts. Check your own account for quota and card eligibility.

<br clear="right">

## What changed in AI?

![Orbit Echo showing the latest AI releases, calendar and tools on desktop](docs/images/ai-en.png)

- Browse articles about OpenAI, Claude, DeepSeek, Gemini and AI research by date or keyword. Save them in this browser, or select **Official source** for the latest details.
- Open **Daily brief** and pick a date or step through past editions. The brief is web-only. **Subscribe** manages separate Bark alerts for individual updates.
- Open **Models** to compare dated benchmark snapshots. **Status** links to official service reports. **GitHub** ranks AI repositories created in the last 30 days by total stars.

Select **Share** on an article, brief, reset overview or post to save a PNG. Its QR code opens the corresponding Orbit Echo section.

## Local preview

With Node.js 24, run these commands from the repository root.

```sh
npm ci --prefix site
npm test --prefix site
npm run build --prefix site
npm run preview --prefix site
```

[Open the preview](http://127.0.0.1:4177). It uses the bundled AI archive and public Codex data. Bark registration is disabled. [Development notes](site/README.md)

Orbit Echo is an independent project. Public sources can lag or miss events. [MIT license](LICENSE).
