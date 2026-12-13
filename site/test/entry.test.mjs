import {test} from 'node:test'
import assert from 'node:assert/strict'
import {barkAddress} from '../src/bark-address.mjs'
import entry from '../server/entry.mjs'
import {respond} from '../server/router.mjs'
const site='https://orbit.chqua75.workers.dev'
const sample='https://api.day.app/sample-only-key'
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
