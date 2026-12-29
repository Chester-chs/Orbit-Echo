import test from 'node:test'
import assert from 'node:assert/strict'
import {selectObservations, getObservations} from '../server/observations.mjs'
import {publicSummary} from '../server/public-cache.mjs'
import {respond} from '../server/router.mjs'
import {createCodexLoader} from '../src/codex/codex-data.mjs'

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
