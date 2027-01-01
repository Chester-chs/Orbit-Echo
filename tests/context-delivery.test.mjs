import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import worker from '../web/worker.mjs'
import {consumeBarkBatch,sealDevice} from '../web/visitor-bark.mjs'
import {digest,formatBark} from '../web/bark.mjs'

// Replays complete minute runs with an injected clock, an in-memory database and a
// mock sender. Nothing here can reach a device or the network.
const MINUTE=60_000,at=value=>Date.parse(value),iso=n=>new Date(n).toISOString()
const START=at('2026-12-25T18:00:00Z')
function database(){
 const sql=new DatabaseSync(':memory:');let queries=0
 for(const f of ['0001_bark.sql','0002_visitor_bark.sql'])sql.exec(readFileSync(new URL('../web/migrations/'+f,import.meta.url),'utf8'))
 return {sql,get queries(){return queries},prepare(q){let args=[];return {bind(...v){args=v;return this},
  async run(){queries++;return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}}},
  async first(){queries++;return sql.prepare(q).get(...args)||null},
  async all(){queries++;return {results:sql.prepare(q).all(...args)}}}}}
}
async function setup({queue=false,count=1,options={},resetAlerts=1,baseline=START}={}){
 const db=database();let kv={records:[],sources:[],history:[],backfillComplete:true,baseline:START}
 const e={NOTIFY_DB:db,BARK_ENABLED:'true',BARK_VISITORS_ENABLED:'true',BARK_CIPHER_SECRET:'d'.repeat(64),
  RADAR:{async get(){return structuredClone(kv)},async put(k,body){kv=JSON.parse(body)}},get kv(){return kv}}
 if(queue)e.BARK_QUEUE={messages:[],async sendBatch(rows){this.messages.push(...rows)}}
 for(const key of ['codex-reset:baseline','tibo-posts:baseline:v1'])db.sql.prepare('INSERT INTO bark_meta VALUES(?,?)').run(key,String(START))
 e.ids=[]
 for(let i=0;i<count;i++){
  const id=await digest('context-'+i),cipher=await sealDevice('context-device-'+i,e.BARK_CIPHER_SECRET);e.ids.push(id)
  db.sql.prepare("INSERT INTO bark_subscriptions(device_hash,device_cipher,device_hint,token_hash,reset_alerts,forecast_alerts,threshold,language,created,updated) VALUES(?,?,?,?,?,0,60,'zh',?,?)").run(id,cipher,'test','token-'+i,resetAlerts,START,START)
  db.sql.prepare('INSERT INTO bark_control(id,baseline_at) VALUES(?,?)').run(id,baseline)
  db.sql.prepare('INSERT INTO bark_meta VALUES(?,?)').run('card-prefs:'+id,JSON.stringify(options))
 }
 return e
}
const tweet=(text,id,time,extra={})=>({id,url:'https://x.com/thsottiaux/status/'+id,text,at:time,kind:'signal',explicit_reset_claim:false,is_reply:false,replying_to:null,in_reply_to_tweet_id:null,...extra})
const context=(text,id,time)=>({id,url:'https://x.com/thsottiaux/status/'+id,text,at:time,display_kind:'context',visibility_only:true})
const plan=tweet('Mostly propagated. Second reset landing tomorrow by 4pm PST. Enjoy the holidays.','2136595292728484104','2026-12-25T22:49:48.000Z')
const cue=context('It is time','2136950463580999714','2026-12-26T22:21:07.000Z')
const fifteen=context('Give it 15 mins, should be all set','2136950577896870018','2026-12-26T22:21:35.000Z')
const ten=context('@javpixel_art You have 10 mins','2136951193494839677','2026-12-26T22:24:01.000Z')
const measured=(id,time,extra={})=>({kind:'reset',state:'confirmed',id,url:'https://x.com/thsottiaux/status/'+id,source_at:time,
 summary:'Global reset observed',confirmation_source:'operator_observed',observed_at:time,...extra})

// Each item becomes visible at `seen`, so a late source or a new order can be replayed.
function replay(e,items,{seen={},alert=()=>null,offline=()=>false,outcome=()=>'sent',duplicate=true,cron='* * * * *'}={}){
 const sent=[],budgets=[]
 const visible=now=>items.filter(p=>(seen[p.id]??Date.parse(p.at))<=now)
 async function tick(time){
  const now=typeof time==='number'?time:at(time)
  const send=async job=>{const state=outcome(now,job);sent.push({at:iso(now).slice(11,16),kind:job.kind,id:job.event.id,target:job.event.scheduledAt?.slice(11,19),state,event:job.event,recipient:job.key});
   return {state,code:state==='sent'?'provider_accepted':state==='retry'?'provider_503':'transport_uncertain'}}
  const fetcher=async url=>{
   if(offline(now))return new Response('',{status:503})
   if(url.endsWith('/api/feed'))return Response.json({source:'x-api',fetched_at:iso(now),stale:false,
    tweets:visible(now).filter(p=>!p.visibility_only),radar_context:visible(now).filter(p=>p.visibility_only)})
   if(url.endsWith('/api/forecast'))return Response.json({latest_alert:alert(now)})
   return new Response('',{status:503})
  }
  // The separate ten-minute sync keeps this health timestamp current in production.
  if(!offline(now))e.kv.sources=[{name:'history',status:'ok',lastSuccessAt:iso(now)}]
  const before=e.NOTIFY_DB.queries
  await worker.scheduled({cron},e,{}, {now,fetcher,send})
  budgets.push(e.NOTIFY_DB.queries-before)
  assert.ok(budgets.at(-1)<=48,'free database budget: '+budgets.at(-1))
  if(e.BARK_QUEUE?.messages.length){
   const messages=e.BARK_QUEUE.messages.splice(0).flatMap(m=>Array.from({length:duplicate?2:1},()=>({body:m.body,ack(){},retry(){}})))
   const queueBefore=e.NOTIFY_DB.queries
   await consumeBarkBatch({messages},e,{now,send})
   assert.ok(e.NOTIFY_DB.queries-queueBefore<=48,'free queue budget')
  }
 }
 return {sent,budgets,tick,async run(from,to,step=1){for(let t=at(from);t<=at(to);t+=step*MINUTE)await tick(t)}}
}
const kinds=sent=>sent.map(s=>s.kind)
const reminders=sent=>sent.filter(s=>s.kind==='reminder')

// The 22:10 post arrived through radar_context with no reset keyword.
const newYear=tweet('Tomorrow = Reset','2138509638547222619','2026-12-31T05:36:44.000Z',
 {kind:'other',is_reply:true,replying_to:'Cowsep',conversation_id:'2138488687654748540'})
const clockOnly=context('5pm PST','2138759663550452084','2026-12-31T22:10:14.000Z')
const changedClock=context('5:30pm PST','2138759663550452184','2026-12-31T22:25:00.000Z')
for(const queue of [false,true]){
 const path=queue?'queue':'direct'
 test(path+': New Year clock joins the preview even if delayed, one plan, one reminder and one completion',async()=>{
  for(const reverse of [false,true]){
   const e=await setup({queue})
   const when=at('2027-01-01T01:02:00Z')
   const r=replay(e,[clockOnly,newYear],{seen:{[clockOnly.id]:at('2026-12-31T22:12:36Z'),
     [newYear.id]:at(reverse?'2026-12-31T22:14:00Z':newYear.at)},
     alert:now=>now>=when?measured(newYear.id,iso(when)):null})
   for(const clock of ['2026-12-31T22:13Z','2026-12-31T22:14Z','2026-12-31T22:15Z',
    '2027-01-01T00:49Z','2027-01-01T00:50Z','2027-01-01T00:51Z','2027-01-01T01:00Z'])await r.tick(clock)
   assert.deepEqual(r.sent.map(x=>[x.kind,x.target]),[['alert','01:00:00'],['reminder','01:00:00']])
   assert.equal(r.sent[0].event.tweetClass,'plan')
   assert.equal(r.sent[0].event.scheduledAt,'2027-01-01T01:00:00.000Z')
   assert.equal(r.sent[1].at,'00:50')
   await r.tick(when)
   await r.tick(when+MINUTE)
   assert.deepEqual(kinds(r.sent),['alert','reminder','alert'])
   assert.equal(r.sent[2].event.state,'confirmed')
  }
 })
 test(path+': a live clock recovered after deployment gets only its due reminder, never a catch-up post',async()=>{
  for(const [options,count] of [[{leadMinutes:10},1],[{leadMinutes:0},0]]){
   const e=await setup({queue,options}),r=replay(e,[newYear,clockOnly])
   await r.tick('2027-01-01T00:23Z')
   assert.deepEqual(r.sent,[])
   await r.tick('2027-01-01T00:50Z')
   await r.tick('2027-01-01T00:51Z')
   assert.equal(reminders(r.sent).length,count)
   assert.equal(r.sent.length,count)
  }
  for(const rows of [[newYear,clockOnly],[clockOnly],[newYear]]){
   const e=await setup({queue}),r=replay(e,rows)
   await r.tick('2027-01-01T01:01Z')
   assert.deepEqual(r.sent,[])
  }
 })
 test(path+': clock correction replaces the old target, never revives a sent reminder for this round',async()=>{
  for(const late of [false,true]){
   const changed=late?{...changedClock,at:'2027-01-01T00:52:00.000Z'}:changedClock
   const e=await setup({queue}),r=replay(e,[changed,newYear,clockOnly])
   for(const clock of ['2026-12-31T22:13Z','2026-12-31T22:26Z','2027-01-01T00:50Z','2027-01-01T00:53Z',
    '2027-01-01T00:54Z','2027-01-01T01:20Z','2027-01-01T01:21Z'])await r.tick(clock)
   assert.deepEqual(reminders(r.sent).map(s=>s.target),[late?'01:00:00':'01:30:00'])
   assert.deepEqual(r.sent.filter(s=>s.kind==='alert').map(s=>s.target),['01:00:00','01:30:00'])
  }
 })
 test(path+': isolated clock, early observation and cancellation never cause a stray reminder',async()=>{
  for(const rows of [[clockOnly],[newYear,clockOnly],[newYear,clockOnly,tweet('The reset is cancelled.','2138766666666666671','2026-12-31T23:02:00Z')]]){
   const e=await setup({queue}),r=replay(e,rows,{alert:now=>rows.length===2&&now>=at('2027-01-01T00:39Z')?measured(clockOnly.id,'2027-01-01T00:39:00Z'):null})
   await r.tick('2026-12-31T22:12:36Z')
   await r.tick('2027-01-01T00:40Z')
   await r.tick('2027-01-01T00:51Z')
   assert.equal(reminders(r.sent).length,0)
   assert.equal(r.sent.length,[0,0,2,1][rows.length])
  }
 })
}


for(const queue of [false,true]){
 const path=queue?'queue':'direct'
 test(path+': Dec 26 replay with the real capture and measurement times',async()=>{
  const e=await setup({queue}),captured=at('2026-12-26T22:25:36Z')
  const r=replay(e,[plan,cue,fifteen,ten],{seen:{[cue.id]:captured,[fifteen.id]:captured,[ten.id]:captured},
   alert:now=>now>=at('2026-12-26T22:33:59Z')?measured(plan.id,'2026-12-26T22:33:59.000Z'):null})
  await r.tick('2026-12-25T22:53:00Z')
  await r.run('2026-12-26T22:15:00Z','2026-12-26T22:40:00Z')
  await r.run('2026-12-26T23:45:00Z','2026-12-27T00:02:00Z')
  assert.deepEqual(r.sent.map(s=>[s.at,s.kind,s.target]),[['22:53','alert','00:00:00'],['22:26','reminder','22:34:01'],['22:34','alert',undefined]])
  assert.equal(r.sent[2].event.state,'confirmed')
  assert.ok(e.kv.records.filter(x=>[cue.id,fifteen.id,ten.id].includes(x.id)).every(x=>x.visibilityOnly&&x.category==='post'&&!x.resetAt))
 })
 test(path+': separate and reversed arrivals still send one reminder',async()=>{
  const time=n=>at('2026-12-26T22:'+n+':30Z')
  for(const seen of [{[cue.id]:time(22),[fifteen.id]:time(23),[ten.id]:time(25)},{[ten.id]:time(25),[fifteen.id]:time(26),[cue.id]:time(27)},{[fifteen.id]:time(25),[ten.id]:time(28),[cue.id]:time(30)}]){
   const e=await setup({queue}),r=replay(e,[plan,cue,fifteen,ten],{seen})
   await r.tick('2026-12-25T22:53:00Z')
   await r.run('2026-12-26T22:20:00Z','2026-12-26T23:59:00Z')
   assert.deepEqual(kinds(r.sent),['alert','reminder'],JSON.stringify(seen))
  }
 })
 test(path+': 15, 10 and 5 minute messages are one reminder even when the estimate moves',async()=>{
  const more=[context('@a 10 minutes left','2136951900000000001','2026-12-26T22:33:00.000Z'),context('Give it another 5 minutes','2136951900000000002','2026-12-26T22:42:00.000Z')]
  const e=await setup({queue}),r=replay(e,[plan,cue,fifteen,...more])
  await r.tick('2026-12-25T22:53:00Z')
  await r.run('2026-12-26T22:20:00Z','2026-12-26T23:59:00Z')
  assert.deepEqual(kinds(r.sent),['alert','reminder'])
  // The same words as self-replies become timed plans. They stay in the same round.
  const self={is_reply:true,replying_to:'thsottiaux',in_reply_to_tweet_id:plan.id,conversation_id:plan.id}
  const thread=[tweet('10 minutes left','2136951900000000003','2026-12-26T22:33:00.000Z',self),tweet('5 minutes','2136951900000000004','2026-12-26T22:44:00.000Z',self)]
  const e2=await setup({queue}),r2=replay(e2,[plan,cue,fifteen,...thread])
  await r2.tick('2026-12-25T22:53:00Z')
  await r2.run('2026-12-26T22:20:00Z','2026-12-26T23:59:00Z')
  assert.deepEqual(kinds(r2.sent),['alert','reminder'])
 })
 test(path+': a date-only post uses the reply for its reminder, then waits for evidence',async()=>{
  const day=tweet('Tomorrow = Reset','2138509638547222619','2026-12-31T05:36:44.000Z',{kind:'other',is_reply:true,replying_to:'Cowsep',conversation_id:'2138488687654748540'})
  const rows=[day,context('It is time','2138700000000000001','2026-12-31T20:00:10.000Z'),context('@b You have 10 mins','2138700000000000002','2026-12-31T20:02:10.000Z')]
  const e=await setup({queue}),r=replay(e,rows,{alert:now=>now>=at('2026-12-31T20:13:00Z')?measured('2138488687654748540','2026-12-31T20:13:00.000Z'):null})
  await r.tick('2026-12-31T05:40:00Z')
  await r.run('2026-12-31T19:58:00Z','2026-12-31T20:30:00Z')
  assert.deepEqual(r.sent.map(s=>[s.at,s.kind,s.target]),[['20:03','reminder','20:12:10'],['20:13','alert',undefined]])
 })
 test(path+': ordinary minute counts, jokes and questions send nothing',async()=>{
  const rows=['@a You have 10 mins','@b Password reset in 10 minutes','You have 10 mins?','Banked reset in 10 minutes'].map((text,i)=>context(text,'213695190000000001'+i,'2026-12-26T22:2'+i+':00.000Z'))
  const e=await setup({queue}),r=replay(e,rows)
  await r.run('2026-12-26T22:18:00Z','2026-12-26T22:40:00Z')
  assert.deepEqual(r.sent,[])
 })
 test(path+': reminder settings and an opt-out before delivery are respected',async()=>{
  for(const [name,config,expected] of [['off',{resetAlerts:0},[]],['no lead',{options:{leadMinutes:0}},['alert']],['sixty',{options:{leadMinutes:60}},['alert','reminder']],
   ['later subscriber',{baseline:at('2026-12-26T22:25:00Z')},['reminder']]]){
   const e=await setup({queue,...config}),r=replay(e,[plan,cue,fifteen,ten])
   await r.tick('2026-12-25T22:53:00Z')
   await r.run('2026-12-26T22:20:00Z','2026-12-26T22:40:00Z')
   await r.run('2026-12-26T22:55:00Z','2026-12-26T23:59:00Z',5)
   assert.deepEqual(kinds(r.sent),expected,name)
  }
  for(const change of ["UPDATE bark_subscriptions SET reset_alerts=0,revision=revision+1","DELETE FROM bark_subscriptions","UPDATE bark_meta SET value='{\"leadMinutes\":0}' WHERE name GLOB 'card-prefs:*'"]){
   const e=await setup({queue}),r=replay(e,[plan,cue,fifteen,ten],{outcome:(now,job)=>job.kind==='reminder'?'retry':'sent'})
   await r.tick('2026-12-25T22:53:00Z')
   await r.tick('2026-12-26T22:25:30Z')
   assert.equal(reminders(r.sent).length,1)
   e.NOTIFY_DB.sql.exec(change)
   await r.run('2026-12-26T22:27:00Z','2026-12-26T23:59:00Z')
   assert.equal(reminders(r.sent).length,1,change)
  }
 })
 test(path+': a rejected send retries with the newest estimate, an uncertain one never repeats',async()=>{
  let first=true
  const late=context('@c Give it another 10 minutes','2136951900000000005','2026-12-26T22:26:30.000Z')
  const e=await setup({queue}),r=replay(e,[plan,cue,fifteen,late],{outcome:(now,job)=>job.kind==='reminder'&&first?(first=false,'retry'):'sent'})
  await r.tick('2026-12-25T22:53:00Z')
  await r.run('2026-12-26T22:22:00Z','2026-12-26T23:59:00Z')
  assert.deepEqual(reminders(r.sent).map(s=>s.state),['retry','sent'])
  assert.ok(at(reminders(r.sent)[1].event.scheduledAt)>=at(reminders(r.sent)[0].event.scheduledAt))
  const e2=await setup({queue}),r2=replay(e2,[plan,cue,fifteen,ten],{outcome:(now,job)=>job.kind==='reminder'?'unknown':'sent'})
  await r2.tick('2026-12-25T22:53:00Z')
  await r2.run('2026-12-26T22:22:00Z','2026-12-27T00:02:00Z')
  assert.equal(reminders(r2.sent).length,1)
 })
 test(path+': an estimate that expires unsent leaves the original reminder in place',async()=>{
  let blocked=true
  const e=await setup({queue}),r=replay(e,[plan,cue,fifteen,ten],{outcome:(now,job)=>job.kind==='reminder'&&blocked?'retry':'sent'})
  await r.tick('2026-12-25T22:53:00Z')
  await r.tick('2026-12-26T22:29:00Z')
  blocked=false
  await r.run('2026-12-26T22:40:00Z','2026-12-26T23:59:00Z')
  assert.deepEqual(reminders(r.sent).map(s=>[s.at,s.target,s.state]),[['22:29','22:34:01','retry'],['23:50','00:00:00','sent']])
 })
 test(path+': evidence that arrives first cancels the reminder, whichever post it names',async()=>{
  for(const id of [plan.id,cue.id,ten.id,'2136999999999999999']){
   let blocked=true
   const e=await setup({queue}),r=replay(e,[plan,cue,fifteen,ten],{outcome:(now,job)=>job.kind==='reminder'&&blocked?'retry':'sent',
    alert:now=>now>=at('2026-12-26T22:27:00Z')?measured(id,'2026-12-26T22:26:30.000Z'):null})
   await r.tick('2026-12-25T22:53:00Z')
   await r.tick('2026-12-26T22:25:30Z')
   blocked=false
   await r.run('2026-12-26T22:27:00Z','2026-12-26T22:40:00Z')
   await r.run('2026-12-26T23:45:00Z','2026-12-27T00:02:00Z')
   assert.deepEqual(r.sent.map(s=>[s.at,s.kind,s.state]),[['22:53','alert','sent'],['22:25','reminder','retry'],['22:27','alert','sent']],id)
  }
 })
 test(path+': measured and official completion send one confirmation in either order',async()=>{
  const official=tweet('All propagated.','2136951900000000006','2026-12-26T22:36:00.000Z')
  for(const id of [plan.id,cue.id])for(const measuredAt of ['2026-12-26T22:34:30Z','2026-12-26T22:39:00Z']){
   const e=await setup({queue}),r=replay(e,[plan,cue,fifteen,ten,official],{alert:now=>now>=at(measuredAt)?measured(id,'2026-12-26T22:33:59.000Z'):null})
   await r.tick('2026-12-25T22:53:00Z')
   await r.run('2026-12-26T22:25:00Z','2026-12-26T22:50:00Z')
   await r.tick('2026-12-27T00:01:00Z')
   assert.equal(r.sent.filter(s=>s.kind!=='reminder'&&(s.event.state==='confirmed'||s.event.completionNotice)).length,1,id+' '+measuredAt)
   assert.equal(reminders(r.sent).length,1)
  }
 })
 test(path+': the next round gets its own reminder and its own completion',async()=>{
  const next=tweet('Global reset landing by 6pm PST. Enjoy.','2136960000000000001','2026-12-26T23:30:00.000Z')
  const rows=[plan,cue,fifteen,ten,next,context('It is time','2136960000000000002','2026-12-27T00:50:00.000Z'),context('@d You have 10 mins','2136960000000000003','2026-12-27T00:51:00.000Z')]
  const e=await setup({queue}),r=replay(e,rows,{alert:now=>now>=at('2026-12-27T01:01:00Z')?measured(rows[5].id,'2026-12-27T01:00:40.000Z'):now>=at('2026-12-26T22:34:00Z')?measured(cue.id,'2026-12-26T22:33:59.000Z'):null})
  await r.tick('2026-12-25T22:53:00Z')
  await r.run('2026-12-26T22:25:00Z','2026-12-27T02:01:00Z')
  assert.deepEqual(r.sent.map(s=>[s.at,s.kind,s.target]),[['22:53','alert','00:00:00'],['22:25','reminder','22:34:01'],['22:34','alert',undefined],
   ['23:30','alert','02:00:00'],['00:51','reminder','01:01:00'],['01:01','alert',undefined]])
 })
 test(path+': a retained reply survives a source outage, and overlapping crons send once',async()=>{
  const e=await setup({queue}),r=replay(e,[plan,cue,fifteen,ten],{offline:now=>now>at('2026-12-26T22:25:50Z'),outcome:(now,job)=>job.kind==='reminder'&&now<at('2026-12-26T22:26:00Z')?'retry':'sent'})
  await r.tick('2026-12-25T22:53:00Z')
  await r.tick('2026-12-26T22:25:40Z')
  await r.run('2026-12-26T22:27:00Z','2026-12-26T22:33:00Z')
  assert.deepEqual(reminders(r.sent).map(s=>s.state),['retry','sent'])
  const e2=await setup({queue}),r2=replay(e2,[plan,cue,fifteen,ten]),slow=replay(e2,[plan,cue,fifteen,ten],{cron:'*/10 * * * *'})
  await r2.tick('2026-12-25T22:53:00Z')
  // Two overlapping runs share one database, so only their combined result is checked.
  await Promise.allSettled([r2.tick('2026-12-26T22:30:00Z'),slow.tick('2026-12-26T22:30:00Z'),r2.tick('2026-12-26T22:30:01Z')])
  await r2.run('2026-12-26T22:31:00Z','2026-12-26T22:36:00Z')
  assert.equal(reminders([...r2.sent,...slow.sent]).length,1)
 })
 test(path+': a cancelled, delayed or replaced plan withdraws the estimate',async()=>{
  for(const [text,last] of [['The reset is cancelled',null],['The reset is delayed',null],['Reset by 6pm PST','01:50']]){
   const e=await setup({queue}),change=tweet(text,'2136951900000000007','2026-12-26T22:26:10.000Z')
   const r=replay(e,[plan,cue,fifteen,ten,change],{outcome:(now,job)=>job.kind==='reminder'&&now<at('2026-12-26T22:26:00Z')?'retry':'sent'})
   await r.tick('2026-12-25T22:53:00Z')
   await r.tick('2026-12-26T22:25:30Z')
   await r.run('2026-12-26T22:27:00Z','2026-12-26T22:40:00Z')
   await r.run('2026-12-26T23:45:00Z','2026-12-27T02:01:00Z')
   assert.deepEqual(reminders(r.sent).map(s=>s.at),['22:25',...(last?[last]:[])],text)
  }
 })
 test(path+': a remark about minutes sends nothing and cannot use up the real reminder',async()=>{
  const e=await setup({queue}),r=replay(e,[plan,context('Give me 10 minutes','2136900000000000001','2026-12-26T19:00:00.000Z'),cue,fifteen,ten])
  await r.tick('2026-12-25T22:53:00Z')
  await r.run('2026-12-26T18:59:00Z','2026-12-26T19:12:00Z')
  await r.run('2026-12-26T22:20:00Z','2026-12-26T22:40:00Z')
  assert.deepEqual(r.sent.map(s=>[s.at,s.kind]),[['22:53','alert'],['22:22','reminder']])
 })
 test(path+': a new countdown after a lapse or a delay is announced again, once',async()=>{
  const day=tweet('Tomorrow = Reset','2138509638547222619','2026-12-31T05:36:44.000Z',{kind:'other'})
  const pair=(n,time,later)=>[context('It is time','213870000000000000'+n,time),context('@b You have 10 mins','213870000000000001'+n,later),context('@c 5 minutes left','213870000000000002'+n,iso(at(later)+5*MINUTE))]
  const early=pair(1,'2026-12-31T18:00:00.000Z','2026-12-31T18:01:00.000Z'),second=pair(2,'2026-12-31T20:00:00.000Z','2026-12-31T20:01:00.000Z')
  for(const middle of [[],[tweet('The reset is delayed','2138700000000000031','2026-12-31T18:09:00.000Z')]]){
   const e=await setup({queue}),r=replay(e,[day,...early,...middle,...second])
   await r.tick('2026-12-31T05:40:00Z')
   await r.run('2026-12-31T17:59:00Z','2026-12-31T18:20:00Z')
   await r.run('2026-12-31T19:58:00Z','2026-12-31T20:20:00Z')
   assert.deepEqual(reminders(r.sent).map(s=>[s.at,s.target]),[['18:01','18:11:00'],['20:01','20:11:00']],String(middle.length))
  }
 })
 test(path+': a reset-card completion leaves the global round open',async()=>{
  const self={is_reply:true,replying_to:'thsottiaux',in_reply_to_tweet_id:plan.id,conversation_id:plan.id}
  const card=tweet('The banked reset is complete.','2136951900000000010','2026-12-26T22:28:00.000Z'),more=tweet('10 minutes left','2136951900000000011','2026-12-26T22:40:00.000Z',self)
  const e=await setup({queue,options:{codexCards:START}}),r=replay(e,[plan,cue,fifteen,card,more])
  await r.tick('2026-12-25T22:53:00Z')
  await r.run('2026-12-26T22:22:00Z','2026-12-26T23:59:00Z')
  assert.ok(r.sent.some(s=>s.id===card.id),'the card completion itself is delivered')
  assert.deepEqual(r.sent.filter(s=>s.event.scheduledAt).map(s=>[s.at,s.kind]),[['22:53','alert'],['22:22','reminder']])
 })
 test(path+': an estimate rejected three times still leaves the original reminder',async()=>{
  const e=await setup({queue}),r=replay(e,[plan,context('Give it 30 mins','2136951900000000012','2026-12-26T22:23:00.000Z')],{outcome:(now,job)=>job.kind==='reminder'&&now<at('2026-12-26T22:45:00Z')?'retry':'sent'})
  await r.tick('2026-12-25T22:53:00Z')
  await r.run('2026-12-26T22:23:00Z','2026-12-26T23:59:00Z')
  assert.deepEqual(reminders(r.sent).filter(s=>s.state==='sent').map(s=>[s.at,s.target]),[['23:50','00:00:00']])
 })
 test(path+': readings of one plan under two post ids are one completion',async()=>{
  const e=await setup({queue}),r=replay(e,[plan,cue,fifteen],{alert:now=>now>=at('2026-12-26T23:15:00Z')?measured(plan.id,'2026-12-26T23:14:00.000Z'):now>=at('2026-12-26T22:34:00Z')?measured(cue.id,'2026-12-26T22:33:59.000Z'):null})
  await r.tick('2026-12-25T22:53:00Z')
  await r.run('2026-12-26T22:22:00Z','2026-12-26T23:30:00Z')
  assert.deepEqual(kinds(r.sent),['alert','reminder','alert'])
  // Forty minutes later under an unknown post it is a further reset, not the same plan again.
  const e2=await setup({queue}),r2=replay(e2,[plan,cue,fifteen],{alert:now=>now>=at('2026-12-26T23:15:00Z')?measured('2136999999999999999','2026-12-26T23:14:00.000Z'):now>=at('2026-12-26T22:34:00Z')?measured(cue.id,'2026-12-26T22:33:59.000Z'):null})
  await r2.tick('2026-12-25T22:53:00Z')
  await r2.run('2026-12-26T22:22:00Z','2026-12-26T23:30:00Z')
  assert.deepEqual(r2.sent.map(s=>[s.at,s.kind]),[['22:53','alert'],['22:22','reminder'],['22:34','alert'],['23:15','alert']])
 })
}
test('queue: a delivery whose result was lost is settled before a newer reply can revive it',async()=>{
 for(const captured of ['2026-12-26T22:25:30Z','2026-12-26T22:32:10Z']){
  const later=context('@c Give it another 10 minutes','2136951900000000009','2026-12-26T22:33:00.000Z')
  const seen=Object.fromEntries([cue,fifteen,ten].map(p=>[p.id,at(captured)]))
  const e=await setup({queue:true}),prepare=e.NOTIFY_DB.prepare.bind(e.NOTIFY_DB);let lost=false
  e.NOTIFY_DB.prepare=q=>{
   const statement=prepare(q)
   if(!q.startsWith('UPDATE bark_events SET state=?,code=?,available=?,updated=?,attempts=?'))return statement
   return {bind(...v){const bound=statement.bind(...v);return {...bound,async run(){if(!lost&&v[0]==='sent'&&v[6]?.startsWith('reminder:')){lost=true;throw Error('write failed')}return bound.run()}}}}
  }
  const r=replay(e,[plan,cue,fifteen,ten,later],{seen,duplicate:false})
  await r.tick('2026-12-25T22:53:00Z')
  await r.run(captured,'2026-12-26T22:50:00Z')
  await r.run('2026-12-26T23:45:00Z','2026-12-26T23:59:00Z')
  assert.ok(lost)
  assert.equal(reminders(r.sent).length,1,captured)
 }
})
test('thirty subscribers stay inside the free database budget and each gets one reminder',async()=>{
 const e=await setup({count:30}),r=replay(e,[cue,fifteen,plan,context('Give it 30 mins','2136951900000000008','2026-12-26T22:23:00.000Z')])
 e.NOTIFY_DB.sql.prepare('UPDATE bark_control SET baseline_at=?').run(at('2026-12-26T00:00:00Z'))
 await r.run('2026-12-26T22:24:00Z','2026-12-26T22:50:00Z')
 assert.equal(reminders(r.sent).length,30)
 assert.ok(Math.max(...r.budgets)<=48)
})
test('the notification names the reply, its time and that the result is an estimate',()=>{
 const event={id:ten.id,planId:plan.id,contextual:true,scheduledAt:'2026-12-26T22:34:01.000Z',minutes:10,postedAt:ten.at,quote:ten.text}
 const zh=formatBark({kind:'reminder',event}),en=formatBark({kind:'reminder',event},{language:'en'})
 assert.match(zh.body,/根据 Tibo 跟帖推算/)
 assert.match(zh.body,/You have 10 mins/)
 assert.match(zh.body,/完成后会另行提醒/)
 assert.match(en.body,/Estimated from a reply by Tibo/)
 assert.doesNotMatch(zh.title+en.title,/已重置|complete/i)
})
