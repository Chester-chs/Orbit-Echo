import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {runVisitorBark,consumeBarkBatch,sealDevice} from '../web/visitor-bark.mjs';
import {discoverTiboPosts} from '../web/tibo-alerts.mjs';
import {discoverCodexReset} from '../web/codex-alerts.mjs';
import {claudeGrant} from '../web/benefits.mjs';
import {digest} from '../web/bark.mjs';

// Every scenario runs through both delivery paths with an in-memory database and a mock sender.
const NOW=Date.parse('2026-12-28T16:00:00Z'),MINUTE=60000,iso=n=>new Date(n).toISOString();
const PLAN='2137536046041595904',NEXT='2137536046041595999';
function database(){
 const sql=new DatabaseSync(':memory:');
 for(const f of ['0001_bark.sql','0002_visitor_bark.sql'])sql.exec(readFileSync(new URL('../web/migrations/'+f,import.meta.url),'utf8'));
 return {sql,prepare(q){let args=[];return {bind(...v){args=v;return this;},async run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}};},async first(){return sql.prepare(q).get(...args)||null;},async all(){return {results:sql.prepare(q).all(...args)};}};}};
}
async function setup({queue=false,options={},resetAlerts=1}={}){
 const db=database();let kv={records:[],sources:[],history:[]};
 const e={NOTIFY_DB:db,BARK_ENABLED:'true',BARK_VISITORS_ENABLED:'true',BARK_CIPHER_SECRET:'d'.repeat(64),RADAR:{async get(){return structuredClone(kv);},async put(k,body){kv=JSON.parse(body);}},get kv(){return kv;}};
 if(queue)e.BARK_QUEUE={messages:[],async sendBatch(rows){this.messages.push(...rows);}};
 for(const key of ['codex-reset:baseline','tibo-posts:baseline:v1'])db.sql.prepare('INSERT INTO bark_meta VALUES(?,?)').run(key,String(NOW-3600000));
 const id=await digest('matrix-device'),cipher=await sealDevice('matrix-device',e.BARK_CIPHER_SECRET);
 db.sql.prepare("INSERT INTO bark_subscriptions(device_hash,device_cipher,device_hint,token_hash,reset_alerts,forecast_alerts,threshold,language,created,updated) VALUES(?,?,?,?,?,0,60,'en',?,?)").run(id,cipher,'test','token',resetAlerts,NOW-3600000,NOW-3600000);
 db.sql.prepare('INSERT INTO bark_control(id,baseline_at) VALUES(?,?)').run(id,NOW-3600000);
 db.sql.prepare('INSERT INTO bark_meta VALUES(?,?)').run('card-prefs:'+id,JSON.stringify(options));
 return e;
}
const post=(text,at,id=PLAN,extra={})=>({id,url:'https://x.com/thsottiaux/status/'+id,text,at:iso(at),kind:'signal',explicit_reset_claim:false,is_reply:false,replying_to:null,in_reply_to_tweet_id:null,...extra});
function simulate(e,{posts=()=>[],alert=()=>null}){
 const sent=[];
 return {sent,async tick(minute){
  const now=NOW+minute*MINUTE+5000;
  const fetcher=async url=>url.endsWith('/api/feed')?Response.json({source:'x-api',fetched_at:iso(now),stale:false,tweets:posts(now).filter(p=>Date.parse(p.at)<=now)}):url.endsWith('/api/forecast')?Response.json({latest_alert:alert(now)}):new Response('',{status:503});
  await discoverCodexReset(e,{now,fetcher});
  await discoverTiboPosts(e,{now,fetcher,log(){}});
  const send=async job=>{sent.push({minute,kind:job.kind==='alert'?job.event.tweetClass||'confirmed':job.kind,id:job.event.id});return {state:'sent',code:'provider_accepted'};};
  await runVisitorBark(e,{...e.kv,sources:[{status:'ok',lastSuccessAt:iso(now)}]},{now,send});
  if(e.BARK_QUEUE?.messages.length){
   e.RADAR.get=async()=>({...e.kv,sources:[{status:'ok',lastSuccessAt:iso(now)}]});
   await consumeBarkBatch({messages:e.BARK_QUEUE.messages.splice(0).map(({body})=>({body,ack(){},retry(){}}))},e,{now,send});
  }
 }};
}
const kinds=sent=>sent.map(s=>s.kind);

for(const queue of [false,true]){
 const path=queue?'queue':'direct';
 test(path+': every lead time reminds once, at the selected distance',async()=>{
  for(const lead of [0,10,15,30,60]){
   const e=await setup({queue,options:{leadMinutes:lead}}),run=simulate(e,{posts:()=>[post('We will reset in 2 hours.',NOW)]});
   for(const m of [0,59,60,61,89,90,91,104,105,106,109,110,111,119,121])await run.tick(m);
   assert.deepEqual(kinds(run.sent),lead?['plan','reminder']:['plan'],String(lead));
   if(lead)assert.equal(120-run.sent[1].minute,lead,String(lead));
  }
 });
 test(path+': a ten-minute notice goes out on discovery and doubles as the reminder',async()=>{
  for(const lead of [10,15,30,60])for(const delay of [0,3]){
   const e=await setup({queue,options:{leadMinutes:lead}}),run=simulate(e,{posts:now=>now>=NOW+delay*MINUTE?[post('Codex reset in 10 minutes',NOW)]:[]});
   for(let m=0;m<12;m++)await run.tick(m);
   assert.deepEqual(run.sent,[{minute:delay,kind:'plan',id:PLAN}],lead+'/'+delay);
  }
 });
 test(path+': a follow-up repeating the same target is not a second alert or reminder',async()=>{
  const self={is_reply:true,replying_to:'thsottiaux',in_reply_to_tweet_id:PLAN};
  for(const [first,target,followAt,followText] of [['Codex reset in 10 minutes',10,5,'5 minutes left'],['We will reset in 60 minutes.',60,52,'8 minutes left']]){
   const e=await setup({queue,options:{leadMinutes:10}}),follow=post(followText,NOW+followAt*MINUTE+20000,NEXT,self);
   const run=simulate(e,{posts:()=>[post(first,NOW),follow]});
   for(let m=0;m<=target+1;m++)await run.tick(m);
   assert.deepEqual(kinds(run.sent),target===10?['plan']:['plan','reminder'],first);
  }
 });
 test(path+': a follow-up that moves the target still alerts and reminds for the new time',async()=>{
  const e=await setup({queue,options:{leadMinutes:10}});
  const run=simulate(e,{posts:()=>[post('We will reset in 60 minutes.',NOW),post('Codex reset in 60 minutes',NOW+30*MINUTE,NEXT)]});
  for(let m=0;m<=91;m++)await run.tick(m);
  assert.deepEqual(run.sent.map(s=>[s.minute,s.kind]),[[0,'plan'],[30,'plan'],[80,'reminder']]);
 });
 test(path+': early completion stops the reminder and measured plus official evidence sends one confirmation',async()=>{
  for(const mode of ['tweet','measured','both']){
   const e=await setup({queue,options:{leadMinutes:30}}),plan=post('We will reset in 2 hours.',NOW),done=post('The reset is complete.',NOW+40*MINUTE,NEXT);
   const measured={id:PLAN,kind:'reset',state:'confirmed',source_at:plan.at,summary:'Observed reset',url:plan.url,confirmation_source:'operator_observed',observed_at:iso(NOW+38*MINUTE)};
   const run=simulate(e,{posts:()=>mode==='measured'?[plan]:[plan,done],alert:now=>mode!=='tweet'&&now>=NOW+38*MINUTE?measured:null});
   for(const m of [0,37,38,39,40,41,89,90,91,110,119,121,180])await run.tick(m);
   assert.deepEqual(kinds(run.sent),['plan',mode==='tweet'?'completed':'confirmed'],mode);
  }
 });
 test(path+': a mixed notice reaches either subscription and is sent once when both are on',async()=>{
  for(const [resetAlerts,cards,expected] of [[1,false,1],[0,true,1],[1,true,1],[0,false,0]]){
   const e=await setup({queue,resetAlerts,options:{leadMinutes:0,...(cards?{codexCards:NOW-MINUTE}:{})}});
   const run=simulate(e,{posts:()=>[post('Global reset and banked reset in 2 hours.',NOW)]});
   for(const m of [0,1,2,115])await run.tick(m);
   assert.equal(run.sent.length,expected,resetAlerts+'/'+cards);
  }
 });
}
test('a closed Claude claim window is not kept alive by the later expiry of the granted reset',()=>{
 const at=Date.parse('2026-12-28T12:00:00Z'),page=text=>'<article>Eligible plans get one limit reset. '+text+'</article>';
 assert.equal(claudeGrant(page('This offer is available until December 20, 2026. Resets expire on January 4, 2027.'),at),false);
 assert.equal(claudeGrant(page('This offer is available until December 30, 2026. Resets expire on January 4, 2027.'),at),true);
});
