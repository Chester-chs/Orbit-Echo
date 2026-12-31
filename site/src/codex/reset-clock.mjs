import {latestResetInfo} from '../../../src/lib/latest-reset.mjs'
import {getResetPlanState, formatPlanCountdown, interpretResetDirective, preferResetConfirmation} from '../../../src/lib/reset-plan.mjs'
import {clockParts, wallInstants} from './codex-data.mjs'

const HOUR = 3600000
const DAY = 24 * HOUR
const isGlobal = row => row.resetTypes?.includes('automatic') ||
  !(row.type === 'banked' || row.resetType === 'banked' || row.resetTypes?.includes('banked'))

// Resolve the evidence once per feed snapshot, not once per second. A banked
// credit is a separate offer and must not replace the global reset clock.
export function resolveResetTimeline(posts, records, confirmation, now, groups = []) {
  // The public timeline can receive a confirmation before the historical feed.
  // Preserve the richer resetAt from the archive when both include the post.
  const byId = new Map(posts.map(row => [row.id,row]))
  for (const row of records) {
    const post = byId.get(row.id)
    if (!post || post.visibilityOnly || row.resetAt || row.type === 'scheduled' || !isGlobal(row)) {
      byId.set(row.id,row)
    }
  }
  const rows = [...byId.values()].filter(isGlobal)
  const source = byId.get(confirmation?.id)
  const primary = source && !isGlobal(source) ? null : confirmation
  // History has already checked thread ownership, scope, order and cancellations.
  // Only a measurement linked to a real global post can supply the missing time.
  let proof = primary
  for (const group of groups) {
    const sample = group.observed
    if (!sample || !sample.record || group.cancelled || !['automatic','mixed'].includes(group.scope)) continue
    const row = byId.get(sample.id)
    if (!row || !isGlobal(row) || row.visibilityOnly || !(sample.at >= Date.parse(row.postedAt) && sample.at <= now)) continue
    const at = new Date(sample.at).toISOString()
    proof = preferResetConfirmation(proof, {
      id:row.id, url:row.url, kind:'reset', state:'confirmed', sourceAt:at,
      confirmationSource:'operator_observed', observedAt:at
    }, now)
  }
  const latest = latestResetInfo(rows.filter(r => r.category === 'reset' || !r.category), rows, proof, now)
  if (latest?.basis === 'observed' && proof?.id !== primary?.id) latest.sourceUrl = 'https://codex-reset.com/api/timeline'
  let plan = rows.some(r => r.type === 'scheduled') ? getResetPlanState(rows, now, proof) : null
  // A recorded effective time in a direct follow-up can precede the confirmation feed.
  if (plan && ['scheduled','awaiting'].includes(plan.phase) && latest?.basis === 'actual'
      && latest.at >= Date.parse(plan.record.postedAt)
      && [latest.record.id,latest.record.inReplyToId,latest.record.parent?.id].includes(plan.record.id)) {
    plan = {...plan,phase:'completed',completedAt:latest.at,confirmation:latest.record,remainingMs:0}
  }
  return {latest, plan, day:announcedDay(rows,latest,now)}
}

// A calendar day is not an exact appointment or a deadline. Replies can clarify
// the author's date without qualifying as a timed plan or a notification.
function announcedDay(rows, latest, now) {
  const zone = 'America/Los_Angeles'
  const recent = rows.filter(r => !r.visibilityOnly && ['mirror','verified'].includes(r.textStatus) &&
    r.url === 'https://x.com/thsottiaux/status/' + r.id && /^\d{15,22}$/.test(r.id) &&
    Date.parse(r.postedAt) <= now && now - Date.parse(r.postedAt) <= 3 * DAY)
    .sort((a,b)=>Date.parse(b.postedAt)-Date.parse(a.postedAt))
  for (const record of recent) {
    const posted = Date.parse(record.postedAt)
    if (latest && latest.basis !== 'announcement' && latest.at >= posted) return null
    if (interpretResetDirective(record)) return null
    const text = String(record.original || '').trim().replace(/^@\w+\s+/, '')
    if (!/^(?:tomorrow\s*=\s*(?:codex\s+)?reset|we(?: will|['’]ll) reset(?: again)? tomorrow|(?:global |codex )?reset tomorrow)[.!]?$/i.test(text)) continue
    const date = clockParts(posted, zone).date
    const midnight = days => wallInstants(new Date(Date.parse(date+'T00:00Z') + days*DAY)
      .toISOString().slice(0,10),'00:00',zone)[0]
    const start = midnight(1), end = midnight(2)
    return start < end && now < end ? {record,start,end} : null
  }
  return null
}

// The shared parser sets approximate both for relative times ("in 10 min")
// and for upper bounds ("by 4pm"). Only the latter is a deadline.
export function targetKind(plan) {
  if (plan?.before) return 'deadline'
  if (!plan?.approximate) return 'scheduled'
  return /\bwithin\b|\bby\s+(?:end of\b|eod\b|\d)|分钟内|小时内/i.test(plan.record?.original || '')
    ? 'deadline' : 'estimate'
}

// Derive time from absolute instants. Never promote a deadline or the date of
// an announcement to a completed reset, even if the page was asleep at zero.
export function displayPlan(plan, now) {
  if (!plan) return null
  if (plan.phase === 'completed' || plan.phase === 'observed') {
    return Number.isFinite(plan.completedAt) && now - plan.completedAt < HOUR ? plan : null
  }
  if (plan.phase === 'cancelled') {
    return now - Date.parse(plan.confirmation?.postedAt) < DAY ? plan : null
  }
  const target = Date.parse(plan.scheduledAt)
  if (!Number.isFinite(target) || now - target >= DAY) return null
  return target <= now ? {...plan,phase:'awaiting',remainingMs:0} : plan
}

export function resetClock(plan, latest, now) {
  const end = plan?.phase === 'scheduled' ? Date.parse(plan.scheduledAt) : NaN
  const countdown = end > now
  const known = ['actual','observed','confirmed'].includes(latest?.basis) && Number.isFinite(latest.at) && latest.at <= now
  if (!countdown && !known) return null
  const seconds = countdown ? Math.ceil((end - now) / 1000) : Math.floor((now - latest.at) / 1000)
  if (!Number.isFinite(seconds)) return null
  return {
    mode:countdown?'countdown':'elapsed',
    days:Math.floor(seconds / 86400),
    time:formatPlanCountdown(seconds % 86400 * 1000)
  }
}
