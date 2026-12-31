import assert from 'node:assert/strict'
import test from 'node:test'
import {normalizeFeed} from '../../src/lib/domain.mjs'
import {collectPosts} from '../src/codex/codex-data.mjs'
import {dayEvents, resetHistory} from '../src/codex/history.mjs'
import {contextualCountdown} from '../../src/lib/reset-context.mjs'
import {displayEstimate, displayPlan, resetClock, resolveResetTimeline, targetKind} from '../src/codex/reset-clock.mjs'

const start = Date.parse('2026-12-28T00:00:00Z')
const minute = 60000, hour = minute * 60
const iso = delta => new Date(start+delta).toISOString()
const make = (id, text, offset = 0, fields = {}) => ({
  id, original:text, postedAt:iso(offset), category:'reset', resetType:'automatic',
  url:'https://x.com/thsottiaux/status/'+id, textStatus:'mirror', ...fields
})
const prior = make('2136995950824673692','Tomorrow there is another reset. Lands by 4pm PST.',-22*hour)
const next = make('2137338978378641753','Global reset in 10 minutes.',hour)
const proof = (row,offset) => ({
  id:row.id, url:row.url, sourceAt:row.postedAt, kind:'reset',state:'confirmed',
  confirmationSource:'operator_observed', observedAt:iso(offset)
})
function timeline(rows, offset, confirmation=null, resets=rows){
  const now=start+offset
  const feed=normalizeFeed({status:'live',resets,posts:rows,resetConfirmation:confirmation},now)
  return resolveResetTimeline(collectPosts(feed), feed.records, feed.resetConfirmation, now)
}
function read(state,offset){
  const at=start+offset
  return resetClock(displayPlan(state.plan,at),state.latest,at)
}

test('no plan or only an announcement never starts a clock',()=>{
  assert.equal(read(timeline([],0),0),null)
  const post=make('2136995950824673693','Reset news for the holidays')
  assert.equal(read(timeline([post],hour),hour),null)
  assert.equal(read(timeline([{...next,visibilityOnly:true}],hour),hour),null)
  assert.equal(read(timeline([make('2136995950824673694','Maybe a reset in 5 minutes?')],0),0),null)
})

test('live Dec 28 observation measures elapsed time, not the follow-up publication or the planned deadline',()=>{
  const posted = make('2137338978378641753','At 4pm PST today, something was pressed. It takes 10-15 minutes for the world to notice.',296000)
  const state=timeline([posted,prior],13*hour,proof(prior,152000))
  assert.equal(displayPlan(state.plan,start+13*hour),null)
  assert.deepEqual(read(state,13*hour+999),{mode:'elapsed',days:0,time:'12:57:28'})
  assert.deepEqual(read(state,25*hour+152000),{mode:'elapsed',days:1,time:'01:00:00'})
})

test('a new plan supersedes elapsed mode, rounds up, stops at zero and never invents a completion',()=>{
  const observed=proof(prior,152000)
  const base=timeline([prior],hour,observed)
  assert.equal(read(base,hour).mode,'elapsed')
  const state=timeline([next,prior],hour,observed)
  const due=hour+10*minute
  assert.deepEqual(read(state,hour),{mode:'countdown',days:0,time:'00:10:00'})
  assert.equal(read(state,due-1).time,'00:00:01')
  assert.deepEqual(read(state,due),{mode:'elapsed',days:0,time:'01:07:28'})
  assert.equal(displayPlan(state.plan,start+due).phase,'awaiting')
  assert.equal(read(timeline([next],hour),due+minute),null)
  assert.equal(read(timeline([next],hour),due+48*hour),null)
})

test('early observation, cancellation, or postponement immediately stops the countdown',()=>{
  const state=timeline([next],hour+minute,proof(next,hour+minute))
  assert.equal(read(state,hour+2*minute).time,'00:01:00')
  assert.equal(read(state,hour+2*minute).mode,'elapsed')
  assert.equal(displayPlan(state.plan,start+2*hour+minute),null)
  for (const word of ['cancelled','postponed']){
    const cancel=make('2137338978378641754','The reset is '+word+'.',hour+minute)
    const cancelled=timeline([cancel,next],hour+minute)
    assert.equal(cancelled.plan.phase,'cancelled')
    assert.equal(read(cancelled,hour+minute),null)
  }
})

test('a completion present only in the posts list still anchors elapsed time',()=>{
  const done=make('2137338978378641754','The reset is complete.',hour+minute)
  const state=timeline([done,next],hour+2*minute,null,[next])
  assert.equal(state.latest?.basis,'confirmed')
  assert.deepEqual(read(state,hour+2*minute),{mode:'elapsed',days:0,time:'00:01:00'})
})

test('a valid recorded reset time takes priority over a later announcement',()=>{
  const record=make('2137338978378641755','Reset post.',hour,{resetAt:iso(minute)})
  const state=timeline([record],2*hour)
  assert.deepEqual(read(state,2*hour),{mode:'elapsed',days:0,time:'01:59:00'})
})

test('a banked card cannot replace the global countdown or start a global elapsed clock',()=>{
  const card=make('2137338978378641756','The banked reset will happen in 5 hours.',hour+minute,{resetType:'banked'})
  const state=timeline([card,next],hour+minute,proof(card,hour+minute))
  assert.equal(read(state,hour+minute).time,'00:09:00')
  assert.equal(read(timeline([card],hour+minute,proof(card,hour+minute)),hour+minute),null)
})

test('a short forecast-free countdown distinguishes relative plans, exact instants and deadlines',()=>{
  for (const [text,kind] of [
    ['Reset in 10min.','estimate'],['We will reset within 10 minutes.','deadline'],
    ['Global reset landing tomorrow by 4pm PST.','deadline'],
    ['Global reset landing before 8am PDT.','deadline'],
    ['Global reset at 6pm PST.','scheduled'],['Reset by EOD.','deadline']
  ]) {
    const state=timeline([{...next,original:text}],hour)
    assert.equal(state.plan?.phase,'scheduled',text)
    assert.equal(targetKind(state.plan),kind,text)
  }
})

test('recorded early completion linked to the active plan takes precedence over the deadline',()=>{
  const row=make('2137338978378641755','Usage restored.',hour+2*minute,{
    resetAt:iso(hour+minute), isReply:true,replyingTo:'thsottiaux',inReplyToId:next.id
  })
  assert.equal(read(timeline([next,row],hour+2*minute),hour+2*minute).mode,'elapsed')
  const other={...row,inReplyToId:'2137338978378641999'}
  assert.equal(read(timeline([next,other],hour+2*minute),hour+2*minute).mode,'countdown')
})

test('a partial post entry cannot hide a verified schedule from the full archive',()=>{
  const state=timeline([{...next,original:'',visibilityOnly:true}],hour,null,[next])
  assert.equal(read(state,hour+minute).time,'00:09:00')
})

test('a matching observed plan stops early without closing an unrelated countdown or replacing a newer proof',()=>{
  const at=start+hour+2*minute
  const feed=normalizeFeed({resets:[prior,next]},at)
  const state=(id,measured,primary=null)=>{
    const snapshot={...feed,observations:[{id,observedAt:iso(measured)}],resetConfirmation:primary}
    return resolveResetTimeline(collectPosts(snapshot),snapshot.records,primary,at,resetHistory(snapshot,at))
  }
  assert.equal(state(next.id,hour+minute).plan.phase,'observed')
  assert.equal(state(next.id,hour+minute).latest.at,start+hour+minute)
  assert.equal(state(prior.id,hour+minute).plan.phase,'scheduled')
  assert.equal(state(next.id,hour-minute).plan.phase,'scheduled')
  assert.equal(state(next.id,hour+3*minute).plan.phase,'scheduled')
  assert.equal(state(prior.id,0,proof(next,hour+minute)).latest.at,start+hour+minute)
  assert.equal(state(next.id,hour+minute,proof(next,hour+2*minute)).latest.at,start+hour+minute)
})

test('a Pacific date-only reply crosses the year boundary, never starts a countdown and expires',()=>{
  const reply=make('2138509638547222619','Tomorrow = Reset',0,{
    category:'post',postedAt:'2026-12-31T05:36:44Z',isReply:true,replyingTo:'Cowsep',resetType:'unknown'
  })
  const at=Date.parse('2026-12-31T14:00:00Z')
  const get=(post,when=at,extra=[])=>resolveResetTimeline([post,...extra],[],null,when)
  const state=get(reply)
  assert.equal(state.day.start,Date.parse('2026-12-31T08:00:00Z'))
  assert.equal(state.day.end,Date.parse('2027-01-01T08:00:00Z'))
  assert.equal(resetClock(state.plan,state.latest,at),null)
  assert.equal(get(reply,state.day.end).day,null)
  for (const patch of [{original:'Maybe a reset tomorrow?'},{original:'Reset tomorrow?'},
    {original:'Database reset tomorrow'},{resetType:'banked'},{visibilityOnly:true},{textStatus:'missing'},
    {url:'https://x.com/other/status/'+reply.id}])assert.equal(get({...reply,...patch}).day,null)
  const newer=make('2138509638547222620','Reset complete.',0,{postedAt:'2026-12-31T13:00:00Z'})
  assert.equal(get(reply,at,[newer]).day,null)
  assert.equal(get(reply,at,[{...newer,original:'The reset is cancelled.'}]).day,null)
})

test('Pacific calendar windows track both DST transitions',()=>{
  for(const [postedAt,length] of [['2026-03-07T17:00:00Z',23],['2026-10-31T17:00:00Z',25]]){
    const row=make(prior.id,'We will reset again tomorrow.',0,{postedAt,category:'post'})
    const {day}=resolveResetTimeline([row],[],null,Date.parse(postedAt))
    assert.equal(day.end-day.start,length*hour)
  }
})

// Public posts from 26 December 2026, as the website receives them.
const dec=(id,original,postedAt,fields={})=>make(id,original,0,{postedAt,category:'post',resetType:'unknown',visibilityOnly:true,
  textSource:'https://codex-reset.com/api/feed',...fields})
const plan4pm=dec('2136595292728484104','Mostly propagated. Second reset landing tomorrow by 4pm PST. Enjoy the holidays.','2026-12-25T22:49:48Z',{visibilityOnly:false})
const replies=[dec('2136951193494839677','@javpixel_art You have 10 mins','2026-12-26T22:24:01Z',{isReply:true}),
  dec('2136950577896870018','Give it 15 mins, should be all set','2026-12-26T22:21:35Z',{isReply:true}),
  dec('2136950463580999714','It is time','2026-12-26T22:21:07Z')]
const previous={...proof(plan4pm,0),id:'2136547000000000000',url:'https://x.com/thsottiaux/status/2136547000000000000',
  sourceAt:'2026-12-25T22:49:12Z',observedAt:'2026-12-25T22:49:12Z'}
function snapshot(posts,when,confirmation=null){
  const now=Date.parse(when),feed=normalizeFeed({status:'live',resets:posts.filter(p=>!p.visibilityOnly),posts,resetConfirmation:confirmation},now)
  const state=resolveResetTimeline(collectPosts(feed),feed.records,feed.resetConfirmation,now,resetHistory(feed,now))
  return {now,feed,...state,shown:displayEstimate(state.estimate,now)||displayPlan(state.plan,now)}
}

test('credible replies replace the deadline countdown and match the reminder exactly',()=>{
  const before=snapshot([plan4pm],'2026-12-26T22:25:36Z',previous)
  assert.equal(before.shown.scheduledAt,'2026-12-27T00:00:00.000Z')
  assert.equal(targetKind(before.shown),'deadline')
  const after=snapshot([...replies,plan4pm],'2026-12-26T22:25:36Z',previous)
  assert.equal(after.shown.scheduledAt,'2026-12-26T22:34:01.000Z')
  assert.equal(targetKind(after.shown),'reply')
  assert.deepEqual(resetClock(after.shown,after.latest,after.now),{mode:'countdown',days:0,time:'00:08:25'})
  // The announced plan and the last measurement remain available for checking.
  assert.equal(after.plan.scheduledAt,'2026-12-27T00:00:00.000Z')
  assert.equal(after.plan.phase,'scheduled')
  assert.equal(after.latest.at,Date.parse(previous.observedAt))
  const backend=contextualCountdown([plan4pm,...replies],after.plan,previous,after.now)
  assert.equal(backend.scheduledAt,after.shown.scheduledAt)
  assert.equal(backend.record.id,after.shown.record.id)
  const input={zone:'Asia/Shanghai',plan:after.shown,original:after.plan}
  assert.deepEqual(dayEvents('2026-12-27',input).map(e=>[e.kind,e.target]),[['estimated','reply'],['planned','deadline']])
  assert.deepEqual(dayEvents('2026-12-26',{...input,zone:'UTC'}).map(e=>e.kind),['estimated'])
})

test('an estimate that reaches zero returns to the original plan without a completion',()=>{
  const state=snapshot([...replies,plan4pm],'2026-12-26T22:34:01Z',previous)
  assert.equal(displayEstimate(state.estimate,state.now),null)
  assert.equal(state.shown.phase,'scheduled')
  assert.equal(state.shown.completedAt,null)
  assert.equal(resetClock(state.shown,state.latest,state.now).time,'01:25:59')
  assert.equal(displayEstimate(state.estimate,state.now-1000).remainingMs,1000)
})

test('a measurement stops every countdown, even when it names one of the replies',()=>{
  for(const row of [plan4pm,replies[2],replies[0]]){
    const done={...proof(row,0),sourceAt:'2026-12-26T22:33:59Z',observedAt:'2026-12-26T22:33:59Z'}
    const state=snapshot([...replies,plan4pm],'2026-12-26T22:34:00Z',done)
    assert.equal(state.estimate,null,row.id)
    assert.equal(state.shown.phase,'observed',row.id)
    assert.equal(state.shown.completedAt,Date.parse(done.observedAt),row.id)
    assert.deepEqual(resetClock(state.shown,state.latest,state.now),{mode:'elapsed',days:0,time:'00:00:01'},row.id)
  }
})

test('a date-only preview becomes a countdown only after a credible reply',()=>{
  const day=dec('2138509638547222619','Tomorrow = Reset','2026-12-31T05:36:44Z',{visibilityOnly:false,isReply:true,replyingTo:'Cowsep'})
  const cue=dec('2138700000000000001','It is time','2026-12-31T23:50:00Z'),reply=dec('2138700000000000002','@b You have 15 mins','2026-12-31T23:52:00Z')
  assert.equal(snapshot([reply,day],'2026-12-31T23:53:00Z').shown,null)
  const state=snapshot([reply,cue,day],'2026-12-31T23:53:00Z')
  assert.equal(state.shown.scheduledAt,'2027-01-01T00:07:00.000Z')
  assert.equal(state.estimate.source,'day')
  assert.equal(state.day.record.id,day.id)
  assert.equal(snapshot([reply,cue],'2026-12-31T23:53:00Z').shown,null)
})
