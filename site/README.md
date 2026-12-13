# Orbit Echo · Combined site

This Vue 3 / Vite build is the main public interface. It also imports the reset parser, time helpers and translations from the repository's `src/lib`. Keep those modules with this folder.

## Local checks

Run `npm ci`, `npm test`, `npm run build` and `npm run test:runtime` inside `site` with Node.js 24. The Worker test uses a temporary SQLite database and a simulated notification provider. `npm run preview` starts a local server on port 4177. For browser checks install the Chromium version matching Playwright, then use `npm run qa:combined`. This check reads the two public Codex endpoints and does not submit device data.

## Public data boundaries

- The main page contains AI updates. `#codex` switches to Codex. The calendar, saved items, research filter and provider links keep their previous addresses.
- The web Worker reads only the public Codex feed and forecast archive. The browser connects to the Pages origin for all APIs. Only the two exact Codex subscription paths use the CODEX service binding. They pass a separate bearer token, never AI cookies. The browser stores that token after an explicit submission. A pasted example command is parsed as text.
- On Cloudflare, the site uses a dedicated [HTTP service binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/http/) for these two reads. The adapter builds requests from a fixed path map and forwards no cookies, user headers or query strings. The Codex service allows the exact Orbit origin for subscription management.
- AI announcements arrive via the existing private service binding. A separate installation starts with the curated archive and needs its own upstream publisher for live AI updates. The three files under `monitor/` are public URL and history definitions only.
- The public Pages entry at [Orbit Echo](https://orbit-echo.pages.dev/) uses the bindings in `entry.wrangler.jsonc`. The build copies only the entry module to `build/pages/_worker.js`. The WEB service retains its original SQLite Durable Object and publisher binding. The previous Orbit hostname runs `server/moved.mjs` to forward bookmarks. For a separate deployment configure your own hostnames in the entry, redirects, frontend and subscription allowlist. Supply `BARK_CIPHER_SECRET` as a 32-byte hexadecimal secret on the WEB service only. Never commit a real secret or overwrite an existing key during deployment.
- Time zone, theme, language, provider order and bookmarks are local preferences. A temporary snapshot of public Codex results can be used during a connection failure. The page labels stale data and withholds expired forecasts.

[Liquid Glass](https://github.com/bilalgursen/liquid-glass) is distributed under the included MIT license. The site provides third-party notices at `/licenses.txt`.
