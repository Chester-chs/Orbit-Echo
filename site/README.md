# Orbit Echo · Combined site

This Vue 3 / Vite build is the main public interface. It also imports the reset parser, time helpers and translations from the repository's `src/lib`. Keep those modules with this folder.

## Local checks

Run `npm ci`, `npm test`, `npm run build` and `npm run test:runtime` inside `site` with Node.js 24. The Worker test uses a temporary SQLite database and a simulated notification provider. `npm run preview` starts a local server on port 4177. For browser checks install the Chromium version matching Playwright, then use `npm run qa:combined`. This check reads the two public Codex endpoints and does not submit device data.

## Public data boundaries

- The main page contains AI updates. `#codex` switches to Codex. The calendar, saved items, research filter and provider links keep their previous addresses.
- The web Worker reads only the public Codex feed and forecast archive. Browser credentials, request parameters and upstream cookies are never forwarded. The site does not provide a Codex subscription proxy. The external Codex alert button opens the original website.
- On Cloudflare, the site uses a dedicated [HTTP service binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/http/) for these two reads. The adapter builds requests from a fixed path map and forwards no cookies, user headers or query strings. The Codex service is unchanged.
- AI announcements arrive via the existing private service binding. A separate installation starts with the curated archive and needs its own upstream publisher for live AI updates. The three files under `monitor/` are public URL and history definitions only.
- The production Worker retains its existing service name and SQLite Durable Object. The Bark service requires a dedicated 32-byte secret encoded as 64 hexadecimal characters, supplied through Cloudflare Secrets as `BARK_CIPHER_SECRET`. Never commit a real secret or overwrite an existing key when updating a deployment.
- Time zone, theme, language, provider order and bookmarks are local preferences. A temporary snapshot of public Codex results can be used during a connection failure. The page labels stale data and withholds expired forecasts.

[Liquid Glass](https://github.com/bilalgursen/liquid-glass) is distributed under the included MIT license. The site provides third-party notices at `/licenses.txt`.
