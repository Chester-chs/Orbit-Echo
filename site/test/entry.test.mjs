import {test} from 'node:test'
import assert from 'node:assert/strict'
import {barkAddress} from '../src/bark-address.mjs'
import entry from '../server/entry.mjs'
import moved from '../server/moved.mjs'
import {respond} from '../server/router.mjs'
const site='https://orbit-echo.pages.dev'
const sample='https://api.day.app/sample-only-key'
test('old bookmarks redirect without forwarding query data or re-submitting writes',()=>{
 const old='https://old.example/?device=example'
 assert.equal(moved.fetch(new Request(old)).headers.get('Location'),site+'/')
 assert.equal(moved.fetch(new Request(old,{method:'POST'})).status,410)
})
test('Codex only receives permitted subscription requests and no AI cookies',()=>{
 const base=site+'/api/bark/subscription'
 const stub={CODEX:{fetch:(url,options)=>new Request(url,options)}}
 const request=(method,origin,extra='')=>entry.fetch(new Request(base+extra,{method,headers:{origin,authorization:'Bearer example',cookie:'example', 'X-Unknown':'ignored'}}),stub)
 for(const method of ['POST','PATCH','DELETE','GET']){
  const sent=request(method,site)
  assert.equal(sent.url,base)
  assert.equal(sent.method,method)
  assert.equal(sent.headers.get('authorization'),'Bearer example')
  assert.ok(!sent.headers.has('cookie')&&!sent.headers.has('X-Unknown'))
  assert.equal(request(method,site+'.invalid').status,403)
 }
 assert.equal(entry.fetch(new Request(base,{method:'POST'}),stub).status,403)
 assert.equal(request('POST',site,'/test').url,base+'/test')
 assert.equal(request('GET',site,'/test').status,405)
 assert.equal(request('GET',site,'?key=example').status,400)
 assert.equal(request('GET',site,'/admin').status,404)
})
test('extract device address without opening sample URLs',()=>{
 for(const v of ['sample-only-key',sample,sample+'/title/body?ttl=600',"curl -X GET '"+sample+"/title/body?group=example&ttl=600'"])
  assert.equal(barkAddress(v),sample)
 for(const v of ['http://api.day.app/sample-only-key','https://api.day.app.example.org/sample-only-key',
  'https://api.day.app@elsewhere.example/sample-only-key','curl -X GET '+sample+' | sh',sample+'\nsecond',sample+' '.repeat(2)+'xyz','bad'])
  assert.equal(barkAddress(v),'')
})
test('entry exposes public reads only and does not relay private headers with them',async()=>{
 const relay=(url,options)=>new Request(url,options)
 const sent=entry.fetch(new Request(site+'/api/feed',{headers:{cookie:'fake',authorization:'fake'}}),{WEB:{fetch:relay}})
 assert.equal(sent.url,site+'/api/feed')
 assert.equal(sent.headers.has('cookie'),false)
 assert.equal(sent.headers.has('authorization'),false)
 for(const input of [site+'/api/admin',site+'/api/codex/bark',site+'/api/bark?any=1',site+'/api/feed?url=bad','https://unrelated.example/api/bark'])
  assert.ok(entry.fetch(new Request(input),{}).status>=400)
 for(const origin of ['null','https://unrelated.example',site+'.invalid']){
  assert.equal(entry.fetch(new Request(site+'/api/bark',{method:'DELETE',headers:{origin}}),{}).status,403)
 }
 const legacy='https://nova-echo.chqua75.workers.dev'
 const moved=await respond(new Request(legacy+'/?sensitive=example'))
 assert.equal(moved.headers.get('Location'),site+'/')
 assert.equal((await respond(new Request(legacy+'/api/bark',{method:'POST'}))).status,410)
})
