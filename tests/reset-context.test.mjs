import test from 'node:test'
import assert from 'node:assert/strict'
import {contextualCountdown,resetEstimate,retainShortContext,settlePlan,withClockPlan} from '../src/lib/reset-context.mjs'
import {announcedDay,annotateResetPlan,completionPlanId,getResetPlanState,resetEvidence} from '../src/lib/reset-plan.mjs'

// Real posts from 25 and 26 December 2026. Only the clock is injected.
const feedSource='https://codex-reset.com/api/feed',archive='https://codex-reset.com/tibo/x'
const at=value=>Date.parse(value)
let serial=0
const post=(original,time,extra={})=>{
 const id=extra.id||String(2136000000000000000n+BigInt(++serial))
 return annotateResetPlan({id,url:'https://x.com/thsottiaux/status/'+id,original,postedAt:new Date(typeof time==='number'?time:at(time)).toISOString(),
  textStatus:'mirror',textSource:feedSource,category:'post',resetType:'unknown',resetAt:null,visibilityOnly:false,...extra})
}
const short=(original,time,extra)=>post(original,time,{visibilityOnly:true,...extra})
const planned=post('Mostly propagated. Second reset landing tomorrow by 4pm PST. Enjoy the holidays.','2026-12-25T22:49:48Z',{id:'2136595292728484104'})
const cue=short('It is time','2026-12-26T22:21:07Z',{id:'2136950463580999714'})
const fifteen=short('Give it 15 mins, should be all set','2026-12-26T22:21:35Z',{id:'2136950577896870018',isReply:true})
const ten=short('@javpixel_art You have 10 mins','2026-12-26T22:24:01Z',{id:'2136951193494839677',isReply:true})
const observed=(id,time,extra={})=>({id,url:'https://x.com/thsottiaux/status/'+id,kind:'reset',state:'confirmed',summary:'Observed',
 sourceAt:time,confirmationSource:'operator_observed',observedAt:time,...extra})
const estimate=(rows,now,proof=null)=>{const n=at(now);return resetEstimate(rows,getResetPlanState(rows,n,proof),proof,n)}
const countdown=(rows,now,proof=null)=>{const n=at(now);return contextualCountdown(rows,getResetPlanState(rows,n,proof),proof,n)}

test('Dec 26: the three posts move the 4pm deadline to the replied estimate, in any order',()=>{
 for(const rows of [[planned,cue,fifteen,ten],[ten,fifteen,cue,planned],[fifteen,planned,ten,cue]]){
  const found=countdown(rows,'2026-12-26T22:25:36Z')
  assert.equal(found.record.id,ten.id)
  assert.equal(found.anchor.id,planned.id)
  assert.equal(found.scheduledAt,'2026-12-26T22:34:01.000Z')
  assert.equal(found.originalTarget,'2026-12-27T00:00:00.000Z')
 }
 // Posts can also arrive one at a time, in different minutes.
 assert.equal(countdown([planned,cue],'2026-12-26T22:22:00Z'),null)
 assert.equal(countdown([planned,cue,fifteen],'2026-12-26T22:22:00Z').scheduledAt,'2026-12-26T22:36:35.000Z')
 assert.equal(countdown([planned,cue,ten],'2026-12-26T22:25:00Z').scheduledAt,'2026-12-26T22:34:01.000Z')
})
test('the archive copy, without a mention or parent, gives the same estimate',()=>{
 const strip=row=>({...row,original:row.original.replace('@javpixel_art ',''),textSource:archive})
 const rows=[planned,{...strip(cue),isReply:false},strip(fifteen),strip(ten)]
 assert.equal(countdown(rows,'2026-12-26T22:25:36Z').scheduledAt,'2026-12-26T22:34:01.000Z')
 // Two consistent minute counts are enough when the cue itself is missing.
 assert.equal(countdown([rows[0],rows[2],rows[3]],'2026-12-26T22:25:36Z').scheduledAt,'2026-12-26T22:34:01.000Z')
})
test('common ways to announce the last minutes are understood next to a plan and a cue',()=>{
 const phrases={
  'Give it 15 mins, should be all set':15,'You have 10 mins':10,"You've got 10 minutes":10,'10 minutes left':10,'Give it another 5 minutes':5,
  'Reset in 15 minutes':15,'T-10 min':10,'T - 10 minutes':10,'T minus 10 minutes':10,'10 mins to go':10,'5 more minutes':5,'10-15 mins':15,
  'Give it 10 to 15 minutes':15,'about 10 mins left':10,'Another 10 minutes. Hang tight!':10,'Ten minutes to go':10,'Landing in 10 mins 🚀':10,
  'Yep, 10 minutes until reset':10,'We’re resetting limits in 10 minutes':10,'Give it 10 mins to propagate':10,'再等 10 分钟':10,'还有10分钟重置':10
 }
 for(const [text,minutes] of Object.entries(phrases)){
  const found=countdown([planned,cue,short('@someone '+text,'2026-12-26T22:24:00Z')],'2026-12-26T22:25:00Z')
  assert.equal(found?.minutes,minutes,text)
  assert.equal(at(found.scheduledAt),at('2026-12-26T22:24:00Z')+minutes*60000,text)
 }
})
test('minute counts without a reliable reset context never start a countdown',()=>{
 const noon='2026-12-26T22:25:36Z'
 assert.equal(estimate([ten],noon),null)
 assert.equal(estimate([cue,fifteen,ten],noon),null)
 assert.equal(estimate([post('Codex got faster today.','2026-12-26T20:00:00Z'),cue,ten],noon),null)
 // One reply with no cue, thread or matching message does not establish a link.
 assert.equal(estimate([planned,ten],noon),null)
 for(const text of ['You have 10 mins?','Maybe 10 mins','If you have 10 mins, try this','You have 10 mins 😂','I would give it 10 minutes','Took 10 mins','10M!',
  '@cbot_build 1h?','It takes 10-15 minutes for the world to notice.','Password reset in 10 minutes','Database reset in 10 minutes','Reset your router, give it 10 mins',
  'My phone resets in 10 minutes','Banked reset in 10 minutes','I will be back in 10 mins','Fix ships in 10 minutes','You have 10 mins of video left','"You have 10 mins"',
  'Not in 10 minutes','You have 10 mins, or maybe 20','Give it 90 mins','Give it 0 mins','Meeting in 5 minutes','10 minutes is a long time','1.5 mins left'])
  assert.equal(estimate([planned,cue,short(text,'2026-12-26T22:24:00Z')],noon),null,text)
 // The same words long before the deadline do not belong to this plan either.
 const early=[planned,short('It is time','2026-12-26T05:00:00Z'),short('@a You have 10 mins','2026-12-26T05:02:00Z')]
 assert.equal(estimate(early,'2026-12-26T05:03:00Z'),null)
 // Another account, a preview card or an unknown source is never evidence.
 for(const extra of [{url:'https://x.com/someone/status/2136951193494839677'},{textSource:'https://example.com'},{textStatus:'missing'},{isQuote:true}])
  assert.equal(estimate([planned,cue,{...ten,...extra}],noon),null)
})
test('a date without a time is enough context once the day has started',()=>{
 const day=post('Tomorrow = Reset','2026-12-31T05:36:44Z',{id:'2138509638547222619',isReply:true,replyingTo:'Cowsep',conversationId:'2138488687654748540'})
 const rows=[day,short('It is time','2026-12-31T20:00:00Z'),short('@a You have 10 mins','2026-12-31T20:03:00Z')]
 const found=estimate(rows,'2026-12-31T20:04:00Z')
 assert.equal(found.source,'day')
 assert.equal(found.scheduledAt,'2026-12-31T20:13:00.000Z')
 assert.equal(found.originalTarget,null)
 assert.deepEqual(found.window,{start:at('2026-12-31T08:00:00Z'),end:at('2027-01-01T08:00:00Z')})
 assert.equal(estimate([day,rows[2]],'2026-12-31T20:04:00Z'),null)
 assert.equal(estimate([day,short('@a Reset in 15 minutes','2026-12-31T20:03:00Z')],'2026-12-31T20:04:00Z').minutes,15)
 // A count that runs past midnight keeps its countdown.
 const late=[day,short('It is time','2027-01-01T07:50:00Z'),short('Give it 15 mins','2027-01-01T07:52:00Z')]
 assert.equal(estimate(late,'2027-01-01T08:03:00Z').scheduledAt,'2027-01-01T08:07:00.000Z')
})
test('an undated promise is context for a cue, but a finished reset is not',()=>{
 const rows=text=>[post(text,'2026-12-20T18:00:00Z',{providerKind:'signal'}),short('Pressing the button now','2026-12-20T20:00:00Z'),short('@a 10 mins to go','2026-12-20T20:01:00Z')]
 assert.equal(estimate(rows('Global reset landing soon. Enjoy.'),'2026-12-20T20:02:00Z').source,'post')
 for(const text of ['Reset landed. Enjoy.','Reset is done','No reset today','Would you like a reset soon?'])
  assert.equal(estimate(rows(text),'2026-12-20T20:02:00Z'),null,text)
})
test('later minute posts update one estimate, and an expired one never falls back',()=>{
 const five=short('@b Give it another 5 minutes','2026-12-26T22:36:00Z')
 const rows=[planned,cue,fifteen,ten,five]
 assert.equal(countdown(rows,'2026-12-26T22:37:00Z').scheduledAt,'2026-12-26T22:41:00.000Z')
 // 22:34 has passed. The older 22:36 estimate must not replace it.
 assert.equal(countdown([planned,cue,fifteen,ten],'2026-12-26T22:35:00Z'),null)
 assert.equal(estimate([planned,cue,fifteen,ten],'2026-12-26T22:35:00Z').record.id,ten.id)
 assert.equal(estimate([planned,cue,fifteen,ten],'2026-12-26T23:35:00Z'),null)
})
test('a missed deadline can be extended, and a delay or cancellation stops the estimate',()=>{
 const late=[planned,short('It is time','2026-12-26T23:56:00Z'),short('Give it another 20 minutes','2026-12-26T23:58:00Z')]
 assert.equal(countdown(late,'2026-12-27T00:05:00Z').scheduledAt,'2026-12-27T00:18:00.000Z')
 assert.equal(countdown([planned,cue,fifteen,short('Delayed, sorry','2026-12-26T22:26:00Z')],'2026-12-26T22:27:00Z'),null)
 assert.equal(countdown([planned,cue,fifteen,short('Delayed, give it another 30 minutes','2026-12-26T22:26:00Z')],'2026-12-26T22:27:00Z').minutes,30)
 // "Not today" to someone else is an ordinary conversation.
 assert.ok(countdown([planned,cue,fifteen,short('@c Not today','2026-12-26T22:26:00Z')],'2026-12-26T22:27:00Z'))
 for(const text of ['The reset is cancelled','The reset is delayed'])
  assert.equal(countdown([planned,cue,fifteen,post(text,'2026-12-26T22:26:00Z')],'2026-12-26T22:27:00Z'),null,text)
 const moved=post('Reset by 6pm PST','2026-12-26T22:30:00Z')
 assert.equal(countdown([planned,cue,fifteen,moved],'2026-12-26T22:31:00Z'),null)
})
test('completion evidence ends the estimate, whichever post it was attached to',()=>{
 const rows=[planned,cue,fifteen,ten],time='2026-12-26T22:33:59Z',now='2026-12-26T22:33:59.500Z'
 for(const id of [planned.id,cue.id,ten.id,'2136999999999999999']){
  const proof=observed(id,time)
  assert.equal(estimate(rows,now,proof),null,id)
  const state=settlePlan(getResetPlanState(rows,at(now),proof),rows,proof,at(now))
  assert.equal(state.phase,'observed',id)
  assert.equal(state.completedAt,at(time),id)
 }
 // The previous reset was measured 36 seconds before the plan, and confirmed after it.
 const previous=observed('2136547000000000000','2026-12-25T22:49:12Z')
 assert.ok(countdown(rows,'2026-12-26T22:25:36Z',previous))
 assert.ok(countdown(rows,'2026-12-26T22:25:36Z',{...previous,observedAt:'2026-12-25T23:10:00Z',sourceAt:'2026-12-25T23:10:00Z'}))
 const untouched=getResetPlanState(rows,at('2026-12-26T22:25:36Z'),previous)
 assert.equal(settlePlan(untouched,rows,previous,at('2026-12-26T22:25:36Z')).phase,'scheduled')
 assert.equal(settlePlan(getResetPlanState([planned],at(now),observed(ten.id,time)),[planned],observed(ten.id,time),at(now)).phase,'scheduled')
})
test('an announced day survives a different reset that finishes first',()=>{
 const today=post('Reset lands before 1pm PST today. Hope you have a fabulous day.','2026-12-30T19:39:35Z')
 const day=post('Tomorrow = Reset','2026-12-30T20:10:00Z')
 const now=at('2026-12-30T21:30:00Z'),rows=[today,day]
 const window=(rows,proof)=>announcedDay(rows,resetEvidence(rows,proof,now),now)
 assert.equal(window(rows,null).record.id,day.id)
 assert.equal(window(rows,observed(today.id,'2026-12-30T20:50:00Z')).record.id,day.id)
 assert.equal(window([...rows,post('The reset is complete.','2026-12-30T20:55:00Z')],null).record.id,day.id)
 assert.equal(window(rows,observed(day.id,'2026-12-30T20:50:00Z')),null)
 assert.equal(window(rows,observed('2136999999999999999','2026-12-30T20:50:00Z')),null)
 assert.equal(window([...rows,post('The reset is cancelled.','2026-12-30T20:55:00Z')],null),null)
 const next=at('2026-12-31T20:00:00Z')
 assert.equal(announcedDay(rows,resetEvidence(rows,observed(today.id,'2026-12-31T19:00:00Z'),next),next),null)
})
test('date plus clock: Tibo timezone, midnight, DST, order and unrelated text',()=>{
 const day=post('Tomorrow = Reset','2026-12-31T05:36:44Z',{id:'2138509638547222619',isReply:true,replyingTo:'Cowsep'})
 const clock=short('5pm PST','2026-12-31T22:10:14Z',{id:'2138759663550452084'})
 const when=at('2027-01-01T00:32:00Z')
 const read=(rows,n=when,proof=null)=>withClockPlan(getResetPlanState(rows,n,proof),rows,proof,n)
 for(const rows of [[day,clock],[clock,day],[clock,day,clock]]){
  const result=read(rows)
  assert.equal(result.scheduledAt,'2027-01-01T01:00:00.000Z')
  assert.equal(result.phase,'scheduled')
  assert.equal(result.remainingMs,28*60000)
  assert.equal(read(rows,at('2027-01-01T01:00Z')).phase,'awaiting')
  assert.equal(read(rows,at('2027-01-01T01:00Z')).completedAt,null)
  assert.equal(read(rows,when,observed(day.id,'2027-01-01T00:30:00Z')).phase,'observed')
 }
 assert.equal(read([clock]),null)
 assert.equal(read([{...day,visibilityOnly:true},clock]),null)
 for(const original of ['5pm PST?','maybe 5pm','meet at 5pm','5pm PST or 6pm','5pm 😂','13pm','00pm','25:00','5:60pm','5pm XYZ','@someone 5pm','4am PST','5']){
  assert.equal(read([day,{...clock,original}]),null,original)
 }
 for(const extra of [{isQuote:true},{isReply:true,replyingTo:'somebody'},{textSource:'https://example.com'},{url:'https://x.com/other/status/'+clock.id},{resetType:'banked'}]){
  assert.equal(read([day,{...clock,...extra}]),null)
 }
 for(const [original,target] of [['5pm','01:00'],['5:30 PM PT','01:30'],['17:30 PST','01:30'],['01:00 UTC','01:00'],['at 5pm PST.','01:00']]){
  assert.equal(read([day,{...clock,original}]).scheduledAt,'2027-01-01T'+target+':00.000Z',original)
 }
 const summer=post('Tomorrow = Reset','2026-07-03T18:00Z')
 for(const [original,expected] of [['5pm PT','00:00'],['5pm','00:00'],['5pm PDT','00:00'],['5pm PST','01:00']]){
  assert.equal(read([summer,short(original,'2026-07-04T16:00Z')],at('2026-07-04T18:00Z')).scheduledAt,'2026-07-05T'+expected+':00.000Z')
 }
 for(const [posted,clockText] of [['2027-03-13T21:00Z','2:30am PT'],['2026-10-31T17:00Z','1:30am PT']]){
  assert.equal(read([post('Tomorrow = Reset',posted),short(clockText,at(posted)+60000)],at(posted)+120000),null)
 }
})

test('day announcements follow the Pacific calendar across daylight saving and the new year',()=>{
 const window=(text,time)=>{const row=post(text,time);const found=announcedDay([row],[],at(time)+1000);return found&&[found.start,found.end].map(n=>new Date(n).toISOString())}
 assert.deepEqual(window('Tomorrow = Reset','2026-12-31T05:36:44Z'),['2026-12-31T08:00:00.000Z','2027-01-01T08:00:00.000Z'])
 assert.deepEqual(window('Reset tomorrow','2027-01-01T02:00:00Z'),['2027-01-01T08:00:00.000Z','2027-01-02T08:00:00.000Z'])
 assert.deepEqual(window('We will reset again tomorrow','2027-03-13T20:00:00Z'),['2027-03-14T08:00:00.000Z','2027-03-15T07:00:00.000Z'])
 assert.deepEqual(window('Another reset tomorrow 🎉','2026-10-31T20:00:00Z'),['2026-11-01T07:00:00.000Z','2026-11-02T08:00:00.000Z'])
 assert.deepEqual(window('Global reset on Friday','2026-12-30T20:00:00Z'),['2027-01-01T08:00:00.000Z','2027-01-02T08:00:00.000Z'])
 for(const text of ['Tomorrow = Reset?','Maybe reset tomorrow','Tomorrow = banked reset','No reset tomorrow','Password reset tomorrow','Tomorrow = Reset 😂'])
  assert.equal(window(text,'2026-12-31T05:36:44Z'),null,text)
})
test('two rounds announced together keep separate completions',()=>{
 const first=post('Reset lands before 1pm PST today.','2026-12-25T19:39:35Z'),second=planned
 const done=post('All propagated.','2026-12-25T23:05:00Z')
 const rows=[first,second,done],now=at('2026-12-25T23:06:00Z')
 assert.equal(completionPlanId(done,rows,now),first.id)
 assert.equal(getResetPlanState(rows,now).phase,'scheduled')
 const final=post('All propagated.','2026-12-26T22:40:00Z')
 assert.equal(completionPlanId(final,[...rows,final],at('2026-12-26T22:41:00Z')),second.id)
 assert.equal(getResetPlanState([...rows,final],at('2026-12-26T22:41:00Z')).phase,'completed')
})
test('only recent short lines are retained between source reads',()=>{
 assert.equal(retainShortContext(ten,at('2026-12-26T22:30:00Z')),true)
 assert.equal(retainShortContext(cue,at('2026-12-26T22:30:00Z')),true)
 assert.equal(retainShortContext(ten,at('2026-12-27T02:00:00Z')),false)
 assert.equal(retainShortContext(short('Codex is great','2026-12-26T22:24:00Z'),at('2026-12-26T22:30:00Z')),false)
})
test('a reply about somebody else cannot take over or revive a running countdown',()=>{
 const elsewhere={isReply:true,replyingTo:'bob',conversationId:'2136940000000000000'}
 const rows=[planned,cue,ten]
 for(const [text,time] of [['@bob You have 30 minutes','2026-12-26T22:30:00Z'],['@bob Give it 45 minutes','2026-12-26T22:33:00Z'],['@bob You have 10 mins','2026-12-26T22:40:00Z']])
  for(const extra of [elsewhere,{isReply:true}])
   assert.equal(estimate([...rows,short(text,time,extra)],new Date(at(time)+1000).toISOString())?.record.id,ten.id,text)
 // A small correction or an explicit extension still counts, even in another conversation.
 assert.equal(countdown([...rows,short('@bob 5 minutes left','2026-12-26T22:31:00Z',elsewhere)],'2026-12-26T22:32:00Z').scheduledAt,'2026-12-26T22:36:00.000Z')
 assert.equal(countdown([...rows,short('@bob Give it another 10 minutes','2026-12-26T22:38:00Z',elsewhere)],'2026-12-26T22:39:00Z').scheduledAt,'2026-12-26T22:48:00.000Z')
 assert.equal(countdown([...rows,short('Give it another 25 minutes','2026-12-26T22:38:00Z')],'2026-12-26T22:39:00Z').scheduledAt,'2026-12-26T23:03:00.000Z')
})
test('a general remark with minutes needs a cue before it can refer to the reset',()=>{
 const day=post('Tomorrow = Reset','2026-12-31T05:36:44Z')
 for(const text of ['Give me 10 minutes','Give us 10 minutes','Ready in 5 mins','Live in 10 minutes','Wait 10 minutes','In 10 minutes','You have 10 mins']){
  assert.equal(estimate([planned,short(text,'2026-12-26T19:00:00Z')],'2026-12-26T19:01:00Z'),null,text)
  assert.equal(estimate([day,short(text,'2026-12-31T09:00:00Z')],'2026-12-31T09:01:00Z'),null,text)
  assert.ok(countdown([planned,cue,short(text,'2026-12-26T22:24:00Z')],'2026-12-26T22:25:00Z'),text)
 }
 for(const text of ['Give it 10 minutes','10 minutes left','T-10 min'])
  assert.ok(countdown([planned,short(text,'2026-12-26T22:24:00Z')],'2026-12-26T22:25:00Z'),text)
})
test('natural wordings of the same countdown are recognised after a cue',()=>{
 for(const text of ['Should be live in 10 minutes','Will be live in 10 mins','Should be done in 10 mins','Reset should be live in 10 minutes','Reset is in 10 minutes',
  'Reset will happen in 10 minutes','We are resetting usage limits in 10 minutes','Resetting all limits in 10 minutes','Should land in 10 mins','Just 10 more minutes folks',
  'ETA 10 mins','Less than 10 minutes','Approx. 10 mins','It lands in ten minutes','T minus 10 minutes','~10 mins to go','in 10','10 more minutes!'])
  assert.equal(countdown([planned,cue,short('@a '+text,'2026-12-26T22:24:00Z')],'2026-12-26T22:25:00Z')?.minutes,text==='in 10'?undefined:10,text)
 for(const text of ['The model is live in 10 countries','Reset happened 10 minutes ago','Took 10 minutes','10 minutes of fame','Meeting in 10 minutes','I will be there in 10 minutes for lunch','Password reset in 10 minutes','Codex ran for 10 minutes'])
  assert.equal(countdown([planned,cue,short('@a '+text,'2026-12-26T22:24:00Z')],'2026-12-26T22:25:00Z'),null,text)
})
test('a completion without a parsed plan keeps tomorrow open when it belongs to today',()=>{
 const today=post('We are resetting usage limits today.','2026-12-30T19:00:00Z'),day=post('Tomorrow = Reset','2026-12-30T20:10:00Z')
 const done=post('All propagated.','2026-12-30T20:55:00Z'),now=at('2026-12-30T21:30:00Z')
 assert.equal(announcedDay([today,day,done],[],now)?.record.id,day.id)
 assert.equal(announcedDay([day,post('The reset is complete.','2026-12-30T20:55:00Z')],[],now),null)
 const late=[today,day,post('The reset is complete.','2026-12-31T07:30:00Z')]
 assert.equal(announcedDay(late,[],at('2026-12-31T07:40:00Z')),null)
 assert.ok(countdown([today,day,done,short('It is time','2026-12-31T20:00:00Z'),short('@a You have 10 mins','2026-12-31T20:03:00Z')],'2026-12-31T20:04:00Z'))
})
test('a delayed reset can start a new countdown, a cancelled one cannot',()=>{
 const later=[short('It is time','2026-12-27T01:00:00Z'),short('@a You have 10 mins','2026-12-27T01:01:00Z')]
 const delayed=post('The reset is delayed','2026-12-26T22:30:00Z'),cancelled=post('The reset is cancelled','2026-12-26T22:30:00Z')
 assert.equal(countdown([planned,cue,ten,delayed],'2026-12-26T22:31:00Z'),null)
 assert.equal(countdown([planned,cue,ten,delayed,...later],'2026-12-27T01:02:00Z').anchor.id,delayed.id)
 assert.equal(countdown([planned,cue,ten,cancelled,...later],'2026-12-27T01:02:00Z'),null)
})
test('a new countdown after a lapsed one has its own start, and evidence still closes the round',()=>{
 const later=[short('It is time','2026-12-26T23:40:00Z'),short('@a You have 10 mins','2026-12-26T23:41:00Z')]
 const rows=[planned,cue,ten,...later]
 assert.equal(countdown([planned,cue,ten],'2026-12-26T22:25:00Z').startedAt,'2026-12-26T22:21:07.000Z')
 assert.equal(countdown(rows,'2026-12-26T23:42:00Z').startedAt,'2026-12-26T23:40:00.000Z')
 assert.equal(estimate(rows,'2026-12-26T23:42:00Z',observed('2136999999999999999','2026-12-26T22:50:00Z')),null)
})
test('oversized text is skipped before any new pattern runs',()=>{
 const began=performance.now(),now=at('2026-12-26T22:25:36Z')
 for(const text of ['!'.repeat(99999)+'x','@a '.repeat(30000),'10 '.repeat(30000),' '.repeat(99999)+'x','reset '.repeat(16000),'😀'.repeat(50000)+'x']){
  const row={...ten,original:text}
  assert.equal(retainShortContext(row,now),false)
  assert.equal(announcedDay([row],[],now),null)
 }
 // The longest text that is still read.
 for(const unit of ['10 ','@a ','it is ','should be ','. ','😀'])retainShortContext({...ten,original:unit.repeat(600).slice(0,600)},now)
 const elapsed=performance.now()-began
 assert.ok(elapsed<1500,'took '+Math.round(elapsed)+' ms')
})
test('an early countdown stays with the round announced first',()=>{
 const first=post('Reset lands before 1pm PST today.','2026-12-25T19:39:35Z')
 for(const lines of [[post('Codex reset in ten minutes folks','2026-12-25T22:55:00Z')],[short('Time to reset','2026-12-25T22:54:00Z'),short('Give it 10 mins','2026-12-25T22:55:00Z')]]){
  const rows=[first,planned,...lines],proof=observed(first.id,'2026-12-25T23:04:00Z')
  assert.equal(countdown(rows,'2026-12-25T22:56:00Z')?.anchor.id===planned.id,false)
  const now=at('2026-12-26T23:30:00Z'),plan=getResetPlanState(rows,now,proof)
  assert.equal(settlePlan(plan,rows,proof,now).phase,'scheduled')
 }
 // Without an earlier round, a clear early start still counts.
 const early=[short('Time to reset','2026-12-26T05:00:00Z'),short('Give it 10 mins','2026-12-26T05:01:00Z')]
 assert.equal(countdown([planned,...early],'2026-12-26T05:02:00Z').scheduledAt,'2026-12-26T05:11:00.000Z')
})
