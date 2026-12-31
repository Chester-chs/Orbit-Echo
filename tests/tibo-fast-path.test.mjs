import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker,{syncPublic,handleRequest} from '../web/worker.mjs';
import * as tweets from '../web/tibo-alerts.mjs';
import {discoverCodexReset} from '../web/codex-alerts.mjs';
import {runVisitorBark,consumeBarkBatch,sealDevice} from '../web/visitor-bark.mjs';
import {digest} from '../web/bark.mjs';
import {mergeRecords} from '../backend/sources.mjs';
const NOW=Date.parse('2026-10-17T16:00:00Z'),iso=n=>new Date(n).toISOString();
function database(){const sql=new DatabaseSync(':memory:');for(const f of ['0001_bark.sql','0002_visitor_bark.sql'])sql.exec(readFileSync(new URL('../web/migrations/'+f,import.meta.url),'utf8'));let queries=0;return {sql,get queries(){return queries;},prepare(q){queries++;let args=[];return {bind(...v){args=v;return this;},async run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}};},async first(){return sql.prepare(q).get(...args)||null;},async all(){return {results:sql.prepare(q).all(...args)};}};},async batch(list){sql.exec('BEGIN');try{const out=[];for(const p of list)out.push(await p.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};}
const record=(text='We will reset in 2 hours.',id='2117536046041595904',at=NOW-1000,extra={})=>({id,url:'https://x.com/thsottiaux/status/'+id,text,at:iso(at),kind:'signal',explicit_reset_claim:false,is_reply:false,replying_to:null,in_reply_to_tweet_id:null,...extra});
const feed=(rows=[],context=[],at=NOW)=>({source:'x-api',fetched_at:iso(at),stale:false,tweets:rows,radar_context:context});
async function setup({count=1,baseline=true,queue=false}={}){const db=database();let value={records:[],sources:[{name:'history',status:'ok',lastSuccessAt:iso(NOW)}],history:[],backfillComplete:true,baseline:NOW-3600000},writes=0;
 const e={NOTIFY_DB:db,BARK_ENABLED:'true',BARK_VISITORS_ENABLED:'true',BARK_CIPHER_SECRET:'d'.repeat(64),RADAR:{async get(){return structuredClone(value);},async put(key,body){writes++;value=JSON.parse(body);}},get kv(){return value;},get writes(){return writes;}};
 if(queue)e.BARK_QUEUE={messages:[],async sendBatch(rows){this.messages.push(...rows);}};
 if(baseline)for(const key of ['codex-reset:baseline','tibo-posts:baseline:v1'])db.sql.prepare('INSERT INTO bark_meta VALUES(?,?)').run(key,String(NOW-3600000));
 for(let i=0;i<count;i++){const id=await digest('fast-device-'+i),cipher=await sealDevice('fast-device-'+i,e.BARK_CIPHER_SECRET);db.sql.prepare("INSERT INTO bark_subscriptions(device_hash,device_cipher,device_hint,token_hash,reset_alerts,forecast_alerts,threshold,language,created,updated) VALUES(?,?,?,?,1,1,90,'en',?,?)").run(id,cipher,'test',await digest('fast-token-'+i),NOW-3600000,NOW-3600000);db.sql.prepare('INSERT INTO bark_control(id,baseline_at) VALUES(?,?)').run(id,NOW-3600000);}
 return e;
}
function source(payload,latest=null){const calls=[];const fetcher=async url=>{calls.push(url);if(url.endsWith('/api/feed'))return Response.json(payload);if(url.endsWith('/api/forecast'))return Response.json({latest_alert:latest});if(url.endsWith('/tibo/x'))return new Response('<html>Archive temporarily unavailable</html>');return new Response('missing',{status:503});};return {fetcher,calls};}
const log=()=>{};

// Dec 26: the archive had reply flags but radar_context had only text and IDs.
// Use the real timestamps with an injected clock, never a device or network.
const dec = Date.parse('2026-12-26T22:25:36.472Z')
const asContext=(text,id,time)=>({text,id,at:'2026-12-26T'+time+'.000Z',url:'https://x.com/thsottiaux/status/'+id,display_kind:'context',visibility_only:true})
const deadlinePost=record('Mostly propagated. Second reset landing tomorrow by 4pm PST. Enjoy the holidays.',
 '2136595292728484104',Date.parse('2026-12-25T22:49:48Z'))
const cue=asContext('It is time','2136950463580999714','22:21:07')
const fifteen=asContext('Give it 15 mins, should be all set','2136950577896870018','22:21:35')
const ten=asContext('@javpixel_art You have 10 mins','2136951193494839677','22:24:01')
const archiveHTML=items=>items.map(p=>'<article class="tx-row" id="p'+p.id+'" data-reply="'+(p.id===cue.id?0:1)+'"><div class="tx-card"><a class="tx-time" href="'+p.url+'"><time datetime="'+p.at+'"></time></a><p class="tx-text">'+p.text+'</p></div></article>').join('')
async function minuteTick(e,sent,{now=dec,context=[],archive=[],posts=[deadlinePost],alert=null,offline=false,queueLater=false,outcome='sent'}={}){
 const send=async job=>{sent.push(job);return {state:outcome,code:outcome==='sent'?'provider_accepted':'transport_uncertain'}}
 const fetcher=async url=>{
  if(url.endsWith('/api/feed')&&!offline)return Response.json(feed(posts,context,now))
  if(url.endsWith('/tibo/x')&&archive.length)return new Response(archiveHTML(archive))
  if(url.endsWith('/api/forecast'))return Response.json({latest_alert:alert})
  return new Response('unavailable',{status:503})
 }
 const before=e.NOTIFY_DB.queries
 await worker.scheduled({cron:'* * * * *'},e,{}, {now,fetcher,send})
 assert.ok(e.NOTIFY_DB.queries-before<=48,'free database budget')
 if(!queueLater&&e.BARK_QUEUE?.messages.length){
  const messages=e.BARK_QUEUE.messages.splice(0).flatMap(({body})=>[1,2].map(()=>({body,ack(){},retry(){}})))
  await consumeBarkBatch({messages},e,{now,send})
 }
}
for(const queue of [false,true]){
 const path=queue?'queue':'direct'
 test(path+': Dec 26 contextual countdown is immediate, once, and independent of completion',async()=>{
  const e=await setup({queue}),sent=[]
  await minuteTick(e,sent,{context:[ten,cue,fifteen],archive:[fifteen,ten,cue]})
  assert.equal(sent.length,1)
  assert.equal(sent[0].kind,'reminder')
  assert.equal(sent[0].event.id,ten.id)
  assert.equal(sent[0].event.scheduledAt,'2026-12-26T22:34:01.000Z')
  await minuteTick(e,sent,{now:dec+60000,context:[cue,fifteen,ten]})
  assert.equal(sent.length,1)
  const observed_at='2026-12-26T22:33:59.000Z'
  const alert={kind:'reset',state:'confirmed',id:deadlinePost.id,url:deadlinePost.url,source_at:deadlinePost.at,
   summary:'Global reset observed',confirmation_source:'operator_observed',observed_at}
  await minuteTick(e,sent,{now:Date.parse(observed_at)+500,context:[ten,cue,fifteen],alert})
  await minuteTick(e,sent,{now:Date.parse('2026-12-26T23:50:01Z'),alert})
  assert.deepEqual(sent.map(j=>j.kind),['reminder','alert'])
  assert.equal(sent[1].event.state,'confirmed')
  assert.ok(e.kv.records.filter(r=>[cue.id,fifteen.id,ten.id].includes(r.id)).every(r=>r.visibilityOnly&&r.category==='post'))
 })
}


const timelineClock=Date.parse('2026-12-30T01:49:04Z')
const rollout=record("We're going, will be propagated by 6pm PST.",'2138086935554113935',timelineClock-721000,
 {kind:'candidate',explicit_reset_claim:true})
const pastPreview=record('We will reset again tomorrow','2137714741552595054',timelineClock-25*3600000,
 {is_reply:true,replying_to:'other'})
const announced={id:rollout.id,url:rollout.url,summary:rollout.text,scope:'global',type:'reset',banked_grant:false,confirmed:true,preview:false,
 announced_at:rollout.at,source:'live',announcement_state:'announced',observation_result:'unknown'}
const measured={...announced,id:pastPreview.id,url:pastPreview.url,summary:pastPreview.text,confirmed:false,preview:true,source:'operator-observed',
 announced_at:iso(timelineClock-13000),observed_at:iso(timelineClock-13000),observation_result:'reset_observed'}
const confirmed={id:rollout.id,kind:'reset',state:'confirmed',source_at:rollout.at,summary:'Observed',url:rollout.url,
 confirmation_source:'operator_observed',observed_at:measured.observed_at}
async function replayTick(env,sent,{now=timelineClock,posts=[rollout,pastPreview],events=[measured,announced],alert={kind:'watch',state:'active'},outcome='sent',outage='',cron='* * * * *'}={}){
 const calls=[]
 const send=async job=>{sent.push({id:job.event.id,state:job.event.state,kind:job.kind,key:job.key,observedAt:job.event.observedAt});return {state:outcome}}
 const fetcher=async url=>{
  const path=new URL(url).pathname
  calls.push(path)
  if(path===outage)return new Response('down',{status:503})
  if(path==='/api/timeline')return Response.json({updated_at:iso(now),events})
  if(path==='/api/feed')return Response.json(feed(posts,[],now))
  if(path==='/api/forecast')return Response.json({latest_alert:alert})
  return new Response('not available',{status:503})
 }
 // The real reading arrived in minute nine, which now belongs to the archive slot.
 // These replays test what happens to a reading. The slot has its own test below.
 const scheduledTime=Math.floor(now/60000)%10===9?now-60000:now
 await worker.scheduled({cron,scheduledTime},env,{}, {now,fetcher,send})
 if(env.BARK_QUEUE?.messages.length){
  const messages=env.BARK_QUEUE.messages.splice(0).map(({body})=>({body,ack(){},retry(){}}))
  await consumeBarkBatch({messages},env,{now,send})
 }
 return calls
}
for(const queue of [false,true]){
 const path=queue?'queue':'direct'
 test(path+': December 30 split observation triggers one completion when latest_alert is a watch',async()=>{
  const e=await setup({queue}),sent=[]
  const calls=await replayTick(e,sent)
  assert.equal(sent.length,1)
  assert.equal(sent[0].observedAt,measured.observed_at)
  assert.equal(sent[0].state,'confirmed')
  assert.equal(sent[0].id,rollout.id)
  assert.equal(calls.filter(p=>p==='/api/timeline').length,1)
  await replayTick(e,sent,{now:timelineClock+60000,alert:confirmed})
  const done=record('Reset is complete.','2138086935554113999',timelineClock+101000)
  await replayTick(e,sent,{now:timelineClock+120000,posts:[done,rollout],alert:{...confirmed,id:pastPreview.id,url:pastPreview.url}})
  await replayTick(e,sent,{now:timelineClock+180000})
  assert.equal(sent.length,1)
  const body=await (await handleRequest(new Request('https://radar.test/api/feed'),e,{},timelineClock+180000)).json()
  assert.equal(body.resetConfirmation.observedAt,measured.observed_at)
 })
 test(path+': a delivered public announcement cannot suppress its first evidence of completion',async()=>{
  const e=await setup({queue}),sent=[]
  e.kv.records=[{id:rollout.id,url:rollout.url,postedAt:rollout.at,original:rollout.text,category:'reset',resetType:'automatic',textStatus:'mirror',explicitResetClaim:true}]
  e.kv.sources=[{name:'history',status:'ok',lastSuccessAt:iso(timelineClock-600000)}]
  await replayTick(e,sent,{now:timelineClock-600000,events:[announced]})
  assert.deepEqual(sent.map(x=>x.kind),['reset'])
  await replayTick(e,sent)
  await replayTick(e,sent,{now:timelineClock+60000,alert:confirmed})
  assert.deepEqual(sent.map(x=>x.kind),['reset','alert'])
  assert.equal(sent[1].state,'confirmed')
 })
}

test('the shared full-sync timeline is processed even if the ten-minute cron owns the permit',async()=>{
 const e=await setup(),sent=[]
 const now=timelineClock+60000
 const tick=async cron=>replayTick(e,sent,{now,cron,posts:[rollout,pastPreview]})
 const calls=[...await tick('* * * * *'),...await tick('*/10 * * * *')]
 assert.equal(calls.filter(p=>p==='/api/timeline').length,1)
 assert.equal(e.NOTIFY_DB.sql.prepare("SELECT count(*) n FROM bark_events WHERE kind='alert' AND state='pending'").get().n,1)
 await replayTick(e,sent,{now:now+60000})
 assert.equal(sent.length,1)
 assert.equal(sent[0].observedAt,measured.observed_at)
})
test('minute overlap and repeated timeline reads cannot redeliver a completion',async()=>{
 const e=await setup(),sent=[]
 const [a,b]=await Promise.all([replayTick(e,sent),replayTick(e,sent)])
 assert.equal([...a,...b].filter(p=>p==='/api/timeline').length,1)
 await replayTick(e,sent,{now:timelineClock+120000})
 assert.equal(sent.length,1)
})
test('a pending completion with an uncertain delivery cannot block later unrelated work or be pushed again',async()=>{
 const e=await setup(),sent=[]
 await replayTick(e,sent,{outcome:'unknown'})
 await replayTick(e,sent,{now:timelineClock+120000,alert:{...confirmed,id:pastPreview.id,url:pastPreview.url}})
 assert.equal(sent.length,1)
 assert.equal(e.NOTIFY_DB.sql.prepare("SELECT count(*) n FROM bark_events WHERE state IN ('pending','retry')").get().n,0)
})

for(const queue of [false,true]){
 const path=queue?'queue':'direct'
 test(path+': an uncertain completion stays terminal and does not hide a later timed plan',async()=>{
  const e=await setup({queue}),sent=[]
  await replayTick(e,sent,{outcome:'unknown'})
  const later=record('We will reset in 2 hours.','2138086935554114551',timelineClock+150000)
  await replayTick(e,sent,{now:timelineClock+120000,alert:{...confirmed,id:pastPreview.id,url:pastPreview.url}})
  await replayTick(e,sent,{now:timelineClock+180000,posts:[later,rollout]})
  await replayTick(e,sent,{now:timelineClock+300000,posts:[later,rollout]})
  assert.deepEqual(sent.map(x=>x.state),['confirmed','plan'])
  assert.equal(e.NOTIFY_DB.sql.prepare("SELECT count(*) n FROM bark_events WHERE state IN ('pending','retry')").get().n,0)
 })
 test(path+': the same provider record and timeline, in either order, send exactly once',async()=>{
  for(const first of ['alert','timeline','both']){
   const e=await setup({queue}),sent=[]
   await replayTick(e,sent,{events:first==='alert'?[]:[measured,announced],alert:first==='timeline'?null:confirmed})
   await replayTick(e,sent,{now:timelineClock+120000,alert:confirmed})
   await replayTick(e,sent,{now:timelineClock+180000,alert:confirmed})
   assert.equal(sent.length,1,first)
   assert.equal(sent[0].observedAt,measured.observed_at)
  }
 })
}

test('private dispatch readiness checks do not expose a key or change any subscription',async()=>{
 const e=await setup(),db=e.NOTIFY_DB.sql
 db.prepare("INSERT INTO bark_meta(name,value) SELECT 'owner-import:v1',device_hash FROM bark_subscriptions").run()
 const verify=async expected=>{
  const snapshot=db.prepare('SELECT * FROM bark_subscriptions').all()
  const status=await runVisitorBark(e,e.kv,{now:NOW,send:()=>assert.fail('readiness must not send')})
  assert.equal(status.ownerReady,expected)
  assert.equal(status.attempted,0)
  assert.deepEqual(db.prepare('SELECT * FROM bark_subscriptions').all(),snapshot)
  const data=await (await handleRequest(new Request('https://radar.test/api/feed'),e,{},NOW)).json()
  assert.equal(data.ownerReady,undefined)
 }
 await verify(true)
 db.exec('UPDATE bark_subscriptions SET reset_alerts=0')
 await verify(false)
 db.exec('UPDATE bark_subscriptions SET reset_alerts=1')
 db.prepare("INSERT INTO bark_daily SELECT device_hash,?,20 FROM bark_subscriptions").run(iso(NOW).slice(0,10))
 await verify(false)
})

for(const queue of [false,true]){
 const path=queue?'queue':'direct'
 test(path+': fresh observations survive upstream outages and never use the announcement as the measurement',async()=>{
  for(const outage of ['/api/forecast','/api/timeline','/api/feed']){
   const e=await setup({queue}),sent=[]
   const ordinary={...measured,id:rollout.id,url:rollout.url,preview:false,confirmed:true}
   await replayTick(e,sent,{events:[ordinary],alert:outage==='/api/timeline'?confirmed:null,outage})
   assert.deepEqual(sent.map(j=>j.observedAt),[measured.observed_at],outage)
  }
 })
 test(path+': no replay for old, ambiguous, future or credit-only observations and no delivery after opt-out',async()=>{
  for(const patch of [
   {events:[measured]}, {events:[announced]}, {events:[{...measured,observed_at:iso(timelineClock+1000)},announced]},
   {events:[{...measured,observed_at:iso(timelineClock-21600000),preview:false,confirmed:true}]},
   {events:[measured,announced,{...announced,id:record().id,url:record().url}]},
   {events:[{...measured,preview:false,confirmed:true,banked_grant:true}]},
   {events:[{...measured,preview:false,confirmed:true,scope:'team'}]},
   {posts:[{...rollout,explicit_reset_claim:false}]},
   {posts:[{...rollout,text:'Banked reset credits.'}]},
   {events:[{...measured,observation_result:'unknown'},announced]}
  ]){
   const e=await setup({queue}),sent=[]
   await replayTick(e,sent,patch)
   assert.equal(sent.filter(j=>j.state==='confirmed').length,0)
  }
  for (const reason of ['new-monitor','disabled','new-device']){
   const e=await setup({queue,baseline:reason!=='new-monitor'}),sent=[]
   if(reason==='disabled')e.NOTIFY_DB.sql.exec('UPDATE bark_subscriptions SET reset_alerts=0')
   if(reason==='new-device')e.NOTIFY_DB.sql.prepare('UPDATE bark_control SET baseline_at=?').run(timelineClock-100)
   await replayTick(e,sent)
   await replayTick(e,sent,{now:timelineClock+120000})
   assert.deepEqual(sent,[],reason)
  }
 })
 test(path+': fresh observation preempts an early reminder and still permits a later distinct reset',async()=>{
  const e=await setup({queue}),sent=[]
  const first=record('Reset in 30 minutes.',rollout.id,timelineClock-20*60000)
  const observation={...measured,id:first.id,url:first.url,preview:false,confirmed:true}
  await replayTick(e,sent,{posts:[first],events:[],now:timelineClock-19*60000})
  await replayTick(e,sent,{posts:[first],events:[observation]})
  await replayTick(e,sent,{posts:[first],events:[observation],now:timelineClock+120000})
  const second=record('Reset in 15 minutes.','2138086935554113999',timelineClock+180000)
  const next={...observation,id:second.id,url:second.url,observed_at:iso(timelineClock+240000)}
  await replayTick(e,sent,{posts:[second,first],events:[observation],now:timelineClock+180000})
  await replayTick(e,sent,{posts:[second,first],events:[next,observation],now:timelineClock+300000})
  assert.deepEqual(sent.map(j=>j.state),['plan','confirmed','plan','confirmed'])
 })
}

test('PST parser upgrades do not resend an unchanged plan already sent or possibly delivered',async()=>{
 for(const queue of [false,true])for(const state of ['sent','unknown','sending'])for(const tail of ['', ' More details.'.repeat(110)]){
  const e=await setup({queue}),now=Date.parse('2026-10-23T09:00:00Z'),p=record('Global reset tomorrow at 10am PST.'+tail,'2113492502355562875',Date.parse('2026-10-23T05:00:00Z'));
  const recipient=e.NOTIFY_DB.sql.prepare('SELECT device_hash FROM bark_subscriptions').get().device_hash;
  const old={id:p.id,original:p.text,postedAt:p.at,category:'schedule',scheduledAt:'2026-10-23T17:00:00.000Z',kind:'tweet',tweetClass:'plan'};
  e.NOTIFY_DB.sql.prepare("INSERT INTO bark_events(recipient,event_key,kind,payload,state,available,created,updated) VALUES(?,?,'alert',?,?,?,?,?)").run(recipient,`reset:${p.id}:plan:${old.scheduledAt}`,JSON.stringify(old),state,now-60000,now-60000,now-60000);
  e.NOTIFY_DB.sql.prepare('INSERT INTO bark_meta VALUES(?,?)').run('tibo-posts:seen:'+p.id,String(now-60000));
  let sends=0;const send=async()=>{sends++;return {state:'sent'};};
  await worker.scheduled({cron:'* * * * *'},e,{}, {now,...source(feed([p],[],now)),send});
  if(queue){const rows=e.NOTIFY_DB.sql.prepare("SELECT recipient,event_key FROM bark_events WHERE state IN('pending','retry')").all();await consumeBarkBatch({messages:rows.map(r=>({body:{recipient:r.recipient,eventKey:r.event_key},ack(){},retry(){}}))},e,{now,send});}
  assert.equal(sends,0,'Parser-only time correction must not resend the same plan');
 }
});

test('a previously unclassified before-deadline reply is recovered once without changing subscribers',async()=>{
 const e=await setup(),now=Date.parse('2026-10-23T09:00:00Z');
 const parent=record('Day 18/ Decisions API is GA. But yes… that’s a reset!','2113492187770175603',Date.parse('2026-10-23T04:46:19Z'),{kind:'candidate'});
 const child=record('Landing tomorrow before 10am PST together with a small ship.','2113492502355562875',Date.parse('2026-10-23T04:47:34Z'),{kind:'candidate',is_reply:true,replying_to:'thsottiaux',in_reply_to_tweet_id:parent.id});
 const before=e.NOTIFY_DB.sql.prepare('SELECT * FROM bark_subscriptions').all();
 for(const p of [parent,child])e.NOTIFY_DB.sql.prepare('INSERT INTO bark_meta VALUES(?,?)').run('tibo-posts:seen:'+p.id,String(now-60000));
 const sent=[],upstream=source(feed([child,parent],[],now)),send=async job=>{sent.push(job);return {state:'sent',code:'provider_accepted'};};
 await worker.scheduled({cron:'* * * * *'},e,{}, {now,...upstream,send});
 assert.equal(sent.length,1);assert.equal(sent[0].event.scheduledAt,'2026-10-23T18:00:00.000Z');
 await worker.scheduled({cron:'* * * * *'},e,{}, {now:now+60000,...upstream,send});
 assert.equal(sent.length,1);
 const after=e.NOTIFY_DB.sql.prepare('SELECT * FROM bark_subscriptions').all();
 for(let i=0;i<before.length;i++)for(const field of ['device_hash','device_cipher','token_hash','reset_alerts','forecast_alerts','threshold','language'])assert.equal(after[i][field],before[i][field]);
});

test('full-text digests preserve a genuine schedule edit after the notification excerpt',async()=>{
 const e=await setup(),now=Date.parse('2026-10-23T09:00:00Z'),intro='Some release details. '.repeat(60),oldText=intro+'Global reset tomorrow at 9am PST.',newText=intro+'Global reset tomorrow at 10am PST.';
 const p=record(newText,'2113492502355562875',Date.parse('2026-10-23T05:00:00Z')),recipient=e.NOTIFY_DB.sql.prepare('SELECT device_hash FROM bark_subscriptions').get().device_hash;
 const old={id:p.id,original:oldText.slice(0,1000),sourceTextDigest:await digest(oldText),postedAt:p.at,category:'schedule',scheduledAt:'2026-10-23T17:00:00.000Z'};
 e.NOTIFY_DB.sql.prepare("INSERT INTO bark_events(recipient,event_key,kind,payload,state,available,created,updated) VALUES(?,?,'reset',?,'sent',?,?,?)").run(recipient,`reset:${p.id}:plan:${old.scheduledAt}`,JSON.stringify(old),now-60000,now-60000,now-60000);
 const sent=[];await worker.scheduled({cron:'* * * * *'},e,{}, {now,...source(feed([p],[],now)),send:async job=>{sent.push(job);return {state:'sent'};}});
 assert.equal(sent.length,1);assert.equal(sent[0].event.sourceTextDigest,await digest(newText));
});

test('fresh completion evidence with old publication time reaches newer subscribers and upgrades the page',async()=>{
 const e=await setup(),p=record('We will reset in 12 hours.','2111492738025959922',NOW-8*3600000),sent=[];
 const observed={id:p.id,url:p.url,kind:'reset',state:'confirmed',source_at:p.at,confirmation_source:'operator_observed',observed_at:iso(NOW-1000),summary:'Observed'};
 await discoverCodexReset(e,{now:NOW,...source(feed(),observed)});
 await runVisitorBark(e,e.kv,{now:NOW,send:async j=>{sent.push(j);return {state:'sent'};}});assert.equal(sent.length,1);
 const official={...observed,source_at:iso(NOW-9*3600000),confirmation_source:'tibo_confirmed',confirmed_at:iso(NOW+1000),confirmation_url:p.url};
 await discoverCodexReset(e,{now:NOW+60000,...source(feed(),official)});
 const response=await handleRequest(new Request('https://radar.test/api/feed'),e,{},NOW+60000);
 assert.equal((await response.json()).resetConfirmation.confirmationSource,'tibo_confirmed');
});

test('public feed projects retained D1 completion even when KV still contains only the plan',async()=>{
 const e=await setup(),p=record();await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([p])),log});
 const snapshot=structuredClone(e.kv),done=record('The reset is complete.','2117536046041595905',NOW+1000);
 await tweets.discoverTiboPosts(e,{now:NOW+60000,...source(feed([done,p])),log});e.RADAR.get=async()=>snapshot;
 const body=await(await handleRequest(new Request('https://radar.test/api/feed'),e,{},NOW+60000)).json();
 assert.ok(body.posts.some(r=>r.id===done.id&&r.completionNotice));
});

test('late completion of the same plan is deduplicated while a new plan still completes',async()=>{
 for(const queue of [false,true]){
  const e=await setup({queue}),p=record('We will reset in 12 hours.');await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([p])),log});
  const alert={id:p.id,url:p.url,kind:'reset',state:'confirmed',source_at:iso(NOW+1000),confirmation_source:'operator_observed',observed_at:iso(NOW+1000),summary:'Observed'},sent=[];
  const send=async j=>{sent.push(j);return {state:'sent',code:'provider_accepted'};};
  const dispatch=async time=>{await runVisitorBark(e,e.kv,{now:time,send});if(queue){const rows=e.NOTIFY_DB.sql.prepare("SELECT recipient,event_key FROM bark_events WHERE state IN('pending','retry')").all();await consumeBarkBatch({messages:rows.map(r=>({body:{recipient:r.recipient,eventKey:r.event_key},ack(){},retry(){}}))},e,{now:time,send});}};
  await discoverCodexReset(e,{now:NOW+60000,...source(feed([p]),alert)});await dispatch(NOW+60000);assert.equal(sent.length,1);
  const late=NOW+7*3600000,done=record('The reset is complete.','2117536046041595905',late-1000,{is_reply:true,replying_to:'thsottiaux',in_reply_to_tweet_id:p.id});
  await tweets.discoverTiboPosts(e,{now:late,...source(feed([done,p],[],late)),log});await dispatch(late);assert.equal(sent.length,1,'same reset must not send twice after six hours');
  const next=record('We will reset in 2 hours.','2117536046041595906',late+60000),nextDone=record('The reset is complete.','2117536046041595907',late+120000,{is_reply:true,replying_to:'thsottiaux',in_reply_to_tweet_id:next.id});
  await tweets.discoverTiboPosts(e,{now:late+180000,...source(feed([nextDone,next,done,p],[],late+180000)),log});await dispatch(late+180000);assert.equal(sent.length,2,'a distinct next reset needs its own completion');
 }
});

test('legacy-only completion for a distinct known plan is not covered by the previous reset',async()=>{
 for(const queue of [false,true]){
  const e=await setup({queue}),db=e.NOTIFY_DB.sql,recipient=db.prepare('SELECT device_hash FROM bark_subscriptions').get().device_hash;
  const prior={id:'2117536046041595999',resetPlanId:'2117536046041595998',kind:'reset',state:'confirmed',sourceAt:iso(NOW-1000)};
  db.prepare("INSERT INTO bark_events(recipient,event_key,kind,payload,state,available,created,updated) VALUES(?,'prior','alert',?,'sent',?,?,?)").run(recipient,JSON.stringify(prior),NOW-1000,NOW-1000,NOW-1000);
  db.prepare("INSERT INTO bark_meta VALUES('codex-reset:last-ok',?)").run(String(NOW));
  const p={id:'2117536046041595904',url:'https://x.com/thsottiaux/status/2117536046041595904',postedAt:iso(NOW-2000),original:'We will reset in 2 hours.',textStatus:'mirror',category:'schedule',resetType:'automatic'},done={...p,id:'2117536046041595905',url:'https://x.com/thsottiaux/status/2117536046041595905',postedAt:iso(NOW-500),original:'The reset is complete.',category:'reset',completionNotice:true};
  await e.RADAR.put('public-v1',JSON.stringify({...e.kv,records:[done,p]}));let sends=0;
  const send=async()=>{sends++;return {state:'sent'};};await runVisitorBark(e,e.kv,{now:NOW,send});
  if(queue){const rows=db.prepare("SELECT recipient,event_key FROM bark_events WHERE state IN('pending','retry')").all();await consumeBarkBatch({messages:rows.map(r=>({body:{recipient:r.recipient,eventKey:r.event_key},ack(){},retry(){}}))},e,{now:NOW,send});}
  assert.equal(sends,1);
 }
});
test('ordinary posts update the website once, never add Bark events, and repeated minutes do not write KV',async()=>{
 const e=await setup(),p=record('Working on something fun.');p.kind='other';const context={id:'2117536046041595905',url:'https://x.com/thsottiaux/status/2117536046041595905',text:'A daily reply',at:iso(NOW-500),visibility_only:true,display_kind:'context'};
 const upstream=source(feed([p],[context]));await tweets.discoverTiboPosts(e,{now:NOW,...upstream,log});assert.equal(e.writes,1);assert.equal(e.kv.records.length,2);assert.equal(e.NOTIFY_DB.sql.prepare('SELECT count(*) n FROM bark_events').get().n,0);
 await tweets.discoverTiboPosts(e,{now:NOW+60000,...upstream,log});assert.equal(e.writes,1);
});
test('one minute scheduled call discovers and sends a new plan without waiting for KV propagation',async()=>{
 const e=await setup(),upstream=source(feed([record()])),sent=[];const originalGet=e.RADAR.get;e.RADAR.get=async()=>({records:[],sources:[]});
 await worker.scheduled({cron:'* * * * *'},e,{}, {now:NOW,...upstream,send:async job=>{sent.push(job);return {state:'sent',code:'provider_accepted'};}});e.RADAR.get=originalGet;
 assert.equal(sent.length,1);assert.equal(sent[0].kind,'alert');assert.match(sent[0].key,/^reset:2117536046041595904:plan:/);assert.equal(sent[0].event.tweetClass,'plan');
 const after=e.NOTIFY_DB.sql.prepare('SELECT state FROM bark_events').get();assert.equal(after.state,'sent');
 await tweets.discoverTiboPosts(e,{now:NOW+60000,...upstream,log});await runVisitorBark(e,{...e.kv,records:mergeRecords(e.kv.records)},{now:NOW+60000,send:()=>assert.fail('Duplicate plan')});
});
test('queue configuration enqueues references within the same scheduled call',async()=>{
 const e=await setup({queue:true}),upstream=source(feed([record()]));await worker.scheduled({cron:'* * * * *'},e,{}, {now:NOW,...upstream});assert.equal(e.BARK_QUEUE.messages.length,1);assert.ok(e.BARK_QUEUE.messages[0].body.eventKey.includes(':plan:'));
});
test('a new deployment fences past tweets while still displaying them',async()=>{
 const e=await setup({baseline:false}),upstream=source(feed([record()]));await tweets.discoverTiboPosts(e,{now:NOW,...upstream,log});assert.equal(e.kv.records.length,1);assert.equal(e.NOTIFY_DB.sql.prepare('SELECT count(*) n FROM bark_events').get().n,0);await runVisitorBark(e,e.kv,{now:NOW,send:()=>assert.fail('Historical plan replayed through legacy path')});assert.equal(e.NOTIFY_DB.sql.prepare('SELECT count(*) n FROM bark_events').get().n,0);
});
test('upgrading an active monitor catches a plan published before the first new-code run exactly once',async()=>{
 for(const oldFeatureFence of [false,true]){
  const e=await setup(),db=e.NOTIFY_DB.sql;
  db.prepare("DELETE FROM bark_meta WHERE name='tibo-posts:baseline:v1'").run();
  if(oldFeatureFence)db.prepare('INSERT INTO bark_meta VALUES(?,?)').run('tibo-posts:baseline:v1',String(NOW-144469));
  const parent=record('Day 13/ Le limit reset','2111492673890824348',NOW-300000),plan=record('Landing sometime today by EOD PST','2111492738025959922',NOW-288938,{is_reply:true,replying_to:'thsottiaux',in_reply_to_tweet_id:parent.id}),upstream=source(feed([plan,parent])),sent=[];
  const prefs=db.prepare('SELECT reset_alerts,forecast_alerts,threshold,language,token_hash,device_cipher,revision FROM bark_subscriptions').all();
  for(const now of [NOW,NOW+60000,NOW+120000])await worker.scheduled({cron:'* * * * *'},e,{}, {now,...upstream,send:async j=>{sent.push(j);return {state:'sent',code:'provider_accepted'};}});
  assert.equal(sent.length,1);assert.equal(sent[0].event.id,'2111492738025959922');assert.equal(sent[0].event.tweetClass,'plan');
  assert.equal(db.prepare("SELECT count(*) n FROM bark_events WHERE state='sent'").get().n,1);
  assert.equal(db.prepare("SELECT code FROM bark_events WHERE state='cancelled'").get().code,'superseded_by_plan');
  assert.deepEqual(db.prepare('SELECT reset_alerts,forecast_alerts,threshold,language,token_hash,device_cipher,revision FROM bark_subscriptions').all(),prefs);
 }
});

test('upgrade recovery does not replay a plan already sent by the legacy path or notify a later subscriber',async()=>{
 const e=await setup({count:2}),db=e.NOTIFY_DB.sql,p=record(),upstream=source(feed([p]));
 await tweets.discoverTiboPosts(e,{now:NOW,...upstream,log});
 db.prepare("UPDATE bark_events SET kind='reset',state='sent',attempts=1,code='provider_accepted'").run();
 db.prepare("DELETE FROM bark_meta WHERE name LIKE 'tibo-posts:seen:%'").run();
 db.prepare("UPDATE bark_meta SET value=? WHERE name='tibo-posts:baseline:v1'").run(String(NOW));
 const devices=db.prepare('SELECT device_hash FROM bark_subscriptions ORDER BY device_hash').all();
 db.prepare('DELETE FROM bark_events WHERE recipient=?').run(devices[1].device_hash);
 db.prepare('UPDATE bark_control SET baseline_at=? WHERE id=?').run(NOW,devices[1].device_hash);
 await worker.scheduled({cron:'* * * * *'},e,{}, {now:NOW+60000,...upstream,send:()=>assert.fail('Already notified or subscribed after the post')});
 const rows=db.prepare('SELECT kind,state,attempts FROM bark_events').all();assert.equal(rows.length,1);assert.equal(rows[0].state,'sent');assert.equal(rows[0].attempts,1);
});

test('legacy fallback uses the active monitor start when an upgrade feed read fails',async()=>{
 const e=await setup(),db=e.NOTIFY_DB.sql,p=record();
 await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([p])),log});db.prepare('DELETE FROM bark_events').run();
 db.prepare("UPDATE bark_meta SET value=? WHERE name='tibo-posts:baseline:v1'").run(String(NOW));
 const sent=[];await worker.scheduled({cron:'* * * * *'},e,{}, {now:NOW+60000,fetcher:async()=>new Response('Unavailable',{status:503}),send:async j=>{sent.push(j);return {state:'sent',code:'provider_accepted'};}});
 assert.equal(sent.length,1);assert.equal(sent[0].event.id,p.id);
});

test('a failed or throttled first feed read still fences historical KV plans',async()=>{
 for(const throttled of [false,true]){const e=await setup({baseline:false}),p=record(),r={id:p.id,url:p.url,postedAt:p.at,original:p.text,textStatus:'mirror',textSource:'https://codex-reset.com/api/feed',category:'post'};await e.RADAR.put('public-v1',JSON.stringify({...e.kv,records:[r]}));
  if(throttled)for(const path of ['/api/feed','/tibo/x'])e.NOTIFY_DB.sql.prepare('INSERT INTO bark_meta VALUES(?,?)').run('codex-reset:attempt:'+path,String(NOW));
  await worker.scheduled({cron:'* * * * *'},e,{}, {now:NOW,fetcher:async()=>new Response('Unavailable',{status:503}),send:()=>assert.fail('History replayed after first-read failure')});assert.equal(e.NOTIFY_DB.sql.prepare('SELECT count(*) n FROM bark_events').get().n,0);assert.ok(e.NOTIFY_DB.sql.prepare("SELECT value FROM bark_meta WHERE name='tibo-posts:baseline:v1'").get());
 }
});
test('strong provider labels never turn replies to other people into alerts; missing parents can arrive later',async()=>{
 const e=await setup(),other=record('Global reset by EOD.','2117536046041595907',NOW-500,{is_reply:true,replying_to:'poteto'}),parent=record('Loading a banked reset.','2117536046041595908',NOW-2000),child=record('Will be there by EOD PST.','2117536046041595909',NOW-1000,{is_reply:true,replying_to:'thsottiaux',in_reply_to_tweet_id:parent.id});
 enableCards(e);
 const logs=[];await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([other,child])),log:r=>logs.push(r)});assert.equal(e.NOTIFY_DB.sql.prepare('SELECT count(*) n FROM bark_events').get().n,0);assert.ok(logs.some(l=>l.reason==='reply_to_other'));assert.ok(logs.some(l=>l.reason==='parent_missing'));
 await tweets.discoverTiboPosts(e,{now:NOW+60000,...source(feed([other,child,parent])),log});const event=JSON.parse(e.NOTIFY_DB.sql.prepare('SELECT payload FROM bark_events').get().payload);assert.equal(event.tweetClass,'plan');assert.equal(event.scope,'banked');assert.equal(e.kv.records.length,3);
});
test('cancelled and superseded fast plans are not sent before the slow KV path catches up',async()=>{
 for(const cancelled of [true,false]){const e=await setup(),first=record(),next=record(cancelled?'The reset is cancelled.':'We will reset in 5 hours.','2117536046041595909',NOW+1000);
  await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([first])),log});await tweets.discoverTiboPosts(e,{now:NOW+60000,...source(feed([next,first])),log});const sent=[];await runVisitorBark(e,{records:[],sources:[]},{now:NOW+60000,send:async j=>{sent.push(j);return {state:'sent'};}});assert.equal(sent.length,cancelled?0:1);if(!cancelled)assert.equal(sent[0].event.id,next.id);
 }
});
test('KV failure cannot prevent direct D1 alert delivery',async()=>{
 const e=await setup(),upstream=source(feed([record()])),sent=[];e.RADAR.get=async()=>{throw new Error('KV temporarily unavailable');};await worker.scheduled({cron:'* * * * *'},e,{}, {now:NOW,...upstream,send:async j=>{sent.push(j);return {state:'sent'};}});assert.equal(sent.length,1);
});
test('a self-reply inherits a parent from the preceding minute even when KV is unavailable',async()=>{
 const e=await setup(),parent=record('Loading a banked reset.','2117536046041595908',NOW-2000),child=record('Will be there by EOD PST.','2117536046041595909',NOW-1000,{is_reply:true,replying_to:'thsottiaux',in_reply_to_tweet_id:parent.id});enableCards(e);await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([parent])),log});e.RADAR.get=async()=>{throw new Error('KV unavailable');};const sent=[];await worker.scheduled({cron:'* * * * *'},e,{}, {now:NOW+60000,...source(feed([child])),send:async j=>{sent.push(j);return {state:'sent'};}});assert.equal(sent.length,1);assert.equal(sent[0].event.scope,'banked');
});
test('a legacy reset sent first covers the subsequent completion tweet and provider event',async()=>{
 for(const measured of [false,true]){const e=await setup(),post=record('The reset is complete.'),recipient=e.NOTIFY_DB.sql.prepare('SELECT device_hash FROM bark_subscriptions').get().device_hash;
  e.NOTIFY_DB.sql.prepare("INSERT INTO bark_events(recipient,event_key,kind,payload,state,available,created,updated) VALUES(?,?,'reset',?,'sent',?,?,?)").run(recipient,'reset:'+post.id,JSON.stringify({id:post.id,category:'reset'}),NOW-1000,NOW-1000,NOW-1000);
  if(measured){const alert={id:post.id,kind:'reset',state:'confirmed',source_at:post.at,summary:'Observed reset',url:post.url,confirmation_source:'operator_observed',observed_at:post.at};await discoverCodexReset(e,{now:NOW,...source(feed(),alert)});}else await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([post])),log});
  await runVisitorBark(e,e.kv,{now:NOW,send:()=>assert.fail('Duplicate completion after legacy reset')});assert.equal(e.NOTIFY_DB.sql.prepare("SELECT code FROM bark_events WHERE kind='alert'").get().code,'covered_by_earlier_alert');
 }
});
test('two Queue consumers cannot send two confirmations concurrently',async()=>{
 const e=await setup({queue:true}),first=record('The reset is complete.'),second=record('All propagated.','2117536046041595909',NOW-500);await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([first,second])),log});const rows=e.NOTIFY_DB.sql.prepare("SELECT recipient,event_key FROM bark_events WHERE kind='alert'").all(),message=r=>({body:{recipient:r.recipient,eventKey:r.event_key},ack(){},retry(){}});let release,started;const gate=new Promise(r=>release=r),begin=new Promise(r=>started=r),sent=[];
 const one=consumeBarkBatch({messages:[message(rows[0])]},e,{now:NOW,send:async j=>{sent.push(j);started();await gate;return {state:'sent'};}});await begin;await consumeBarkBatch({messages:[message(rows[1])]},e,{now:NOW,send:()=>assert.fail('Concurrent completion')});release();await one;await consumeBarkBatch({messages:[message(rows[1])]},e,{now:NOW+60000,send:()=>assert.fail('Completion already covered')});assert.equal(sent.length,1);assert.equal(e.NOTIFY_DB.sql.prepare("SELECT code FROM bark_events WHERE kind='alert' AND state='cancelled'").get().code,'covered_by_earlier_alert');
});
test('a prior completion cannot block a valid legacy plan with no completion flag',async()=>{
 for(const queue of [false,true]){const e=await setup({queue}),p=record();await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([p])),log});e.NOTIFY_DB.sql.prepare("UPDATE bark_events SET kind='reset'").run();const row=e.NOTIFY_DB.sql.prepare('SELECT * FROM bark_events').get();
  e.NOTIFY_DB.sql.prepare("INSERT INTO bark_events(recipient,event_key,kind,payload,state,available,created,updated) VALUES(?,'previous','alert',?,'sent',?,?,?)").run(row.recipient,JSON.stringify({kind:'reset',state:'confirmed',id:'2117536046041595998',sourceAt:iso(NOW-60000)}),NOW-60000,NOW-60000,NOW-60000);
  const sent=[],send=async j=>{sent.push(j);return {state:'sent'};};if(queue)await consumeBarkBatch({messages:[{body:{recipient:row.recipient,eventKey:row.event_key},ack(){},retry(){}}]},e,{now:NOW,send});else await runVisitorBark(e,e.kv,{now:NOW,send});assert.equal(sent.length,1);assert.equal(sent[0].event.category,'schedule');
 }
});
test('all endpoint budgets are shared with slow collection in both concurrent orders',async()=>{
 for(const slowFirst of [false,true]){const e=await setup(),upstream=source(feed()),collect=async({codexRequest,now})=>{await Promise.allSettled(['/api/feed','/tibo/x','/api/forecast'].map(codexRequest));return {records:[],sources:[],checkedAt:now};};
  const slow=()=>syncPublic(e,{now:NOW,collect,fetcher:upstream.fetcher}),fast=()=>worker.scheduled({cron:'* * * * *'},e,{}, {now:NOW,...upstream});
  await Promise.all(slowFirst?[slow(),fast()]:[fast(),slow()]);for(const path of ['/api/feed','/tibo/x','/api/forecast'])assert.equal(upstream.calls.filter(u=>u.endsWith(path)).length,1,path);
 }
});
test('completion tweet and measured confirmation deliver once in either arrival order',async()=>{
 for(const tweetFirst of [true,false]){const e=await setup(),post=record('The reset is complete.'),alert={id:'2117536046041595999',kind:'reset',state:'confirmed',source_at:iso(NOW-500),summary:'Observed reset',url:'https://x.com/thsottiaux/status/2117536046041595999',confirmation_source:'operator_observed',observed_at:iso(NOW-500)},sent=[];
  const send=async j=>{sent.push(j);return {state:'sent',code:'provider_accepted'};};
  if(tweetFirst)await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([post])),log});else await discoverCodexReset(e,{now:NOW,...source(feed(),alert)});
  await runVisitorBark(e,e.kv,{now:NOW,send});
  if(tweetFirst)await discoverCodexReset(e,{now:NOW+60000,...source(feed(),alert)});else await tweets.discoverTiboPosts(e,{now:NOW+60000,...source(feed([post])),log});
  await runVisitorBark(e,e.kv,{now:NOW+60000,send});assert.equal(sent.length,1);assert.equal(e.NOTIFY_DB.sql.prepare("SELECT code FROM bark_events WHERE kind='alert' AND state='cancelled'").get().code,'covered_by_earlier_alert');
 }
});
test('a thread plan supersedes pending commitment, but adds detail after an already sent commitment',async()=>{
 for(const alreadySent of [false,true]){const e=await setup(),parent=record('Day 8/ Reset'),plan=record('Landing within the next 2 hours','2117536046041595905',NOW-500,{is_reply:true,replying_to:'THSOTTIAUX',in_reply_to_tweet_id:parent.id});
  if(alreadySent){await tweets.discoverTiboPosts(e,{now:NOW-100,...source(feed([parent])),log});await runVisitorBark(e,e.kv,{now:NOW-100,send:async()=>({state:'sent'})});}
  await tweets.discoverTiboPosts(e,{now:alreadySent?NOW+60000:NOW,...source(feed([plan,parent])),log});const rows=e.NOTIFY_DB.sql.prepare('SELECT event_key,state,code FROM bark_events ORDER BY created').all();assert.equal(rows.find(r=>r.event_key.endsWith('commitment')).state,alreadySent?'sent':'cancelled');if(!alreadySent)assert.equal(rows.find(r=>r.event_key.endsWith('commitment')).code,'superseded_by_plan');assert.equal(rows.find(r=>r.event_key.includes(':plan:')).state,'pending');
 }
});
test('complete minute cron respects Free D1 budget with many records and multiple recipients',async t=>{
 const e=await setup({count:5}),rows=Array.from({length:1000},(_,i)=>record('The reset is complete.',String(2117536046041595900n+BigInt(i)),NOW-1000-i)),upstream=source(feed(rows)),sent=[];
 const before=e.NOTIFY_DB.queries;await worker.scheduled({cron:'* * * * *'},e,{}, {now:NOW,...upstream,send:async j=>{sent.push(j);return {state:'sent'};}});const used=e.NOTIFY_DB.queries-before;assert.ok(used<=48,used+' queries');assert.ok(sent.length>=1);t.diagnostic('Minute D1 queries: '+used);
});

test('confirmed provider events reach the public page without KV writes or duplicate Bark sends',async()=>{
 const e=await setup(),p=record(),sent=[],send=async j=>{sent.push(j);return {state:'sent',code:'provider_accepted'};};
 await worker.scheduled({cron:'* * * * *'},e,{}, {now:NOW,...source(feed([p])),send});const writes=e.writes;
 const alert={id:p.id,kind:'reset',state:'confirmed',source_at:iso(NOW+30000),summary:'Observed reset; awaiting Tibo',url:p.url,confirmation_source:'operator_observed',observed_at:iso(NOW+30000)};
 for(const now of [NOW+60000,NOW+120000])await worker.scheduled({cron:'* * * * *'},e,{}, {now,...source(feed([p]),alert),send});
 const response=await handleRequest(new Request('https://radar.test/api/feed'),e,{},NOW+120000),body=await response.json();assert.equal(response.status,200);assert.equal(body.resetConfirmation.confirmationSource,'operator_observed');assert.equal(body.resetConfirmation.id,p.id);assert.equal(e.writes,writes);assert.equal(sent.length,2);assert.equal(sent.filter(j=>j.kind==='alert'&&j.event.state==='confirmed').length,1);
});

test('an older provider observation cannot downgrade the same event after Tibo confirmation',async()=>{
 const e=await setup(),p=record(),observed={id:p.id,kind:'reset',state:'confirmed',source_at:iso(NOW-1000),summary:'Observed reset',url:p.url,confirmation_source:'operator_observed',observed_at:iso(NOW-1000)},official={...observed,confirmation_source:'tibo_confirmed',confirmed_at:iso(NOW+1000),confirmation_url:p.url};
 for(const [index,alert] of [observed,official,observed].entries())await discoverCodexReset(e,{now:NOW+index*60000,...source(feed(),alert)});
 const response=await handleRequest(new Request('https://radar.test/api/feed'),e,{},NOW+120000);assert.equal((await response.json()).resetConfirmation.confirmationSource,'tibo_confirmed');
});
function enableCards(e){
 e.NOTIFY_DB.sql.prepare("INSERT INTO bark_meta(name,value) SELECT 'card-prefs:'||device_hash,? FROM bark_subscriptions").run(JSON.stringify({codexCards:NOW-3000}));
}

async function dispatchMock(e,now,sent){
 const send=async job=>{sent.push(job);return {state:'sent',code:'provider_accepted'};};
 await runVisitorBark(e,e.kv,{now,send});
 if(e.BARK_QUEUE?.messages.length){
  const messages=e.BARK_QUEUE.messages.splice(0).map(({body})=>({body,ack(){},retry(){}}));
  const result=await consumeBarkBatch({messages},e,{now,send});
  assert.ok(result.d1Queries<=48);
 }
}
for(const queue of [false,true]){
 const path=queue?'Queue':'direct';
 test(path+' ignores a generic provider confirmation attached to a banked-only post',async()=>{
  for(const cards of [true,false]){
   const e=await setup({queue}),sent=[],p=record('Banked reset is online');
   if(cards)enableCards(e);
   const alert={id:p.id,kind:'reset',state:'confirmed',source_at:p.at,summary:'Observed reset',url:p.url,confirmation_source:'operator_observed',observed_at:p.at};
   await discoverCodexReset(e,{now:NOW,...source(feed(),alert)});
   await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([p])),log});
   await dispatchMock(e,NOW,sent);
   await dispatchMock(e,NOW+60000,sent);
   assert.deepEqual(sent.map(j=>j.event.kind),cards?['tweet']:[]);
  }
 });
 test(path+' keeps distinct global and banked completions in both orders',async()=>{
  for(const cardFirst of [true,false]){
   const e=await setup({queue}),sent=[];enableCards(e);
   const card='The banked reset is complete.',global='The reset is complete.';
   const first=record(cardFirst?card:global),next=record(cardFirst?global:card,'2117536046041595909',NOW+59000);
   await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([first])),log});
   await dispatchMock(e,NOW,sent);
   await tweets.discoverTiboPosts(e,{now:NOW+60000,...source(feed([next,first],[],NOW+60000)),log});
   await dispatchMock(e,NOW+60000,sent);
   await dispatchMock(e,NOW+120000,sent);
   assert.deepEqual(sent.map(j=>j.event.id),[first.id,next.id]);
  }
 });
 test(path+' shares the grant key across feed and history, including the old commitment key',async()=>{
  for(const order of ['feed-first','history-first','legacy']){
   const e=await setup({queue}),sent=[],p=record('Banked reset is online');enableCards(e);
   const addHistory=()=>e.kv.records=[{id:p.id,url:p.url,original:p.text,postedAt:p.at,category:'reset',resetType:'banked'}];
   if(order==='history-first')addHistory();
   else await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([p])),log});
   await dispatchMock(e,NOW,sent);
   if(order==='legacy')e.NOTIFY_DB.sql.prepare("UPDATE bark_events SET event_key=?").run('alert:tweet:'+p.id+':commitment');
   if(order==='history-first')await tweets.discoverTiboPosts(e,{now:NOW+60000,...source(feed([p],[],NOW+60000)),log});
   else addHistory();
   await dispatchMock(e,NOW+60000,sent);
   await dispatchMock(e,NOW+120000,sent);
   assert.deepEqual(sent.map(j=>j.event.id),[p.id],order);
  }
 });
 test(path+' delivers a mixed announcement once through either opt-in, and a pure grant only with consent',async()=>{
  for(const resets of [false,true])for(const cards of [false,true])for(const mode of ['mixed-history','mixed-plan','pure']){
   const e=await setup({queue}),sent=[];
   if(cards)enableCards(e);
   if(!resets)e.NOTIFY_DB.sql.prepare('UPDATE bark_subscriptions SET reset_alerts=0').run();
   if(mode==='mixed-history'){
    const p=record('A public reset','2071740419030053227');
    e.kv.records=[{id:p.id,url:p.url,original:p.text,postedAt:p.at,category:'reset',resetType:'automatic',resetTypes:['automatic','banked']}];
   }else{
    const p=record(mode==='pure'?'Banked reset is online':'Global reset and banked reset in 2 hours.');
    await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([p])),log});
   }
   await dispatchMock(e,NOW,sent);await dispatchMock(e,NOW+60000,sent);
   assert.equal(sent.length,Number(cards||resets&&mode!=='pure'),JSON.stringify({resets,cards,mode}));
  }
 });
 test(path+' keeps the global reminder even if a late grant targets the same time',async()=>{
  const e=await setup({queue}),sent=[];enableCards(e);
  const global=record('We will reset in 1 hour.');
  const later=NOW+51*60000,card=record('The banked reset will happen in 9 minutes.','2117536046041595909',later-1000);
  await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([global])),log});
  await dispatchMock(e,NOW,sent);
  await tweets.discoverTiboPosts(e,{now:later,...source(feed([card,global],[],later)),log});
  await dispatchMock(e,later,sent);
  await dispatchMock(e,later+60000,sent);
  assert.deepEqual(sent.filter(j=>j.kind==='reminder').map(j=>j.event.id),[global.id]);
 });
 test(path+' keeps concurrent global and banked plans separate',async()=>{
  const e=await setup({queue}),sent=[];enableCards(e);
  const global=record('We will reset in 1 hour.',undefined,NOW-2000);
  const card=record('The banked reset will happen in 2 hours.','2117536046041595909');
  await tweets.discoverTiboPosts(e,{now:NOW,...source(feed([card,global])),log});
  await dispatchMock(e,NOW,sent);await dispatchMock(e,NOW+60000,sent);
  assert.deepEqual(sent.map(j=>j.event.id).sort(),[global.id,card.id]);
  const later=NOW+50*60000;
  e.kv.sources=[{status:'ok',lastSuccessAt:iso(later)}];
  await dispatchMock(e,later,sent);
  assert.deepEqual(sent.slice(2).map(j=>[j.kind,j.event.id]),[['reminder',global.id]]);
 });
}

test('cron jitter never skips a minute, and the archive still gets its timeline slot',async()=>{
 const e=await setup(),start=Date.parse('2026-10-17T16:00:00Z'),calls=[],quiet=()=>{}
 const fetcher=async url=>{
  calls.push([url,clock])
  if(url.endsWith('/api/feed'))return Response.json(feed([record('Working on something fun.',undefined,undefined,{kind:'other'})],[],clock))
  if(url.endsWith('/api/timeline'))return Response.json({updated_at:iso(clock),events:[announced]})
  if(url.endsWith('/api/forecast'))return Response.json({latest_alert:null})
  return new Response('unavailable',{status:503})
 }
 let clock=start
 const runs=[],healthWrites=[],put=e.RADAR.put
 e.RADAR.put=async(...args)=>{if(minuteRun)healthWrites.push(new Date(clock).getUTCMinutes()%10);return put(...args)}
 let minuteRun=false
 // The live offsets: archive at :04, minute check at :36, each a little early or late.
 for(let m=0;m<30;m++){
  if(m%10===0)runs.push({cron:'*/10 * * * *',at:start+m*60000+4000,drift:400})
  runs.push({cron:'* * * * *',at:start+m*60000+36000,drift:m%2?418:676})
 }
 const warn=console.warn;console.warn=quiet
 try{for(const run of runs){clock=run.at+run.drift;minuteRun=run.cron==='* * * * *';await worker.scheduled({cron:run.cron,scheduledTime:run.at},e,{}, {now:clock,fetcher,send:()=>assert.fail('Nothing to send')})}}
 finally{console.warn=warn}
 const times=path=>calls.filter(([url])=>url==='https://codex-reset.com'+path).map(([,at])=>at)
 for(const path of ['/api/feed','/tibo/x','/api/forecast','/api/timeline']){
  const all=times(path);assert.ok(all.slice(1).every((t,i)=>t-all[i]>=55000),path+' keeps its spacing')
 }
 assert.ok(times('/api/feed').length>=29,'every minute reads new posts')
 assert.equal(times('/api/timeline').filter(t=>(t-start)%600000<10000).length,3,'every archive run reads the timeline')
 assert.ok(times('/api/timeline').slice(1).every((t,i,all)=>t-times('/api/timeline')[i]<=93000),'completions are never more than about ninety seconds apart')
 assert.ok(e.writes<=9,'health updates stay far below the free KV budget: '+e.writes)
 assert.deepEqual(healthWrites,[4,4],'one health write per later ten minutes, away from the archive')
 const health=name=>Date.parse(e.kv.sources.find(s=>s.name===name).lastSuccessAt)
 assert.ok(clock-health('codexreset-feed')<=11*60000)
 assert.ok(clock-health('codexreset-timeline')<=11*60000)
})
test('the source permit accepts an early minute, refuses overlap and obeys Retry-After',async()=>{
 const {readProvider}=await import('../web/provider-budget.mjs'),e=await setup();let calls=0
 const fetcher=async()=>{calls++;return Response.json({ok:calls})}
 assert.equal((await readProvider(e,'/api/feed',{now:NOW,fetcher})).ok,1)
 await assert.rejects(readProvider(e,'/api/feed',{now:NOW+30000,fetcher}),{code:'minute_budget'})
 assert.equal((await readProvider(e,'/api/feed',{now:NOW+59742,fetcher})).ok,2,'fresh data, not the cached copy')
 const busy=async()=>{calls++;return new Response('busy',{status:429,headers:{'Retry-After':'300'}})}
 await assert.rejects(readProvider(e,'/api/feed',{now:NOW+120000,fetcher:busy}))
 await assert.rejects(readProvider(e,'/api/feed',{now:NOW+120000+299000,fetcher}),{code:'minute_budget'})
 assert.equal((await readProvider(e,'/api/feed',{now:NOW+120000+300000,fetcher})).ok,4)
})
