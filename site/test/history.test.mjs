import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeFeed} from '../../src/lib/domain.mjs'
import {historyStats, resetHistory, dayEvents} from '../src/codex/history.mjs'

const now = Date.parse('2026-12-01T00:00:00Z')
const at = hours => new Date(Date.parse('2026-10-24T23:00Z') + hours * 3600000).toISOString()
function post(number, hours, original, fields = {}) {
  const id = '21114927380259599'+number
  return {id, postedAt:at(hours), url:'https://x.com/thsottiaux/status/'+id, category:'reset',
    resetType:'automatic', textStatus:'verified', original, ...fields}
}
const build = (resets, extra = {}) => resetHistory(normalizeFeed({resets, ...extra}, now), now)
const plan = post(10, 0, 'We will reset in 2 hours.')
const done = post(11, 3, 'The reset is complete.')
const proof = {id:plan.id, url:plan.url, kind:'reset', state:'confirmed', sourceAt:plan.postedAt,
  confirmationSource:'tibo_confirmed', observedAt:at(2), confirmedAt:done.postedAt, confirmationUrl:done.url}

test('an older plan, observation and confirmation are one thread with distinct timestamps', () => {
  const groups = build([done,plan,done], {posts:[plan,done], resetConfirmation:proof})
  assert.equal(groups.length, 1)
  assert.deepEqual(groups[0].entries.map(x => x.kind), ['plan','observed','confirmed'])
  assert.deepEqual(groups[0].entries.map(x => x.at), [0,2,3].map(n => Date.parse(at(n))))
  const stats = historyStats(groups,'UTC')
  assert.equal(stats.actualCount, 0)
  assert.equal(stats.samples.length, 1)
  assert.equal(stats.samples[0].at, Date.parse(done.postedAt))
  assert.equal(stats.median, null)
})

test('explicit links connect old plans, unrelated next-day completions and other scopes stay separate', () => {
  const later = post(12, 30, 'The reset is complete.')
  const credit = post(13, 1, 'Banked reset complete.', {resetType:'banked'})
  const groups = build([plan,done,later,credit])
  assert.equal(groups.length, 3)
  assert.equal(groups.find(g => g.id===plan.id).entries[1].id, done.id)
  assert.equal(historyStats(groups, 'UTC').samples.length, 2)
  const reply = {...later, isReply:true, replyingTo:'thsottiaux', inReplyToId:plan.id, parent:plan}
  assert.equal(build([plan, reply]).length, 1)
  const other = post(14, 1, 'We will reset in 4 hours.')
  assert.equal(build([plan, other, done]).length, 3)
})

test('cancelled plans, future targets, hidden and forecast-only posts never supply a reset time', () => {
  const cancelled = post(15, 1, 'The reset is cancelled.', {category:'post'})
  const hidden = post(16, 2, 'Reset complete.', {visibilityOnly:true})
  const forecast = post(17, 2, 'Signal.', {category:'forecast'})
  const bad = {...proof,confirmationUrl:'javascript:alert(1)'}
  const groups = build([plan, hidden, forecast], {posts:[plan,cancelled], resetConfirmation:bad})
  assert.deepEqual(groups.map(g => g.latest.kind), ['cancelled'])
  assert.deepEqual(historyStats(groups,'UTC').samples, [])
  assert.deepEqual(historyStats(build([plan]),'UTC').samples, [])
  assert.deepEqual(historyStats(build([]),'UTC').weekdays, [0,0,0,0,0,0,0])
})

test('actual times are deduplicated across posts, without replacing missing times or counting credits', () => {
  const groups = build([
    post(20, 1, 'Global and credit', {resetTypes:['banked','automatic'],resetAt:at(2)}),
    post(21, 3, 'Second source', {resetAt:at(2)}),
    post(22, 4, 'Credit', {resetType:'banked',resetAt:at(5)}),
    post(23, 6, 'Unknown type', {resetType:'unknown',resetAt:at(6)}),
    post(24, 7, 'Other announcement'),
    post(25, 8, 'Another global reset', {resetAt:at(8)}),
    post(26, 14, 'Global reset', {resetAt:at(12)})
  ])
  const stats = historyStats(groups,'UTC')
  assert.equal(stats.basis,'actual')
  assert.equal(stats.samples.length,3)
  assert.deepEqual(stats.intervals,[4,6].map(n=>n*3600000))
  assert.equal(stats.median,5*3600000)
  assert.equal(historyStats(groups,'UTC','announcement').samples.length, 4)
})

test('local bins handle date changes and repeated DST hours while durations use absolute times', () => {
  const groups = build([post(30, 0, 'One'),post(31, 1.5, 'Two'),post(32, 2.5, 'Three')])
  const utc = historyStats(groups,'UTC')
  assert.deepEqual(Object.keys(utc.byDay),['2026-10-24','2026-10-25'])
  assert.equal(utc.weekdays[5], 1)
  const london = historyStats(groups,'Europe/London')
  assert.deepEqual(Object.keys(london.byDay),['2026-10-25'])
  assert.equal(london.bins[6][0].length, 3)
  assert.equal(london.median, 75*60000)
  const beijing = historyStats(groups,'Asia/Shanghai')
  assert.equal(beijing.bins[6][2].length, 2)
  assert.equal(beijing.bins[6][3].length, 1)
  assert.equal(beijing.median,london.median)
})

test('a thread rooted in a regular post can connect a plan and a later provider confirmation', () => {
  const root = post(40, -1, 'Holiday update', {category:'post'})
  const reply = {parent:root,isReply:true,inReplyToId:root.id,replyingTo:'thsottiaux'}
  const target = {...plan,...reply}
  const followup = post(41, 35, 'The reset is complete.',reply)
  const groups = build([target,followup],{posts:[root,target,followup]})
  assert.deepEqual(groups.map(g => g.entries.map(e => e.kind)), [['plan','confirmed']])
  const notice = post(42, 30, 'Update about the holiday rollout.')
  const resetConfirmation = {...proof, id:root.id, url:root.url, confirmationUrl:notice.url, confirmedAt:notice.postedAt}
  const provider = build([target,notice],{resetConfirmation})
  assert.deepEqual(provider.map(g => g.entries.map(e => e.kind)), [['plan','observed','confirmed']])
  assert.equal(historyStats(provider,'UTC').actualCount,0)
})

test('conversational replies and an observation predating its plan cannot become reset evidence', () => {
  const reply = post(50, 3, '@other Got through.',{isReply:true,replyingTo:'other'})
  const observation = {...proof,confirmationSource:'operator_observed', observedAt:at(-1)}
  const groups = build([plan,reply],{resetConfirmation:observation})
  assert.deepEqual(groups.map(g=>g.entries.map(e=>e.kind)), [['plan']])
  const one = build([post(51, 2, 'Global reset.',{resetAt:at(1)})])
  assert.equal(historyStats(one,'UTC').basis,'announcement')
  assert.equal(historyStats(one,'UTC','actual').samples[0].at,Date.parse(at(1)))
})

test('a conflicting provider link cannot turn a credit-only notice into a global reset', () => {
  const credit = {...done,resetType:'banked',original:'The banked reset is complete.'}
  const groups = build([plan,credit],{resetConfirmation:proof})
  assert.equal(groups.length,2)
  assert.equal(historyStats(groups,'UTC').samples.length,0)
})

const observation = (record, hours) => ({id:record.id, observedAt:at(hours)})
const historical = (resets, observations, extra = {}) => resetHistory({
  ...normalizeFeed({resets, ...extra}, now), observations
}, now)

test('archive and latest proof use the first reading per reset, including plans without a completion post', () => {
  const later = post(60, 24, 'Global reset landing tomorrow by 4pm PST.')
  const groups = historical([later,done,plan], [
    observation(done, 3), observation(plan, 2.5), observation(plan, 2),
    observation(later, 46), observation(later, 46)
  ], {resetConfirmation:proof})
  assert.equal(groups.length,2)
  assert.deepEqual(groups.map(g => g.entries.map(e => e.kind)), [['plan','observed'],['plan','observed','confirmed']])
  const stats = historyStats(groups, 'UTC')
  assert.equal(stats.basis,'observed')
  assert.equal(stats.observedCount,2)
  assert.equal(stats.actualCount,0)
  assert.equal(stats.median,44*3600000)
  assert.deepEqual(stats.samples.map(s => [s.record.id,s.at,s.url]), [plan,later].map((r,i) =>
    [r.id,Date.parse(at(i ? 46 : 2)),'https://codex-reset.com/api/timeline']))
  assert.deepEqual(Object.keys(stats.byDay),['2026-10-25','2026-10-26'])
  assert.deepEqual(historyStats(groups,'UTC','announcement').samples.map(s => s.id), [done.id])
  assert.equal(historyStats(groups,'UTC','actual').basis,'observed')
})

test('the chart chooses sufficient effective times first and keeps all three series independent', () => {
  const a = post(61, 0, 'Global reset.', {resetAt:at(1)})
  const b = post(62, 24, 'Global reset.')
  const c = post(63, 48, 'Global reset.', {resetAt:at(49)})
  const observations = [observation(a, 2), observation(b, 25)]
  const few = historical([a,b], observations)
  assert.equal(historyStats(few,'UTC').basis,'observed')
  assert.equal(historyStats(few,'UTC','actual').samples.length,1)
  const all = historical([a,b,c], observations)
  assert.equal(historyStats(all,'UTC').basis,'actual')
  assert.equal(historyStats(all,'UTC').median,48*3600000)
  assert.equal(historyStats(all,'UTC','observed').median,23*3600000)
  assert.equal(historyStats(all,'UTC','announcement').median,24*3600000)
  const duplicate = historical([a,b], [observation(a, 26), observation(b, 26)])
  assert.equal(historyStats(duplicate,'UTC').basis,'announcement')
  assert.equal(historyStats(duplicate,'UTC','observed').samples.length,1)
})

test('historical readings require a live global thread, a matching ID and a valid past time', () => {
  const credit = post(64, 2, 'Banked reset.', {resetType:'banked'})
  const unknown = post(65, 3, 'A post.', {resetType:'unknown'})
  const hidden = post(66, 4, 'Global reset.', {visibilityOnly:true})
  const other = post(67, 5, 'Global reset.')
  const cancelled = post(68, 1, 'The reset is cancelled.', {category:'post'})
  const groups = historical([plan,credit,unknown,hidden,other], [
    observation(credit, 6), observation(unknown, 6), observation(hidden, 6), observation(done, 6),
    observation(other, 4), observation(plan, 2), null, {id:other.id,observedAt:'invalid'},
    {id:other.id,observedAt:new Date(now+1).toISOString()}
  ], {posts:[plan,cancelled], resetConfirmation:proof})
  assert.ok(groups.some(group => group.cancelled))
  assert.ok(groups.every(group => !group.observed))
  assert.equal(historyStats(groups,'UTC').observedCount,0)
  assert.equal(historyStats(historical([plan],[observation(plan,-1)]),'UTC').observedCount,0)
})

test('timeline plans distinguish deadlines, estimates and fixed times using the reset clock', () => {
  for (const [text,kind] of [
    ['Global reset landing tomorrow by 4pm PST.', 'deadline'],
    ['We will reset within 10 minutes.', 'deadline'],
    ['Reset in 10min.', 'estimate'],
    ['Global reset at 6pm PST.', 'scheduled']
  ]) assert.equal(build([post(69, 0, text)])[0].plan.directive.targetKind, kind, text)
})

test('a calendar day keeps publication, observation, effective and planned times apart', () => {
  const zone='Asia/Shanghai'
  const post={id:'1',postedAt:'2026-12-28T17:00:00Z'} // Dec 29 in Beijing
  const input={zone,records:[post],readings:[{kind:'observed',id:'1',at:Date.parse('2026-12-29T01:00:00Z'),url:'https://codex-reset.com/'}],
    groups:[{actual:{id:'1',at:Date.parse('2026-12-28T18:00:00Z'),record:post}},{announcement:{id:'2',at:1}}],
    plan:{scheduledAt:'2026-12-29T03:00:00Z',record:post}}
  assert.deepEqual(dayEvents('2026-12-29',input).map(e=>e.kind),['published','actual','observed','planned'])
  assert.deepEqual(dayEvents('2026-12-28',input),[])
  // Without a recorded effective time there is no effective entry.
  assert.deepEqual(dayEvents('2026-12-29',{zone,records:[post]}).map(e=>e.kind),['published'])
})
