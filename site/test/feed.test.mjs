import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {archive} from '../src/archive.mjs'
import {init,pulse,publish,readFeed,publicEvent,validSource} from '../server/feed.mjs'
import {respond} from '../server/router.mjs'
import {calendar,moveMonth,dayKey} from '../src/calendar.mjs'

function setup(){
 const db=new DatabaseSync(':memory:')
 const state={
   sql:{exec(sql,...args){const rows=db.prepare(sql).all(...args);return{toArray:()=>rows}}},
   transactionSync(fn){db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result}catch(err){db.exec('ROLLBACK');throw err}},
   setAlarm:async()=>{}
 }
 init(state)
 return state
}
const modelRow=archive.find(e=>e.org==='openai'&&e.category==='model')
function sample(){
 return {...modelRow,id:'c'.repeat(40),url:'https://openai.com/index/publishing-test/',date:'2026-01-01',createdAt:new Date().toISOString()}
}
test('the bilingual archive contains only distinct dated official items',()=>{
 const ids=new Set()
 for(const e of archive){
   assert.ok(validSource(e.org,e.url),e.url)
   assert.equal(ids.has(e.id),false);ids.add(e.id)
   assert.ok(e.title.zh&&e.title.en&&e.summary.zh&&e.summary.en&&e.detail.zh&&e.detail.en)
   assert.ok(Number.isFinite(Date.parse(e.date)))
 }
})
test('public view contains only the whitelisted fields with a separate clock',async()=>{
 const s=setup(),e=sample()
 assert.equal(readFeed(s).items.length,archive.length)
 assert.equal(readFeed(s).checkedAt,null)
 pulse(s,false)
 await publish(s,{...e,token:'never-visible',title:{...e.title,device:'never-visible'},usage:'never-visible',key:'never-visible'})
 await publish(s,e)
 const data=readFeed(s)
 assert.equal(data.items.length,archive.length+1)
 assert.doesNotMatch(JSON.stringify(data),/never-visible/)
 assert.ok(data.checkedAt)
 assert.equal(data.partial,false)
 assert.equal(s.sql.exec('SELECT * FROM bark_jobs').toArray().length,0)
 assert.equal(s.sql.exec('SELECT * FROM bark_seen').toArray().length,1)
})
test('correcting public model labels never changes stored events, subscriptions or pending Bark jobs',async()=>{
 const s=setup()
 for(const category of ['model','feature']){
  const prefs={orgs:['deepseek'],categories:[category],lang:'zh'}
  s.sql.exec('INSERT INTO bark_devices VALUES (?,?,?,?,?,?)',category,'mock','session-'+category,Date.now()+100000,0,JSON.stringify(prefs))
 }
 const e={...sample(),org:'deepseek',category:'feature',date:'2026-12-14',url:'https://api-docs.deepseek.com/zh-cn/updates/',
  title:{zh:'DeepSeek-V4.1-Flash-1214 强化自动电脑操作',en:'DeepSeek-V4.1-Flash-1214 Computer Use Upgrade'}}
 await publish(s,e)
 const state=()=>['releases','bark_devices','bark_jobs','bark_seen'].map(table=>s.sql.exec('SELECT * FROM '+table).toArray())
 const before=state()
 assert.equal(JSON.parse(before[0][0].content).category,'feature')
 assert.deepEqual(before[2].map(job=>job.device),['feature'])
 assert.equal(JSON.parse(before[2][0].payload).category,'feature')
 for(let n=0;n<2;n++){
  assert.equal(readFeed(s).items.find(item=>item.id===e.id).category,'model')
  await publish(s,e)
 }
 assert.deepEqual(state(),before)
})
test('reject unknown publishers, cross-publisher links, credentials, scripts and bill metadata',()=>{
 const e=sample()
 for(const url of ['http://openai.com/index/a','https://openai.com.example.org/a','https://name@openai.com/index/a','https://github.com/deepseek-ai/secret','https://openai.com/index/a?x=1','https://api.day.app/push','javascript:alert(1)'])assert.throws(()=>publicEvent({...e,url}))
 for(const zh of ['<img src=x>','https://example.com','Bearer abc','sk-abcdefghijklmno',''])assert.throws(()=>publicEvent({...e,title:{...e.title,zh}}))
 for(const category of ['other','activation','unknown'])assert.throws(()=>publicEvent({...e,category}))
 assert.throws(()=>publicEvent({...e,date:'2026-02-31'}))
})
test('archive never queues, retries cannot republish to devices that joined later',async()=>{
 const s=setup()
 await publish(s,{...modelRow,date:'2025-01-01',id:'a'.repeat(40),createdAt:new Date().toISOString()})
 s.sql.exec('INSERT INTO bark_devices VALUES (?,?,?,?,?,?)','fake-device','test','session',Date.now()+100000,Date.now()-100,JSON.stringify({orgs:['openai'],categories:['model'],lang:'zh'}))
 await publish(s,{...modelRow,date:'2025-01-01',id:'a'.repeat(40),createdAt:new Date().toISOString()})
 assert.equal(s.sql.exec('SELECT * FROM bark_jobs').toArray().length,0)
 const e=sample()
 await publish(s,e);await publish(s,e)
 assert.equal(s.sql.exec('SELECT * FROM bark_jobs').toArray().length,1)
})
test('a personal OpenAI Math catch-up does not rebroadcast the curated entry to visitors',async()=>{
 const s=setup(),math=archive.find(r=>r.id==='science-openai-math-2026-12-12')
 s.sql.exec('INSERT INTO bark_devices VALUES (?,?,?,?,?,?)','simulated','sealed','token',Date.now()+100000,0,JSON.stringify({orgs:[],categories:['science'],lang:'zh'}))
 const payload={...math,id:'c'.repeat(40),createdAt:new Date().toISOString()}
 await publish(s,payload)
 assert.equal(readFeed(s).items.filter(e=>e.url===math.url).length,1)
 assert.equal(s.sql.exec('SELECT * FROM bark_jobs').toArray().length,0)
 assert.throws(()=>publicEvent({...payload,org:'claude'}))
 assert.throws(()=>publicEvent({...payload,category:'project'}))
 assert.throws(()=>publicEvent({...payload,date:'2026-11-01'}))
 assert.throws(()=>publicEvent({...payload,summary:{zh:'已获确认',en:'Confirmed'}}))
 assert.throws(()=>publicEvent({...payload,url:'https://github.com/openai/other'}))
})

test('public HTTP cannot call private publisher methods, write foreign sessions, or inspect worker source',async()=>{
 const assets={'/index.html':{body:'public',mime:'text/html'}}
 const request=(path,options)=>respond(new Request('https://example.test'+path,options),assets,()=>{throw new Error('should never run')})
 for(const path of ['/api/publish','/publish','/ingest','/server/worker.mjs','/.dev.vars','/api/admin','/__proto__'])assert.equal((await request(path)).status,404)
 assert.equal((await request('/api/feed',{method:'POST'})).status,405)
 assert.equal((await request('/api/bark/bind',{method:'POST',headers:{Origin:'https://other.test'}})).status,403)
 assert.equal((await request('/api/bark?key=no')).status,400)
 const res=await request('/')
 assert.match(res.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/)
 assert.equal(await res.text(),'public')
})
test('published dates retain their day across time zones and calendar month navigation',()=>{
 assert.equal(dayKey('2026-12-12T21:00:00Z','Asia/Shanghai'),'2026-12-13')
 assert.equal(dayKey('2026-12-12T21:00:00Z','Europe/London'),'2026-12-12')
 assert.equal(moveMonth('2026-01',-1),'2025-12')
 const marks=calendar('2026-12',archive)
 assert.equal(marks.find(d=>d.key==='2026-12-09').items.length,2)
 assert.equal(marks.find(d=>d.key==='2026-12-11').marks[0],'openai')
 assert.equal(marks.length%7,0)
})
