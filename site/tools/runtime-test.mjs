import {Miniflare,Response,convertV4MiniflareOptions} from 'miniflare'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'

const host='https://orbit-echo.pages.dev'
const entry=JSON.parse(readFileSync('entry.wrangler.jsonc','utf8'))
assert.deepEqual(entry.services,[{binding:'WEB',service:'nova-echo'},{binding:'CODEX',service:'pulse-radar-api'}])
const entryCode=readFileSync(entry.pages_build_output_dir+'/_worker.js','utf8')
assert.equal(entryCode,readFileSync('server/entry.mjs','utf8'))
const pushes=[]
const settings=JSON.parse(readFileSync('wrangler.jsonc','utf8'))
assert.deepEqual(settings.services,[{binding:'CODEX_PUBLIC',service:'pulse-radar-api'}])
const publicCalls=[]
const local=new Miniflare(convertV4MiniflareOptions({workers:[{
 name:entry.name,modules:true,script:entryCode,compatibilityDate:entry.compatibility_date,
 serviceBindings:{WEB:'nova-echo',CODEX:async request=>{
  assert.equal(request.headers.get('Origin'),host)
  assert.equal(request.headers.get('Authorization'),'Bearer example')
  assert.ok(!request.headers.has('Cookie'))
  assert.equal(new URL(request.url).pathname,'/api/bark/subscription')
  return Response.json({bound:true})
 }}
},{
 name:'nova-echo',modules:true,script:readFileSync('build/worker.js','utf8'),compatibilityDate:settings.compatibility_date,
 durableObjects:{HUB:{className:'ReleaseHub',useSQLite:true}},bindings:{BARK_CIPHER_SECRET:randomBytes(32).toString('hex')},
 serviceBindings:{CODEX_PUBLIC:async request=>{
  const url=new URL(request.url)
  if(url.host==='pulse-radar-api.chqua75.workers.dev'){
    if(request.method!=='GET'||request.headers.has('Cookie')||request.headers.has('Authorization'))throw Error('Unsafe upstream request')
    publicCalls.push(url.pathname)
    if(url.pathname==='/api/feed')return Response.json({status:'live',resets:[],posts:[],signals:[]})
    if(url.pathname==='/api/forecasts')return Response.json({forecasts:[]})
  }
  throw Error('Unexpected service request')
 }},
 outboundService:async request=>{
  const url=new URL(request.url)
  if(url.href==='https://codex-reset.com/api/timeline'){
   assert.equal(request.method,'GET')
   assert.ok(!request.headers.has('Authorization')&&!request.headers.has('Cookie'))
   return Response.json({events:[{id:'2136995950824673692',url:'https://x.com/thsottiaux/status/2136995950824673692',type:'reset',
    scope:'global',confirmed:true,banked_grant:false,observation_result:'reset_observed',observed_at:'2026-10-18T13:00:00Z',source:'operator-observed'}]})
  }
  if(url.origin!=='https://api.day.app')throw Error('Unexpected external call')
  if(url.pathname==='/push')pushes.push(await request.json())
  return Response.json({code:200})
 }
},{
 name:'test-publisher',modules:true,compatibilityDate:'2026-10-11',
 serviceBindings:{NOVA:{name:'nova-echo',entrypoint:'Ingest'}},
 script:"export default {async fetch(request,env){const value=await request.json();await env.NOVA.heartbeat(false);return Response.json(await env.NOVA.publish(value))}}"
}]}))
try{
 const pub=await local.getWorker('test-publisher')
 const managed=await local.dispatchFetch(host+'/api/bark/subscription',{headers:{Authorization:'Bearer example',Cookie:'fake'}})
 assert.equal((await managed.json()).bound,true)
 const original=await local.getWorker('nova-echo')
 const redirect=await original.fetch('https://nova-echo.chqua75.workers.dev/?untrusted=1',{redirect:'manual'})
 assert.equal(redirect.status,302)
 assert.equal(redirect.headers.get('location'),host+'/')
 assert.equal((await local.dispatchFetch(host+'/api/admin')).status,404)
 assert.equal((await local.dispatchFetch(host+'/api/bark/bind',{method:'POST',headers:{origin:'https://example.org'}})).status,403)
 assert.equal((await local.dispatchFetch(host+'/api/feed?arbitrary=1')).status,400)
 const call=(path,method='GET',data,cookie)=>local.dispatchFetch(host+path,{method,headers:{origin:host,'content-type':'application/json',...(cookie?{cookie}:{})},...(data?{body:JSON.stringify(data)}:{})})
 const initial=await (await call('/api/feed')).json()
 assert.ok(initial.items?.length>10)
 const codex=await (await call('/api/codex/feed','GET',null,'test=local')).json()
 assert.equal(codex.status,'live')
 assert.deepEqual(codex.observations,[{id:'2136995950824673692',observedAt:'2026-10-18T13:00:00.000Z'}])
 assert.deepEqual((await (await call('/api/codex/forecasts')).json()).forecasts,[])
 assert.equal((await call('/api/codex/bark/subscription')).status,404)
 assert.equal((await call('/api/codex/feed','POST',{})).status,405)
 assert.deepEqual(publicCalls,['/api/feed','/api/forecasts'])
 const subscribed=await call('/api/bark/bind','POST',{address:'fakeOnlyTestAddress',prefs:{orgs:['openai'],categories:['model'],lang:'zh'}})
 const binding=await subscribed.json()
 assert.equal(binding.bound,true,JSON.stringify(binding))
 const cookie=subscribed.headers.get('set-cookie').split(';')[0]
 assert.equal((await (await call('/api/bark','GET',null,cookie)).json()).bound,true)
 assert.equal((await (await call('/api/bark')).json()).bound,false)
 assert.equal(pushes.length,0)
 const sample={...initial.items.find(e=>e.org==='openai'&&e.category==='model'),url:'https://openai.com/index/nova-local-only/',id:'a'.repeat(40),date:'2026-01-01',createdAt:new Date().toISOString()}
 for(let i=0;i<2;i++)assert.equal((await pub.fetch(host,{method:'POST',body:JSON.stringify(sample)})).status,200)
 const current=await (await call('/api/feed')).json()
 assert.ok(current.checkedAt)
 assert.equal(current.items.length,initial.items.length+1)
 for(let i=0;i<40&&!pushes.length;i++)await new Promise(done=>setTimeout(done,125))
 assert.equal(pushes.length,1)
 assert.equal(pushes[0].url,sample.url)
 assert.equal((await call('/api/bark','DELETE',{},cookie)).status,200)
 assert.equal((await (await call('/api/bark','GET',null,cookie)).json()).bound,false)
 console.log('Local worker integration passed. Real SQLite + service RPC + alarm, mocked Bark provider.')
}finally{await local.dispose()}
