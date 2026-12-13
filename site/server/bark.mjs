const BASE = '/api/bark';
const COOKIE = '__Host-nova-bark';
const DAY = 86400000, HOUR = 3600000, COOLDOWN = 600000;
const CAPACITY = 30, DAILY = 20, BATCH = 5, MAX_BYTES = 4096;
const ORGS = ['openai', 'claude', 'deepseek', 'gemini'];
const CATEGORIES = ['model', 'feature', 'access', 'project','science'];
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const bytes = str => Uint8Array.from(str.match(/../g), b => parseInt(b, 16));
const random = length => crypto.getRandomValues(new Uint8Array(length));
const first = (sql, query, ...args) => sql.exec(query, ...args).toArray()[0];

export function initBark({ sql }) {
  sql.exec(`CREATE TABLE IF NOT EXISTS bark_devices (
    device TEXT PRIMARY KEY, sealed TEXT NOT NULL, session TEXT UNIQUE NOT NULL,
    expires INTEGER NOT NULL, since INTEGER NOT NULL, prefs TEXT NOT NULL)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS bark_rates (
    bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL)`);
  sql.exec('CREATE INDEX IF NOT EXISTS bark_expiry ON bark_rates(expires)');
  // Only public event IDs survive dispatch. A duplicate import cannot notify later subscribers.
  sql.exec('CREATE TABLE IF NOT EXISTS bark_seen (id TEXT PRIMARY KEY)');
  sql.exec(`CREATE TABLE IF NOT EXISTS bark_jobs (
    device TEXT NOT NULL, event TEXT NOT NULL, payload TEXT NOT NULL,
    due INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (device, event))`);
  sql.exec('CREATE INDEX IF NOT EXISTS bark_due ON bark_jobs(due)');
}

class BarkError extends Error {
  constructor(code, status) { super(code); this.status = status; }
}
function fail(code, status = 400) { throw new BarkError(code, status); }
function reply(data, status = 200, cookie) {
  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
  if (cookie !== undefined) {
    headers['Set-Cookie'] = `${COOKIE}=${cookie}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${cookie ? 31536000 : 0}`;
  }
  return Response.json(data, { status, headers });
}

function exact(obj, keys) {
  return obj !== null && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
}
function preferences(prefs) {
  const valid = (list, options) => Array.isArray(list) && list.length > 0 &&
    list.length <= options.length && new Set(list).size === list.length &&
    list.every(item => options.includes(item));
  const justScience=Array.isArray(prefs?.orgs)&&prefs.orgs.length===0&&prefs.categories?.length===1&&prefs.categories[0]==='science';
  if (!exact(prefs, ['orgs', 'categories', 'lang']) || (!justScience&&!valid(prefs.orgs, ORGS)) ||
      !valid(prefs.categories, CATEGORIES) || !['zh', 'en'].includes(prefs.lang)) {
    fail('invalid_preferences');
  }
  return prefs;
}
function deviceKey(address) {
  if (typeof address !== 'string' || address.length > 512) fail('invalid_device');
  const value = address.trim();
  if (/^[A-Za-z0-9_-]{8,200}$/.test(value)) return value;
  const match = value.match(/^https:\/\/api\.day\.app\/([A-Za-z0-9_-]{8,200})(?:[/?#].*)?$/i);
  if (!match) fail('invalid_device');
  return match[1];
}
async function readInput(request) {
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(request.headers.get('content-type') || '')) {
    fail('invalid_input');
  }
  if (Number(request.headers.get('content-length')) > MAX_BYTES) fail('request_too_large', 413);
  const reader = request.body?.getReader();
  if (!reader) fail('invalid_input');
  const data = new Uint8Array(MAX_BYTES);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.byteLength > MAX_BYTES) {
        void reader.cancel().catch(() => {});
        fail('request_too_large', 413);
      }
      data.set(value, size);
      size += value.byteLength;
    }
    return JSON.parse(decoder.decode(data.subarray(0, size)));
  } catch (error) {
    if (error instanceof BarkError) throw error;
    fail('invalid_input');
  } finally { reader.releaseLock(); }
}

async function rootKey(env) {
  const secret = env?.BARK_CIPHER_SECRET;
  if (typeof secret !== 'string' || !/^[0-9a-f]{64}$/.test(secret)) fail('unavailable', 503);
  return crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}
async function fingerprint(root, purpose, value) {
  return hex(await crypto.subtle.sign('HMAC', root, encoder.encode(`nova-v1:${purpose}:${value}`)));
}
async function cipherKey(root) {
  const key = await fingerprint(root, 'aes-gcm', 'device');
  return crypto.subtle.importKey('raw', bytes(key), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
// Authenticate the device fingerprint as well, so swapped database rows fail closed.
async function seal(root, device, key) {
  const iv = random(12);
  const options = { name: 'AES-GCM', iv, additionalData: encoder.encode(device) };
  return hex(iv) + hex(await crypto.subtle.encrypt(options, await cipherKey(root), encoder.encode(key)));
}
async function unseal(root, row) {
  const data = bytes(row.sealed);
  const options = { name: 'AES-GCM', iv: data.slice(0, 12), additionalData: encoder.encode(row.device) };
  return decoder.decode(await crypto.subtle.decrypt(options, await cipherKey(root), data.slice(12)));
}
async function sessionHash(request, root) {
  const matches = (request.headers.get('cookie') || '').split(';')
    .map(s => s.trim()).filter(s => s.startsWith(COOKIE + '='));
  const token = matches.length === 1 && matches[0].slice(COOKIE.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? fingerprint(root, 'session', token) : null;
}
function current(sql, session) {
  return session && first(sql, 'SELECT * FROM bark_devices WHERE session=? AND expires>?', session, Date.now());
}
function status(sql, row) {
  if (!row) return { bound: false };
  const test = first(sql, 'SELECT expires FROM bark_rates WHERE bucket=? AND expires>?', 'test:' + row.device, Date.now());
  return { bound: true, prefs: JSON.parse(row.prefs), testAvailableAt: test ? new Date(test.expires).toISOString() : null };
}

function take(sql, bucket, limit, expires, now) {
  return first(sql, `INSERT INTO bark_rates(bucket,hits,expires) VALUES(?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN expires<=? THEN 1 ELSE hits+1 END,
      expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END
    WHERE expires<=? OR hits<? RETURNING hits,expires`, bucket, expires, now, now, now, limit);
}
function midnight(now) { return now - now % DAY + DAY; }
function reserveAttempt(sql, device, now) {
  return take(sql, 'daily:' + device, DAILY, midnight(now), now);
}

// Do not follow redirects, forward client headers, log URLs, or return provider messages.
async function provider(fetcher, key, message) {
  const options = { redirect: 'manual', signal: AbortSignal.timeout(10000) };
  if (message) Object.assign(options, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_key: key, group: 'Nova Echo', ...message }),
  });
  try {
    const path = message ? 'push' : 'register/' + key;
    const response = await fetcher('https://api.day.app/' + path, options);
    const code = response.ok ? (await response.json())?.code : response.status;
    if (response.ok && code === 200) return 'sent';
    if (code === 429 || (code >= 500 && code < 600)) return 'retry';
    if (code >= 400 && code < 500) return 'invalid';
  } catch { /* The provider may already have accepted a timed-out push. */ }
  return 'unknown';
}

async function bind(storage, root, ip, input, fetcher) {
  if (!exact(input, ['address', 'prefs'])) fail('invalid_input');
  const prefs = preferences(input.prefs);
  const key = deviceKey(input.address);
  const device = await fingerprint(root, 'device', key);
  const { sql } = storage;
  const now = Date.now();
  if (!take(sql, 'bind:ip:' + ip, 6, now + HOUR, now) ||
      !take(sql, 'bind:global', 500, midnight(now), now)) fail('rate_limited', 429);
  const bucket = 'bind:device:' + device;
  const ticket = take(sql, bucket, 6, now + HOUR, now);
  if (!ticket) fail('rate_limited', 429);
  const lookup = () => first(sql, 'SELECT session FROM bark_devices WHERE device=?', device)?.session;
  const previous = lookup();
  const result = await provider(fetcher, key);
  if (result === 'invalid') fail('invalid_device');
  if (result !== 'sent') fail('provider_unavailable', 503);
  const token = hex(random(32));
  const session = await fingerprint(root, 'session', token);
  const sealed = await seal(root, device, key);
  return storage.transactionSync(() => {
    // A delayed registration response cannot undo a newer bind or an unsubscribe.
    const latest = first(sql, 'SELECT 1 FROM bark_rates WHERE bucket=? AND hits=? AND expires=?',
      bucket, ticket.hits, ticket.expires);
    if (!latest || lookup() !== previous) fail('session_expired', 401);
    if (!previous && first(sql, 'SELECT count(*) AS n FROM bark_devices').n >= CAPACITY) {
      fail('capacity_reached', 503);
    }
    const since = Date.now();
    sql.exec('DELETE FROM bark_jobs WHERE device=?', device);
    sql.exec(`INSERT INTO bark_devices(device,sealed,session,expires,since,prefs) VALUES(?,?,?,?,?,?)
      ON CONFLICT(device) DO UPDATE SET sealed=excluded.sealed, session=excluded.session,
      expires=excluded.expires, since=excluded.since, prefs=excluded.prefs`,
      device, sealed, session, since + 365 * DAY, since, JSON.stringify(prefs));
    return reply(status(sql, { device, prefs: JSON.stringify(prefs) }), 200, token);
  });
}

function matches(prefs, event) {
  return prefs.categories.includes(event.category) && (event.category==='science'||prefs.orgs.includes(event.org));
}
async function testDevice(storage, root, row, fetcher) {
  const key = await unseal(root, row);
  const lang = storage.transactionSync(() => {
    const { sql } = storage;
    const live = current(sql, row.session);
    if (!live) fail('session_expired', 401);
    const now = Date.now();
    if (!take(sql, 'test:' + row.device, 1, now + COOLDOWN, now)) fail('test_cooldown', 429);
    if (!reserveAttempt(sql, row.device, now)) fail('daily_limit', 429);
    return JSON.parse(live.prefs).lang;
  });
  const message = lang === 'zh'
    ? { title: 'Nova Echo · 推送测试', body: '这是一条测试通知。你的设备已连接到 Nova Echo。' }
    : { title: 'Nova Echo · Push test', body: 'Your device is connected to Nova Echo.' };
  const result = await provider(fetcher, key, message);
  if (result === 'invalid') fail('invalid_device');
  if (result !== 'sent') fail('provider_unavailable', 503);
  return reply({ ok: true });
}

export async function barkRequest(request, storage, env, fetcher = fetch) {
  try {
    const { pathname, origin } = new URL(request.url);
    const { method } = request;
    const isBind = pathname === BASE + '/bind';
    const isTest = pathname === BASE + '/test';
    if (pathname !== BASE && !isBind && !isTest) fail('not_found', 404);
    if (pathname === BASE ? !['GET', 'PATCH', 'DELETE'].includes(method) : method !== 'POST') {
      fail('method_not_allowed', 405);
    }
    if (method !== 'GET' && request.headers.get('origin') !== origin) fail('origin_denied', 403);
    const { sql } = storage;
    const root = await rootKey(env);
    if (method === 'GET') return reply(status(sql, current(sql, await sessionHash(request, root))));
    const ip = await fingerprint(root, 'ip', request.headers.get('cf-connecting-ip') || 'unknown');
    const now = Date.now();
    sql.exec('DELETE FROM bark_rates WHERE expires<=?', now);
    if (!take(sql, 'writes:' + ip, 60, now + COOLDOWN, now)) fail('rate_limited', 429);
    const input = await readInput(request);
    if (isBind) return await bind(storage, root, ip, input, fetcher);
    if (!exact(input, method === 'PATCH' ? ['prefs'] : [])) fail('invalid_input');
    const row = current(sql, await sessionHash(request, root));
    if (!row) fail('session_expired', 401);
    if (isTest) return await testDevice(storage, root, row, fetcher);
    return storage.transactionSync(() => {
      if (method === 'DELETE') {
        sql.exec('DELETE FROM bark_jobs WHERE device=?', row.device);
        sql.exec('DELETE FROM bark_devices WHERE session=?', row.session);
        return reply({ bound: false }, 200, '');
      }
      const prefs = preferences(input.prefs);
      row.prefs = JSON.stringify(prefs);
      sql.exec('UPDATE bark_devices SET prefs=? WHERE session=?', row.prefs, row.session);
      sql.exec(`DELETE FROM bark_jobs WHERE device=? AND (
        (json_extract(payload,'$.category')!='science' AND json_extract(payload,'$.org') NOT IN (SELECT value FROM json_each(?,'$.orgs'))) OR
        json_extract(payload,'$.category') NOT IN (SELECT value FROM json_each(?,'$.categories')))`,
        row.device, row.prefs, row.prefs);
      return reply(status(sql, row));
    });
  } catch (error) {
    return error instanceof BarkError ? reply({ error: error.message }, error.status) : reply({ error: 'unavailable' }, 503);
  }
}

// Called inside the feed's synchronous transaction. The caller schedules the first alarm.
export function enqueueBark({ sql }, event, now = Date.now()) {
  const detected = event.createdAt == null ? now : Date.parse(event.createdAt);
  if (!Number.isFinite(detected)) return 0;
  if (!first(sql, 'INSERT OR IGNORE INTO bark_seen(id) VALUES(?) RETURNING id', event.id)) return 0;
  const payload = JSON.stringify({
    org: event.org, category: event.category, title: event.title, summary: event.summary, url: event.url,
  });
  const recipients = sql.exec('SELECT device,prefs FROM bark_devices WHERE since<=?', Math.min(detected, now)).toArray();
  let queued = 0;
  for (const row of recipients) {
    if (!matches(JSON.parse(row.prefs), event)) continue;
    sql.exec('INSERT INTO bark_jobs(device,event,payload,due) VALUES(?,?,?,?)', row.device, event.id, payload, now);
    queued++;
  }
  return queued;
}

async function dispatch(storage, root, job, fetcher) {
  const { sql } = storage;
  let key;
  try { key = await unseal(root, job); }
  catch {
    // A corrupt or swapped ciphertext must not stop other devices from receiving updates.
    sql.exec('DELETE FROM bark_jobs WHERE device=? AND event=? AND attempts=?',
      job.device, job.event, job.attempts);
    return;
  }
  const id = (await fingerprint(root, 'notification', job.event)).slice(0, 32);
  const event = JSON.parse(job.payload);
  const lang = storage.transactionSync(() => {
    const now = Date.now();
    const live = first(sql, 'SELECT prefs FROM bark_devices WHERE device=? AND session=?', job.device, job.session);
    if (!live) return;
    const prefs = JSON.parse(live.prefs);
    if (!matches(prefs, event)) return;
    // Remove before I/O. A concurrent alarm or an interrupted send cannot replay this claim.
    const claimed = first(sql, `DELETE FROM bark_jobs WHERE device=? AND event=?
      AND attempts=? AND due<=? RETURNING event`, job.device, job.event, job.attempts, now);
    if (!claimed) return;
    if (!reserveAttempt(sql, job.device, now)) {
      sql.exec('INSERT INTO bark_jobs(device,event,payload,due,attempts) VALUES(?,?,?,?,?)',
        job.device, job.event, job.payload, midnight(now), job.attempts);
      sql.exec('UPDATE bark_jobs SET due=? WHERE device=? AND due<?', midnight(now), job.device, midnight(now));
      return;
    }
    return prefs.lang;
  });
  if (!lang) return;
  const result = await provider(fetcher, key, {
    id,
    title: 'Nova Echo · ' + (event.title[lang] || event.title.zh),
    body: event.summary[lang] || event.summary.zh, url: event.url,
  });
  if (result === 'retry' && job.attempts < 2) {
    const live = first(sql, 'SELECT prefs FROM bark_devices WHERE device=? AND session=?', job.device, job.session);
    if (live && matches(JSON.parse(live.prefs), event)) {
      sql.exec('INSERT INTO bark_jobs(device,event,payload,due,attempts) VALUES(?,?,?,?,?)',
        job.device, job.event, job.payload, Date.now() + 60000 * 2 ** job.attempts, job.attempts + 1);
    }
  }
}

export async function flushBark(storage, env, fetcher = fetch) {
  const { sql } = storage;
  const root = await rootKey(env);
  sql.exec('DELETE FROM bark_rates WHERE expires<=?', Date.now());
  const jobs = sql.exec(`SELECT j.*, d.sealed, d.session FROM bark_jobs j JOIN bark_devices d ON j.device=d.device
    WHERE j.due<=? ORDER BY j.due,j.rowid LIMIT ?`, Date.now(), BATCH).toArray();
  await Promise.all(jobs.map(job => dispatch(storage, root, job, fetcher)));
  const next = first(sql, 'SELECT due FROM bark_jobs ORDER BY due LIMIT 1');
  if (next) await storage.setAlarm(Math.max(Date.now() + 1000, next.due));
}
