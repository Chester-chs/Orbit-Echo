import assert from 'node:assert/strict'
import {test} from 'node:test'
import {respond} from '../server/router.mjs'
import {codexData} from '../server/codex.mjs'
const bad=()=>{throw Error('Unexpected access to private state')}
const origin='https://unit.example'
const path='/api/codex/feed'

test('read-only public feed projection drops private fields and client headers',async()=>{
 const calls=[]
 const upstream=async(url,options)=>{
  calls.push([url,options])
  const post={postedAt:'2026-11-01T00:00:00Z',original:'Public announcement',url:'https://x.com/i/status/7',private:'never-copy',parent:{original:'parent',token:'never-copy'}}
  return Response.json({status:'live',resets:[post],posts:[post],signals:[],apiKey:'never-copy',forecast:{probability:36,internal:'never-copy'},resetConfirmation:{summary:'ok',secret:'never-copy'}},{headers:{'Set-Cookie':'sensitive=never-copy'}})
 }
 const r=await respond(new Request(origin+path,{headers:{Cookie:'test=session',Authorization:'Bearer local-example'}}),{},bad,upstream)
 assert.equal(r.status,200)
 assert.equal(calls.length,1)
 assert.equal(calls[0][0],'https://pulse-radar-api.chqua75.workers.dev/api/feed')
 assert.equal(calls[0][1].redirect,'manual')
 assert.deepEqual(calls[0][1].headers,{Accept:'application/json'})
 assert.equal(r.headers.has('Set-Cookie'),false)
 const data=await r.json()
 assert.equal(data.posts[0].parent.original,'parent')
 assert.equal(data.resets[0].original,'Public announcement')
 assert.doesNotMatch(JSON.stringify(data),/never-copy/)
})
test('Codex route rejects arbitrary URLs, private operations, queries, redirects and invalid payloads',async()=>{
 for(const [suffix,method,code] of [['/bark','GET',404],['/bark/subscription','POST',405],['/admin','GET',404],['/feed?url=x','GET',400],['/feed','PATCH',405]]){
  const r=await respond(new Request(origin+'/api/codex'+suffix,{method}),{},bad,bad)
  assert.equal(r.status,code)
 }
 await assert.rejects(codexData('https://untrusted.test',bad))
 for(const response of [new Response('invalid'),Response.json({resets:[],posts:[],status:'demo'}),Response.redirect('https://example.test'),Response.json({},{headers:{'Content-Length':'5400000'}})]){
  const r=await respond(new Request(origin+path),{},bad,async()=>response)
  assert.equal(r.status,503);assert.equal(r.headers.get('Cache-Control'),'no-store')
 }
})
test('Codex forecast history retains public evidence only',async()=>{
 const data=await codexData('/api/codex/forecasts',async url=>{
   assert.equal(url,'https://pulse-radar-api.chqua75.workers.dev/api/forecasts')
   return Response.json({forecasts:[{probability:71,basis:'source',user:'private'}]})
 })
 assert.deepEqual(data,{forecasts:[{probability:71,basis:'source'}]})
})
