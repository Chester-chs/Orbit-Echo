import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { barkRequest, enqueueBark, flushBark, initBark } from '../server/bark.mjs';

const env = { BARK_CIPHER_SECRET: 'ab'.repeat(32) };
const origin = 'https://example.test';
const start = Date.parse('2026-01-01T12:00:00Z');
const key = 'sample_Device-01';
const prefs = { orgs: ['openai'], categories: ['model', 'feature'], lang: 'zh' };
const english = { ...prefs, lang: 'en' };
const event = {
  id: 'e1', org: 'openai', category: 'model', date: '2026-01-01',
  url: 'https://openai.com/index/example/', title: { zh: '新模型', en: 'New model' },
  summary: { zh: '模型简介', en: 'Model summary' },
};
const accepted = () => Response.json({ code: 200 });

function setup(t) {
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const alarms = [], calls = [];
  const storage = {
    sql: { exec(sql, ...args) {
      const rows = db.prepare(sql).all(...args);
      return { toArray: () => rows };
    } },
    transactionSync(fn) {
      db.exec('BEGIN');
      try {
        const value = fn();
        db.exec('COMMIT');
        return value;
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    async setAlarm(time) { alarms.push(time); },
  };
  initBark(storage);
  const mock = async (url, options) => {
    calls.push({ url, ...options, payload: options.body && JSON.parse(options.body) });
    return accepted();
  };
  async function request(method, path, input, cookie, opts = {}) {
    const headers = new Headers({
      'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': '192.0.2.1',
      ...opts.headers,
    });
    if (cookie) headers.set('Cookie', cookie);
    const body = opts.raw ?? JSON.stringify(input);
    const req = new Request(origin + '/api/bark' + path, { method, headers, body });
    const res = await barkRequest(req, storage, opts.env ?? env, opts.fetcher ?? mock);
    return {
      status: res.status, data: await res.json(), headers: res.headers,
      cookie: res.headers.get('set-cookie')?.split(';')[0],
    };
  }
  const bind = (address = key, settings = prefs, opts) =>
    request('POST', '/bind', { address, prefs: settings }, undefined, opts);
  const read = cookie => request('GET', '', undefined, cookie);
  const pushTest = (cookie, opts) => request('POST', '/test', {}, cookie, opts);
  const enqueue = (id, attrs = {}) => storage.transactionSync(() =>
    enqueueBark(storage, { ...event, id, ...attrs }));
  const flush = (fetcher = mock) => flushBark(storage, env, fetcher);
  return { storage, db, calls, alarms, request, bind, read, pushTest, enqueue, flush };
}
function error(result, status, code) {
  assert.equal(result.status, status);
  assert.deepEqual(result.data, { error: code });
}

test('Gemini requests reach only explicitly opted-in visitors with the right categories',async t=>{
  const {bind,read,request,enqueue,flush,calls}=setup(t)
  const legacy=await bind('previous-device',{...prefs,orgs:['openai','claude','deepseek']})
  const guest=await bind('gemini-subscriber',{orgs:['gemini'],categories:['model'],lang:'en'})
  assert.equal(guest.status,200)
  assert.deepEqual((await read(legacy.cookie)).data.prefs.orgs,['openai','claude','deepseek'])
  const google={org:'gemini',url:'https://aistudio.google.com/docs/changelog#12-11-2026'}
  assert.equal(enqueue('first',google),1)
  assert.equal(enqueue('same-source-other-type',{...google,category:'feature'}),0)
  assert.equal(enqueue('first',google),0)
  await flush()
  const pushes=calls.filter(c=>c.url.endsWith('/push'))
  assert.equal(pushes.length,1)
  assert.equal(pushes[0].payload.device_key,'gemini-subscriber')
  assert.equal(pushes[0].payload.url,google.url)
  assert.equal((await request('PATCH','',{prefs},guest.cookie)).status,200)
  assert.equal(enqueue('after-opt-out',google),0)
})

test('cross-institute research is opt-in only; product subscriptions are unaffected',async t=>{
  const {bind,request,enqueue,flush,calls}=setup(t)
  await bind('legacy-visitor',prefs)
  const science={orgs:[],categories:['science'],lang:'zh'}
  const b=await bind('science-visitor',science)
  assert.equal(b.status,200)
  const item={org:'deepmind',category:'science',url:'https://deepmind.google/blog/discovery/'}
  assert.equal(enqueue('observation',item),1)
  assert.equal(enqueue('standard',{org:'gemini',category:'model'}),0)
  await flush()
  const pushes=calls.filter(c=>c.url.endsWith('/push'))
  assert.equal(pushes.length,1)
  assert.equal(pushes[0].payload.device_key,'science-visitor')
  assert.equal(enqueue('pending',item),1)
  assert.equal((await request('PATCH','',{prefs},b.cookie)).status,200)
  await flush()
  assert.equal(calls.filter(c=>c.url.endsWith('/push')).length,1)
})

test('binding stores only sealed addresses, issues an isolated cookie and rotates access', async t => {
  const { db, storage, calls, bind, request, read, pushTest } = setup(t);
  assert.deepEqual((await read()).data, { bound: false });
  const result = await bind('https://api.day.app/' + key + '/ignore?url=https://example.org');
  assert.equal(result.status, 200);
  assert.deepEqual(result.data, { bound: true, prefs, testAvailableAt: null });
  assert.match(result.headers.get('cache-control'), /no-store/);
  assert.match(result.headers.get('set-cookie'), /^__Host-nova-bark=[a-f0-9]{64}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=31536000$/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.day.app/register/' + key);
  assert.equal(calls[0].redirect, 'manual');
  assert.equal(calls[0].body, undefined);
  const stored = JSON.stringify(['bark_devices', 'bark_rates'].map(name =>
    db.prepare('SELECT * FROM ' + name).all()));
  for (const sensitive of [key, '192.0.2.1', result.cookie.split('=')[1], env.BARK_CIPHER_SECRET]) {
    assert.ok(!stored.includes(sensitive));
  }
  initBark(storage);
  assert.deepEqual((await read('other=a; ' + result.cookie)).data, result.data);
  assert.deepEqual((await read(result.cookie + '; ' + result.cookie)).data, { bound: false });
  const second = await bind(key, english);
  assert.notEqual(second.cookie, result.cookie);
  assert.deepEqual((await read(result.cookie)).data, { bound: false });
  error(await request('PATCH', '', { prefs }, result.cookie), 401, 'session_expired');
  error(await request('DELETE', '', {}, result.cookie), 401, 'session_expired');
  error(await pushTest(result.cookie), 401, 'session_expired');
  assert.deepEqual((await read(second.cookie)).data.prefs, english);
  const deleted = await request('DELETE', '', {}, second.cookie);
  assert.deepEqual(deleted.data, { bound: false });
  assert.match(deleted.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM bark_devices').get().n, 0);
});

test('strict paths, same-origin JSON, size limits, allowlisted addresses and preferences', async t => {
  const { request, bind, calls } = setup(t);
  error(await request('GET', '/test'), 405, 'method_not_allowed');
  error(await request('GET', '/other'), 404, 'not_found');
  error(await request('GET', '', undefined, undefined, { env: {} }), 503, 'unavailable');
  for (const Origin of ['', 'null', origin + '.invalid']) {
    error(await bind(key, prefs, { headers: { Origin } }), 403, 'origin_denied');
  }
  error(await bind(key, prefs, { headers: { 'Content-Type': 'application/jsonp' } }), 400, 'invalid_input');
  error(await bind(key, prefs, { headers: { 'Content-Length': '5000' } }), 413, 'request_too_large');
  error(await bind(key, prefs, { raw: '中'.repeat(1400) }), 413, 'request_too_large');
  error(await bind(key, prefs, { raw: new Uint8Array([255]) }), 400, 'invalid_input');
  error(await request('POST', '/test', { body: 'custom' }), 400, 'invalid_input');
  error(await request('POST', '/bind', { address: key, prefs, url: 'x' }), 400, 'invalid_input');
  for (const address of ['short', '', 99, 'http://api.day.app/' + key, 'https://api.day.app@evil.test/' + key,
    'https://api.day.app.evil.test/' + key, 'https://api.day.app:123/' + key, 'https://api.day.app/../' + key,
    'https://api.day.app/' + key + '%2Fother', key + '/path']) {
    error(await bind(address), 400, 'invalid_device');
  }
  for (const invalid of [null, {}, { ...prefs, categories: [] }, { ...prefs, orgs: ['openai', 'openai'] },
    { ...prefs, lang: 'other' }, { ...prefs, orgs: ['other'] }, { ...prefs, url: 'custom' }]) {
    error(await bind(key, invalid), 400, 'invalid_preferences');
  }
  assert.equal(calls.length, 0);
});

test('untrusted provider failures are redacted and valid-shaped bind attempts are rate limited', async t => {
  const { bind, calls } = setup(t);
  error(await bind(key, prefs, { fetcher: async () => Response.json({ code: 400, message: key }) }), 400, 'invalid_device');
  error(await bind(key, prefs, { fetcher: async () => { throw Error(key); } }), 503, 'provider_unavailable');
  error(await bind(key, prefs, { fetcher: async () => Response.redirect('https://evil.test') }), 503, 'provider_unavailable');
  for (let i = 0; i < 3; i++) assert.equal((await bind()).status, 200);
  error(await bind(), 429, 'rate_limited');
  error(await bind(key, prefs, { headers: { 'CF-Connecting-IP': '192.0.2.2' } }), 429, 'rate_limited');
  assert.equal(calls.length, 3);
  t.mock.timers.tick(3600000);
  assert.equal((await bind()).status, 200);
});

test('simultaneous registrations respect the 30-device ceiling even at the last slot', async t => {
  const { db, bind } = setup(t);
  const results = await Promise.all(Array.from({ length: 31 }, (_, i) =>
    bind(key + i, prefs, { headers: { 'CF-Connecting-IP': '192.0.2.' + (i + 1) } })));
  assert.equal(results.filter(r => r.status === 200).length, 30);
  error(results.find(r => r.status !== 200), 503, 'capacity_reached');
  const existing = results.findIndex(r => r.status === 200);
  assert.equal((await bind(key + existing)).status, 200);
  assert.equal(db.prepare('SELECT count(*) AS n FROM bark_devices').get().n, 30);
});

test('old registration response cannot restore a deleted subscription', async t => {
  const { bind, request, db } = setup(t);
  const { cookie } = await bind();
  const started = Promise.withResolvers(), resume = Promise.withResolvers();
  const pending = bind(key, prefs, { fetcher: () => { started.resolve(); return resume.promise; } });
  await started.promise;
  assert.equal((await request('DELETE', '', {}, cookie)).status, 200);
  resume.resolve(accepted());
  error(await pending, 401, 'session_expired');
  assert.equal(db.prepare('SELECT count(*) AS n FROM bark_devices').get().n, 0);
});

test('even an unbound-device verification cannot outlive a newer bind followed by deletion', async t => {
  const { bind, request, db } = setup(t);
  const started = Promise.withResolvers(), resume = Promise.withResolvers();
  const pending = bind(key, prefs, { fetcher: () => { started.resolve(); return resume.promise; } });
  await started.promise;
  const current = await bind(key, english);
  assert.equal((await request('DELETE', '', {}, current.cookie)).status, 200);
  resume.resolve(accepted());
  error(await pending, 401, 'session_expired');
  assert.equal(db.prepare('SELECT count(*) AS n FROM bark_devices').get().n, 0);
});

test('a swapped ciphertext cannot leak to another device or stall the rest of a batch', async t => {
  const { db, bind, pushTest, enqueue, flush, calls } = setup(t);
  const a = await bind();
  await bind(key + 'B', english);
  const [first, second] = db.prepare('SELECT device,sealed FROM bark_devices ORDER BY rowid').all();
  db.prepare('UPDATE bark_devices SET sealed=? WHERE device=?').run(second.sealed, first.device);
  error(await pushTest(a.cookie), 503, 'unavailable');
  assert.equal(enqueue('news'), 2);
  await flush();
  assert.equal(calls.length, 3);
  assert.equal(calls[2].payload.device_key, key + 'B');
  assert.equal(calls[2].payload.body, event.summary.en);
  assert.equal(db.prepare('SELECT count(*) AS n FROM bark_jobs').get().n, 0);
});

test('first detection, preference changes, tenant isolation and concurrent alarm idempotency', async t => {
  const { bind, request, enqueue, flush, calls } = setup(t);
  assert.equal(enqueue('old'), 0);
  const { cookie } = await bind();
  await bind(key + 'B', { ...prefs, orgs: ['claude'] });
  assert.equal(enqueue('old'), 0);
  assert.equal(enqueue('historical', { createdAt: new Date(start - 1).toISOString() }), 0);
  assert.equal(enqueue('wrong-category', { category: 'project' }), 0);
  assert.equal(enqueue('remove-me', { category: 'feature' }), 1);
  assert.equal(enqueue('openai'), 1);
  assert.equal(enqueue('openai'), 0);
  assert.equal(enqueue('claude', { org: 'claude' }), 1);
  const changed = await request('PATCH', '', { prefs: { ...english, categories: ['model'] } }, cookie);
  assert.equal(changed.data.prefs.lang, 'en');
  await Promise.all([flush(), flush()]);
  await flush();
  assert.equal(calls.length, 4);
  const pushes = calls.slice(2);
  assert.ok(pushes.every(c => c.url === 'https://api.day.app/push' && c.redirect === 'manual' && c.method === 'POST'));
  assert.equal(pushes.find(c => c.payload.device_key === key).payload.body, event.summary.en);
  assert.equal(pushes.find(c => c.payload.device_key === key + 'B').payload.body, event.summary.zh);
  assert.ok(pushes.every(c => c.payload.url === event.url));
});

test('fixed self-test, concurrent cooldown, quota persistence and next UTC day', async t => {
  const { bind, request, calls, read, pushTest, enqueue, flush, alarms } = setup(t);
  const { cookie } = await bind();
  const pair = await Promise.all([pushTest(cookie), pushTest(cookie)]);
  assert.deepEqual(pair.find(x => x.status === 200).data, { ok: true });
  error(pair.find(x => x.status === 429), 429, 'test_cooldown');
  assert.equal(calls[1].payload.title, 'Nova Echo · 推送测试');
  assert.equal(calls[1].payload.url, undefined);
  assert.equal((await read(cookie)).data.testAvailableAt, new Date(start + 600000).toISOString());
  await request('DELETE', '', {}, cookie);
  const again = await bind();
  error(await pushTest(again.cookie), 429, 'test_cooldown');
  for (let i = 0; i < 20; i++) enqueue('news-' + i);
  for (let i = 0; i < 4; i++) await flush();
  assert.equal(calls.filter(c => c.payload).length, 20);
  assert.equal(alarms[0], start + 1000);
  assert.equal(alarms.at(-1), start + 12 * 3600000);
  t.mock.timers.tick(600000);
  error(await pushTest(again.cookie), 429, 'daily_limit');
  assert.equal((await read(again.cookie)).data.testAvailableAt, null);
  t.mock.timers.tick(12 * 3600000);
  await flush();
  assert.equal(calls.filter(c => c.payload).length, 21);
  assert.deepEqual((await pushTest(again.cookie)).data, { ok: true });
});

test('retry explicit provider overload twice, never replay an ambiguous delivery', async t => {
  const { bind, enqueue, flush, alarms } = setup(t);
  await bind();
  enqueue('retry-me');
  let attempts = 0;
  const ids = [];
  const retry = async (_url, options) => {
    ids.push(JSON.parse(options.body).id);
    return ++attempts === 1 ? Response.json({ code: 429 }) : new Response('', { status: 503 });
  };
  await flush(retry);
  assert.equal(alarms.at(-1), start + 60000);
  await flush(retry);
  assert.equal(attempts, 1);
  t.mock.timers.tick(60000);
  await flush(retry);
  assert.equal(alarms.at(-1), start + 180000);
  t.mock.timers.tick(120000);
  await flush(retry);
  enqueue('timeout');
  await flush(async () => { attempts++; throw Error('timeout'); });
  t.mock.timers.tick(999999);
  await flush(retry);
  assert.equal(attempts, 4);
  assert.equal(ids.length, 3);
  assert.match(ids[0], /^[a-f0-9]{32}$/);
  assert.equal(new Set(ids).size, 1);
  assert.equal(enqueue('retry-me'), 0);
});

test('unsubscribe during dispatch cancels pending jobs and prevents a delayed retry', async t => {
  const { bind, enqueue, flush, request, db } = setup(t);
  const { cookie } = await bind();
  enqueue('sending');
  const started = Promise.withResolvers(), resume = Promise.withResolvers();
  const pending = flush(() => { started.resolve(); return resume.promise; });
  await started.promise;
  enqueue('waiting');
  assert.equal((await request('DELETE', '', {}, cookie)).status, 200);
  await bind();
  resume.resolve(new Response('', { status: 503 }));
  await pending;
  assert.equal(db.prepare('SELECT count(*) AS n FROM bark_jobs').get().n, 0);
});
