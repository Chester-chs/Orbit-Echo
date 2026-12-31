import assert from 'node:assert/strict'
import test from 'node:test'
import {normalizeFeed} from '../../src/lib/domain.mjs'
import {collectPosts} from '../src/codex/codex-data.mjs'
import {resetHistory} from '../src/codex/history.mjs'
import {displayPlan, resetClock, resolveResetTimeline, targetKind} from '../src/codex/reset-clock.mjs'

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
