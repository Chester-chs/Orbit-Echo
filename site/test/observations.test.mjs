import test from 'node:test'
import assert from 'node:assert/strict'
import {selectObservations, getObservations, linkObservations} from '../server/observations.mjs'
import {publicSummary} from '../server/public-cache.mjs'
import {respond} from '../server/router.mjs'
import {createCodexLoader, collectPosts} from '../src/codex/codex-data.mjs'
import {historyStats, resetHistory, dayEvents} from '../src/codex/history.mjs'
import {resolveResetTimeline, resetClock} from '../src/codex/reset-clock.mjs'
import {normalizeFeed} from '../../src/lib/domain.mjs'

const id='2136995950824673692', now=Date.parse('2026-12-28T21:00:00Z')
const event={id,type:'reset',scope:'global',confirmed:true,banked_grant:false,
 source:'operator-observed',preview:false,observation_result:'reset_observed',
 observed_at:'2026-12-28T00:02:32.000Z',url:'https://x.com/thsottiaux/status/'+id,
 announced_at:'2026-12-27T01:21:52.000Z',other:'private'}
const expected=[{id,observedAt:event.observed_at}]
const upstream=()=>Response.json({resets:[],posts:[],status:'live'})
test('only real observation timestamps with exact public IDs are projected, earliest per event',()=>{
 for(const invalid of [{preview:true},{type:'plan'},{confirmed:false},{source:'live'},{banked_grant:true},{scope:'team'},
  {id:Number(id)},{url:event.url+'?unsafe=1'},{url:event.url+'1'},{url:'https://example.org/'+id},
  {observation_result:'unknown'},{observed_at:'2026-02-30T00:00:00Z'},{observed_at:'2026-12-29T00:00:00Z'},
  {observed_at:null},{observed_at:event.observed_at.slice(0,19)}]){
  assert.deepEqual(selectObservations([{...event,...invalid}],now),[],JSON.stringify(invalid))
 }
 assert.deepEqual(selectObservations([{...event,observed_at:'2026-12-28T01:00:00Z'},event,event],now),expected)
})
test('timeline reads are bounded, redirect-free, fixed and separate from session and notification APIs',async()=>{
 const data=await getObservations(async (url,options)=>{
  assert.equal(url,'https://codex-reset.com/api/timeline')
  assert.equal(options.method,'GET')
  assert.equal(options.redirect,'manual')
  assert.deepEqual(Object.keys(options.headers).sort(),['Accept','User-Agent'])
  return Response.json({events:[event]})
 },now)
 assert.deepEqual(data.observations,expected)
 for(const bad of [Response.redirect('https://example.org'),new Response('html'),Response.json({events:[]}),
  Response.json({events:[event]},{headers:{'content-length':'9999999'}}),
  Response.json({events:[event],extra:'a'.repeat(800000)})])await assert.rejects(getObservations(async()=>bad,now))
 const request=new Request('https://orbit-echo.pages.dev/api/codex/feed')
 const ok=await respond(request,{},null,upstream,()=>data)
 const body=await ok.json()
 assert.deepEqual(body.observations,expected)
 assert.ok(!JSON.stringify(body).includes('private'))
 const partial=await respond(request,{},null,upstream,async()=>{throw Error('offline')})
 assert.equal((await partial.json()).status,'live')
 let calls=0
 for(const req of [new Request(request.url+'?untrusted=x'),new Request(request.url,{method:'POST'}),new Request(request.url,{method:'HEAD'})]){
   await respond(req,{},null,upstream,()=>{calls++})
 }
 assert.equal(calls,0)
})
test('public chart updates reuse the shared cached response and never lose live values after cache errors',async()=>{
 let cached,calls=0,job
 const ctx={waitUntil:promise=>{job=promise}}
 const cache={match:async()=>cached?.clone(),put:async(_,r)=>{cached=r}}
 const load=()=>Promise.resolve({v:++calls})
 const read=ms=>publicSummary('observations',load,600,ctx,cache,now+ms)
 assert.deepEqual(await read(0),{v:1})
 assert.deepEqual(await read(590000),{v:1})
 assert.equal(calls,1)
 assert.deepEqual(await read(610000),{v:1})
 await job
 assert.deepEqual(await read(620000),{v:2})
 assert.deepEqual(await read(90000000),{v:3})
 const broken={match(){throw Error()},put(){throw Error()}}
 assert.deepEqual(await publicSummary('observations',load,600,ctx,broken,now),{v:4})
})
test('offline and partial feed refreshes keep chart data but never treat it as live completion',async()=>{
 const storage=new Map()
 const adapter={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}
 let body={resets:[],posts:[],status:'live',observations:expected,observationsCheckedAt:event.observed_at,claudeCards:[{url:'https://support.claude.com/en/articles/1234567-card',seenAt:now}]}
 const load=createCodexLoader(async()=>Response.json(body),adapter)
 const fresh=await load()
 assert.deepEqual(fresh.feed.observations,expected)
 assert.equal(fresh.feed.resetConfirmation,null)
 const offline=await createCodexLoader(async()=>{throw Error('network')},adapter)()
 assert.ok(offline.feed.observationsCached)
 assert.equal(offline.feed.claudeCards.length,1)
 assert.deepEqual(offline.feed.observations,expected)
 body={resets:[],posts:[],status:'live'}
 const partial=await load()
 assert.equal(partial.mode,'live')
 assert.equal(partial.feed.observationsCached,true)
 assert.deepEqual(partial.feed.observations,expected)
 assert.equal(partial.feed.resetConfirmation,null)
})

// The monitoring service attributed the measurement to a different post from
// the one that announced the rollout. Its last-alert field still pointed to Dec 28.
const date = Date.parse('2026-12-31T14:48:51Z')
const link = id => 'https://x.com/thsottiaux/status/'+id
const rolloutId='2138086935554113935', previewId='2137714741552595054'
const observedAt='2026-12-30T01:48:51.000Z'
const rollout={...event,id:rolloutId,url:link(rolloutId),source:'live',announcement_state:'announced',
  announced_at:'2026-12-30T01:37:03.000Z',observation_result:'unknown',observed_at:null}
const preview={...event,id:previewId,url:link(previewId),preview:true,confirmed:false,
  announced_at:observedAt,observed_at:observedAt,announcement_state:'announced'}
const notice={id:rolloutId,url:rollout.url,postedAt:rollout.announced_at,textStatus:'mirror',
  category:'reset',resetType:'automatic',explicitResetClaim:true,original:'Rollout has started.'}
const prior={id,url:link(id),state:'confirmed',kind:'reset',confirmationSource:'operator_observed',
  sourceAt:event.observed_at,observedAt:event.observed_at}

test('Dec 30 split measurement reaches the clock, calendar and chart exactly once without changing the alert feed',async()=>{
 const request=new Request('https://orbit-echo.pages.dev/api/codex/feed')
 const data={resets:[notice],posts:[notice],resetConfirmation:prior,status:'live'}
 const history=await getObservations(async()=>Response.json({events:[preview,rollout,event,preview]}),date)
 const body=await (await respond(request,{},null,()=>Response.json(data),()=>history)).json()
 assert.deepEqual(body.observations[0],{id:rolloutId,observedAt,sourcePostId:previewId})
 assert.deepEqual(body.resetConfirmation,prior)
 assert.ok(!JSON.stringify(body).includes('private'))
 const feed={...normalizeFeed(body,date),observations:body.observations}
 const groups=resetHistory(feed,date)
 const state=resolveResetTimeline(collectPosts(feed),feed.records,feed.resetConfirmation,date,groups)
 assert.equal(state.latest.basis,'observed')
 assert.equal(state.latest.at,Date.parse(observedAt))
 assert.equal(feed.records[0].resetAt,null)
 assert.deepEqual(resetClock(state.plan,state.latest,date),{mode:'elapsed',days:1,time:'13:00:00'})
 for(const zone of ['Europe/London','Asia/Shanghai']){
   const stats=historyStats(groups,zone,'observed')
   const readings=stats.byDay['2026-12-30']
   assert.equal(readings.length,1)
   assert.equal(stats.actualCount,0)
   const day=dayEvents('2026-12-30',{zone,records:feed.records,groups,readings})
   assert.deepEqual(day.map(e=>[e.kind,e.at]),[['published',Date.parse(rollout.announced_at)],['observed',Date.parse(observedAt)]])
 }
})

test('a preview cannot supply a timestamp on its own, with ambiguous posts or on mixed or non-global events',()=>{
 const pick=(a,b,...more)=>linkObservations(selectObservations([a,b,...more],date),[notice])
 assert.deepEqual(pick(preview),[])
 for (const diff of [{source:'live'},{preview:false},{type:'plan'},{observation_result:'unknown'},
   {observed_at:null},{observed_at:'2027-01-01T00:00:00Z'},{scope:'team'},{banked_grant:true},
   {url:rollout.url},{announcement_state:'cancelled'}]) assert.deepEqual(pick({...preview,...diff},rollout),[])
 for (const diff of [{preview:true},{source:'archive'},{confirmed:false},{url:preview.url},{banked_grant:true},
   {announced_at:'2026-12-30T00:48:50Z'},{announced_at:'2026-12-30T01:48:52Z'}])
   assert.deepEqual(pick(preview,{...rollout,...diff}),[])
 assert.deepEqual(pick(preview,rollout,{...rollout,id,url:link(id)}),[])
 const candidate=selectObservations([preview,rollout],date)
 for (const diff of [{resetType:'banked'},{resetTypes:['automatic','banked']},{visibilityOnly:true},
   {explicitResetClaim:false},{textStatus:'missing'},{postedAt:'2026-12-30T01:50:00Z'},
   {category:'post'},{url:link(id)}])assert.deepEqual(linkObservations(candidate,[{...notice,...diff}]),[])
})

test('the first request after the measurement TTL refreshes and falls back on a source timeout',async()=>{
 let cached
 const cache={match:async()=>cached?.clone(),put:async(_,r)=>{cached=r}}
 const read=(ms,fn)=>publicSummary('observations-v2',fn,60,{waitUntil(){assert.fail('must await the reading')}},cache,date+ms)
 assert.equal(await read(0,async()=>1),1)
 assert.equal(await read(59_999,async()=>2),1)
 assert.equal(await read(60_000,async()=>2),2)
 assert.equal(await read(120_000,async()=>{throw Error('timeout')}),2)
})

test('an older edge snapshot does not rewind the displayed clock or write a primary confirmation',async()=>{
  const now=Date.now()
  const iso=ms=>new Date(now+ms).toISOString()
  const current={...notice,postedAt:iso(-120_000)}
  let body={status:'live',resets:[current],posts:[current],observationsCheckedAt:iso(-10_000),
    observations:[{id:current.id,observedAt:iso(-60_000)}]}
  const load=createCodexLoader(async()=>Response.json(body))
  const fresh=(await load()).feed
  body={...body,observations:[],observationsCheckedAt:iso(-180_000)}
  const result=(await load()).feed
  assert.equal(result.observationsCached,true)
  assert.deepEqual(result.observations,fresh.observations)
  assert.equal(result.resetConfirmation,null)
  assert.equal(resolveResetTimeline(collectPosts(result),result.records,null,now,resetHistory(result,now)).latest.at,now-60_000)
})
