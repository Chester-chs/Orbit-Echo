import {announcementTypes} from '../../../src/lib/calendar.mjs'
import {completionPlanId, interpretResetDirective, normalizeResetConfirmation, tiboReplyContext} from '../../../src/lib/reset-plan.mjs'
import {clockParts, collectPosts} from './codex-data.mjs'
import {targetKind} from './reset-clock.mjs'

const hour = 3_600_000
const time = value => typeof value === 'string' ? Date.parse(value) : NaN
const byTime = (a, b) => a.at - b.at
const isGlobal = item => ['automatic','mixed'].includes(item.scope)
const sameScope = (group, item) => group && (group.scope === item.scope || (isGlobal(group) && isGlobal(item)))
const timelineUrl = 'https://codex-reset.com/api/timeline'

function readPost(record, now) {
  const at = time(record.postedAt)
  if (!record.id || record.visibilityOnly || !(at <= now) || record.category === 'forecast') return
  const announcement = (!record.category || record.category === 'reset') &&
    ['automatic','banked','unknown'].includes(record.type)
  // A cancelled plan is retained in the general posts list, outside the reset archive.
  if (!announcement && record.type !== 'scheduled' && !/cancel|postpone|delay|取消|推迟/i.test(record.original)) return
  const directive = interpretResetDirective(record)
  if (!announcement && !directive) return
  const reply = tiboReplyContext(record, {parent:record.parent})
  // Some mirrors tag conversational replies such as “Got through” as resets.
  if (reply.reason === 'reply_to_other' && !(time(record.resetAt) <= now) &&
      !/\breset(?:s|ting)?\b|重置/i.test(record.original)) return
  const types = announcementTypes(record)
  const scope = types.length > 1 ? 'mixed' : directive?.scope || types[0] || 'unknown'
  const kind = ({scheduled:'plan', completed:'confirmed', cancelled:'cancelled'})[directive?.kind] || 'announcement'
  if (kind === 'plan') directive.targetKind = targetKind({...directive, record})
  const parent = reply.selfReply && (record.inReplyToId || record.parent?.id)
  return {id:record.id, at, scope, kind, record, parent, directive}
}

// A self-reply or a provider ID can link old records. For an unthreaded completion,
// apply the site's plan matcher at the time of the post, not the current date.
function relatedPlan(item, plans) {
  if (!['confirmed','cancelled'].includes(item.kind)) return
  const candidates = plans.filter(plan => plan.scope === item.scope && plan.at < item.at &&
    (item.parent ? plan.parent === item.parent : item.at <= time(plan.directive.scheduledAt) + 6 * hour))
  if (candidates.length !== 1) return
  if (item.parent || item.kind === 'cancelled') return candidates[0].id
  return completionPlanId(item.record, [candidates[0].record], item.at)
}

export function resetHistory(feed, now = Date.now()) {
  const proof = normalizeResetConfirmation(feed.resetConfirmation, now)
  const confirmedId = proof?.confirmationSource === 'tibo_confirmed' && proof.confirmationUrl.split('/').at(-1)
  const rows = new Map(collectPosts(feed).map(post => [post.id, post]))
  // A shortened posts response may omit the type or effective time from the archive.
  for (const row of feed.records) rows.set(row.id, row)
  const items = [...rows.values()].map(record => readPost(record, now)).filter(Boolean).sort(byTime)
  const groups = new Map(), byId = new Map(), byActual = new Map(), plans = []
  function proofOwner() {
    if (byId.has(proof.id)) return byId.get(proof.id)
    const replies = plans.filter(plan => plan.parent === proof.id)
    if (replies.length === 1) return byId.get(replies[0].id)
  }
  for (const item of items) {
    const actual = time(item.record.resetAt)
    const hasActual = ['announcement','confirmed'].includes(item.kind) && actual <= now
    const linked = item.id === confirmedId && proofOwner()
    const parent = byId.get(item.parent)
    const related = sameScope(parent, item) ? parent : byId.get(relatedPlan(item, plans))
    const key = (isGlobal(item) ? 'automatic' : item.scope) + '/' + actual
    let group = sameScope(linked, item) ? linked : related || (hasActual && byActual.get(key))
    // Preserve separate resets when two effective times or distinct plans conflict.
    if (!group || (hasActual && group.actual && group.actual.at !== actual) ||
        (item.kind === 'plan' && group.plan)) {
      group = {id:item.id, scope:item.scope, entries:[]}
      groups.set(item.id, group)
    }
    if (item.scope === 'mixed') group.scope = 'mixed'
    byId.set(item.id, group)
    group.entries.push(item)
    if (item.kind === 'plan') {
      plans.push(item)
      group.plan = item
    } else if (item.kind === 'cancelled') {
      group.cancelled = item
      const index = plans.indexOf(group.plan)
      if (index >= 0) plans.splice(index, 1)
    } else {
      group.announcement ||= item
      if (hasActual && !group.actual) {
        group.actual = {...item, kind:'actual', at:actual}
        group.entries.push(group.actual)
        byActual.set(key, group)
      }
    }
  }

  // Each plan may be present in the historical archive and the latest proof.
  // Keep the first observation, independent of the order these sources arrive.
  function observe(group, id, at, url) {
    if (!group || group.cancelled || group.scope === 'banked' || !(at <= now)) return
    const source = group.entries.find(entry => entry.id === id) || group.plan || group.announcement
    if (at < (group.plan?.at ?? source?.at ?? -Infinity) || group.observed?.at <= at) return
    group.observed = {kind:'observed', id, at, url, record:source?.record}
  }
  for (const row of Array.isArray(feed.observations) ? feed.observations : []) {
    const group = byId.get(row?.id)
    if (group && isGlobal(group)) observe(group, row.id, time(row.observedAt), timelineUrl)
  }
  if (proof) {
    const group = proofOwner() || byId.get(confirmedId) ||
      {id:proof.id, scope:'unknown', entries:[]}
    const earliest = group.plan?.at ?? -Infinity
    const observed = time(proof.observedAt), confirmed = time(proof.confirmedAt)
    observe(group, proof.id, observed, 'https://codex-reset.com/')
    const noticeOwner = byId.get(confirmedId)
    if (confirmedId && (!noticeOwner || noticeOwner === group) && confirmed >= earliest && confirmed <= now) {
      const notice = group.entries.find(e => e.id === confirmedId && ['announcement','confirmed'].includes(e.kind))
      if (notice && notice.at === confirmed) notice.kind = 'confirmed'
      else if (notice?.kind !== 'confirmed') group.entries.push({kind:'confirmed', at:confirmed, url:proof.confirmationUrl})
    }
    if (group.entries.length || group.observed) groups.set(group.id, group)
  }

  return [...groups.values()].map(group => {
    if (group.observed) group.entries.push(group.observed)
    group.entries.sort(byTime)
    group.latest = group.entries.at(-1)
    return group
  }).sort((a,b) => b.latest.at - a.latest.at)
}

// Keep publication and effective times in separate series. Neither an observation,
// a planned target, nor a confirmation timestamp can fill a missing resetAt.
export function historyStats(groups, zone, requested) {
  const global = groups.filter(group => isGlobal(group) && !group.cancelled)
  const actual = global.map(group => group.actual).filter(Boolean)
  // Two posts can refer to the same reading, even if their threads are separate.
  const observed = [...new Map(global.filter(g => g.observed).map(g => [g.observed.at, g.observed])).values()]
  const announcement = global.map(group => group.announcement).filter(Boolean)
  const series = {actual, observed, announcement}
  const fallback = actual.length >= 2 ? 'actual' : observed.length >= 2 ? 'observed' : 'announcement'
  const basis = requested === 'announcement' || (['actual','observed'].includes(requested) && series[requested].length)
    ? requested : fallback
  const samples = series[basis].sort(byTime)
  const byDay = Object.create(null)
  const bins = Array.from({length:7}, () => Array.from({length:8}, () => []))
  const intervals = []
  for (const [index, sample] of samples.entries()) {
    const {date, time} = clockParts(sample.at, zone)
    const weekday = (new Date(date + 'T00:00Z').getUTCDay() + 6) % 7
    const bin = Math.floor(Number(time.slice(0,2)) / 3)
    byDay[date] ||= []
    byDay[date].push(sample)
    bins[weekday][bin].push(sample)
    const gap = sample.at - samples[index - 1]?.at
    if (gap > 0) intervals.push(gap)
  }
  intervals.sort((a,b) => a - b)
  const mid = Math.floor(intervals.length / 2)
  const median = intervals.length ? (intervals[mid] + intervals[Math.floor((intervals.length - 1) / 2)]) / 2 : null
  const weekdays = bins.map(row => row.reduce((sum, cell) => sum + cell.length, 0))
  return {basis, samples, actualCount:actual.length, observedCount:observed.length, byDay, bins, weekdays, intervals, median}
}

// One day in chronological order. Every entry names the kind of time it carries.
// Effective times come only from a recorded resetAt, never from another series.
export function dayEvents(day, {zone, records = [], groups = [], readings = [], plan, original}) {
  const on = at => Number.isFinite(at) && clockParts(at, zone).date === day
  const published = records.map(record => ({kind:'published', id:record.id, at:time(record.postedAt), record}))
  const actual = groups.map(group => group.actual).filter(Boolean)
    .map(entry => ({kind:'actual', id:entry.id, at:entry.at, record:entry.record}))
  const observed = readings.map(entry => ({...entry, kind:'observed'}))
  // An estimate from a reply is listed beside the announced plan, not instead of it.
  const planned = [plan, original].filter(Boolean).map(entry => ({kind:entry.estimated ? 'estimated' : 'planned',
    id:entry.record?.id || 'plan', at:time(entry.scheduledAt), record:entry.record, target:targetKind(entry)}))
  return [...published, ...observed, ...actual, ...planned].filter(entry => on(entry.at)).sort(byTime)
}
