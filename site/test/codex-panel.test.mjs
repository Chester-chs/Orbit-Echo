import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeFeed} from '../../src/lib/domain.mjs'
import {resetOverview, monthGrid} from '../../src/lib/calendar.mjs'
import {latestResetInfo} from '../../src/lib/latest-reset.mjs'
import {getResetPlanState} from '../../src/lib/reset-plan.mjs'
import {createWebMonitor} from '../../src/lib/web-alerts.mjs'
import {
  createCodexLoader, collectPosts, currentForecast, effectiveMode, filterPosts, indexPosts,
  loadForecastArchive, resetRecords, clockParts, wallInstants
} from '../src/codex/codex-data.mjs'

const now = Date.parse('2026-07-01T01:00:00Z')
const offset = minutes => new Date(now + minutes * 60_000).toISOString()
const post = (id, original, extra = {}) => ({
  id: String(id), url: 'https://x.com/thsottiaux/status/' + id,
  category: 'reset', resetType:'automatic', original, textStatus:'verified',
  postedAt:offset(-120), ...extra
})
const forecast = {
  id:'watch:1', kind:'source-watch', probability:65, windowText:'within 24h', basis:'Public estimate',
  sourceUrl:'https://x.com/thsottiaux/status/1', publishedAt:offset(-60),
  validUntil:offset(180), checkedAt:offset(-2), sourceFreshUntil:offset(28)
}
const reply = data => ({ok:true, json:async () => data})

test('only public same-origin reads without credentials, with a safe fallback on failure', async () => {
  let call = 0
  const requests = []
  const load = createCodexLoader(async (path, options) => {
    requests.push({path,options})
    call++
    if (call === 1) return reply({resets:[post(1,'Archived post',{postedAt:new Date(Date.now()-60_000).toISOString()})]})
    if (call === 2) return {ok:false}
    if (call === 3) return reply({resets:[post(2,'Demo')],status:'demo'})
    throw new Error('offline')
  }, {getItem(){throw Error()},setItem(){throw Error()}})
  const fresh = await load()
  assert.equal(fresh.mode,'live')
  assert.equal(fresh.feed.records.length,1)
  for (let i=0;i<3;i++) {
    const cached = await load()
    assert.equal(cached.mode,'cached')
    assert.equal(cached.feed.records[0].id,'1')
  }
  await loadForecastArchive(async (path,options) => {
    requests.push({path,options})
    return reply({forecasts:[]})
  },now)
  assert.equal(requests[0].path,'/api/codex/feed')
  assert.equal(requests.at(-1).path,'/api/codex/forecasts')
  for (const {options} of requests) {
    assert.equal(options.credentials,'omit')
    assert.equal(options.method,'GET')
    assert.equal(options.mode,'same-origin')
    assert.equal(options.redirect,'error')
  }
  const offline = await createCodexLoader(async () => ({ok:false}))()
  assert.equal(offline.mode,'unavailable')
  assert.deepEqual(collectPosts(offline.feed),[])
})

test('a future plan gets a separate marker and never counts as a completed reset', () => {
  const prior = post(1,'Previous post',{resetAt:offset(-117),resetTypes:['automatic','banked']})
  const plan = post(2,'We will reset in 2 hours.',{postedAt:offset(-30)})
  const hidden = post(3,'Other post',{visibilityOnly:true})
  const feed = normalizeFeed({resets:[prior,plan,hidden],posts:[plan]},now)
  const posts = collectPosts(feed)
  const history = resetOverview(resetRecords(feed),'UTC',now)
  assert.equal(history.total,1)
  assert.equal(history.mixed,1)
  assert.equal(history.automatic,1)
  assert.equal(history.banked,1)
  assert.equal(latestResetInfo(history.records,posts,null,now).basis,'actual')
  const state = getResetPlanState(posts,now)
  assert.equal(state.phase,'scheduled')
  assert.equal(state.remainingMs,90*60_000)
  const grid = monthGrid('2026-07',history,'2026-07-01',state,'UTC')
  assert.equal(grid.total,0)
  assert.equal(grid.cells.find(c => c?.planned).key,'2026-07-01')
  assert.equal(getResetPlanState(posts,now+91*60_000).phase,'awaiting')
  const completion = post(4,'Reset complete.',{postedAt:offset(-1)})
  const done = normalizeFeed({resets:[prior,completion],posts:[plan,completion]},now)
  assert.equal(getResetPlanState(collectPosts(done),now).phase,'completed')
})

test('post search covers translations, local dates, type and original text', () => {
  const reset = post(1,'Example message',{translation:'假设公告'})
  const other = post(2,'General update',{category:'post'})
  const signal = post(3,'Possible news',{category:'forecast'})
  const bad = post(4,'Never shown',{url:'javascript:alert(1)'})
  const feed = normalizeFeed({resets:[reset,bad],posts:[reset,other,signal,bad]},now)
  const posts = collectPosts(feed)
  assert.equal(posts.length,3)
  const index = indexPosts(posts,'Asia/Shanghai')
  assert.equal(filterPosts(index,'reset',' 假设公告 ')[0].id,'1')
  assert.equal(filterPosts(index,'post','GENERAL')[0].id,'2')
  assert.equal(filterPosts(index,'forecastSignal','')[0].id,'3')
  assert.equal(filterPosts(index,'all','2026/07/01').length,3)
  assert.equal(filterPosts(indexPosts(posts,'UTC'),'all','2026-07-01').length,0)
})

test('archived estimates remain readable after expiry but never pass live freshness gates', async () => {
  const snapshot = {mode:'live',feed:{forecast,lastPolledAt:offset(-10)}}
  assert.equal(currentForecast(snapshot,now),forecast)
  assert.equal(currentForecast({...snapshot,mode:'cached'},now),null)
  assert.equal(effectiveMode(snapshot,now+21*60_000),'stale')
  assert.equal(currentForecast(snapshot,now+21*60_000),null)
  const past = {...forecast,validUntil:offset(-3),sourceFreshUntil:undefined,checkedAt:undefined}
  const rows = [past, {...past,probability:101}, {...past,sourceUrl:'https://x.com.evil.test/a/status/1'},
    {...past,sourceUrl:'javascript:alert(1)'}, {...past,publishedAt:offset(310)}, null]
  assert.deepEqual(await loadForecastArchive(async () => reply({forecasts:rows}),now),[past])
  await assert.rejects(() => loadForecastArchive(async () => reply({})))
})

test('time conversion preserves fixed PST and distinguishes skipped or repeated hours', () => {
  assert.equal(clockParts(now,'PST').time,'17:00')
  assert.equal(clockParts(now,'America/Los_Angeles').time,'18:00')
  assert.equal(clockParts(now,'Europe/London').time,'02:00')
  assert.equal(clockParts(now,'Asia/Shanghai').time,'09:00')
  assert.deepEqual(wallInstants('2026-03-29','01:30','Europe/London'),[])
  const times = wallInstants('2026-10-25','01:30','Europe/London')
  assert.equal(times.length,2)
  assert.equal(times[1]-times[0],3600000)
  assert.deepEqual(wallInstants('2026-02-30','00:00','UTC'),[])
})

test('page monitor starts quietly, suppresses cached messages and deduplicates live alerts', () => {
  const monitor = createWebMonitor()
  const options = {threshold:60,forecastAlerts:true,resetAlerts:true}
  const before = normalizeFeed({resets:[post(1,'Prior')]},now)
  const after = normalizeFeed({resets:[post(1,'Prior'),post(2,'New announcement')],forecast},now)
  assert.deepEqual(monitor.check(before,options,'live',now),[])
  assert.deepEqual(monitor.check(after,options,'cached',now),[])
  assert.deepEqual(monitor.check(after,options,'live',now).map(n=>n.kind),['reset','forecast'])
  assert.deepEqual(monitor.check(after,options,'live',now),[])
})
