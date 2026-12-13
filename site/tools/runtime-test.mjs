import {Miniflare,Response,convertV4MiniflareOptions} from 'miniflare'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'

const host='https://nova.example.test'
const pushes=[]
const local=new Miniflare(convertV4MiniflareOptions({workers:[{
 name:'nova-echo',modules:true,script:readFileSync('build/worker.js','utf8'),compatibilityDate:'2026-10-11',
 durableObjects:{HUB:{className:'ReleaseHub',useSQLite:true}},bindings:{BARK_CIPHER_SECRET:randomBytes(32).toString('hex')},
 outboundService:async request=>{
  const url=new URL(request.url)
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
 const call=(path,method='GET',data,cookie)=>local.dispatchFetch(host+path,{method,headers:{origin:host,'content-type':'application/json',...(cookie?{cookie}:{})},...(data?{body:JSON.stringify(data)}:{})})
 const initial=await (await call('/api/feed')).json()
 assert.ok(initial.items?.length>10)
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
