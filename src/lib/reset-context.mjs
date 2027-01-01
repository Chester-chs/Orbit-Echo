import {announcedDay,classifyTiboPost,clockInDay,interpretResetDirective,provesEarlier,resetEvidence} from './reset-plan.mjs'

// Tibo often gives the final minutes in a reply such as "You have 10 mins".
// Such a line means nothing alone. It counts only next to an announced reset
// and with a second link: a cue post, the same thread or a matching message.
const MINUTE = 60_000, HOUR = 60 * MINUTE
const FEED = 'https://codex-reset.com/api/feed'
const sources = new Set([FEED, 'https://codex-reset.com/tibo/x'])
const LONGEST = 60, KEEP = 3 * HOUR, SETTLE = HOUR
const dateOf = row => Date.parse(row?.postedAt)
const canonical = row => typeof row?.id === 'string' && /^\d{15,22}$/.test(row.id) &&
  row.url === 'https://x.com/thsottiaux/status/' + row.id && ['mirror','verified'].includes(row.textStatus)
const card = row => row?.resetType === 'banked' || row?.type === 'banked' || !!row?.resetTypes?.includes('banked') ||
  /\bbanked\b|\breset (?:credits?|cards?)\b|重置[卡券]/i.test(row?.original || '')

const words = {two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,fifteen:15,twenty:20,thirty:30}
const count = `(\\d{1,2}|${Object.keys(words).join('|')})(?:\\s*(?:-|–|to|or)\\s*(\\d{1,2}))?`
const span = `(?:(?:about|around|roughly|approximately|approx|another|the next|~)\\s*){0,2}${count}(?:\\s*-?ish)?\\s*(?:more\\s+)?(?:minutes?|mins?|m)`
const resetWord = `(?:(?:the|next|codex|global|usage|rate|limits?) ){0,3}reset(?:s|ting)?`
const verb = `(?:land(?:s|ing)?|coming|happen(?:s|ing)?|live|incoming|done|out|there|ready|complete|propagated)`
const friends = `(?: (?:folks|everyone|everybody|all|guys|friends|y'all))?`
const tail = `(?: or so| max| tops)?(?: from now)?`
const rule = text => new RegExp('^' + text + '$', 'i')
// A clause that names the reset itself.
const explicit = [
  rule(`(?:we(?: are|'re| will|'ll) )?${resetWord}(?: (?:all|usage|rate|codex|limits?|for everyone)){0,4}(?: (?:is|are|will|should))?(?: be)?(?: ${verb})?(?: (?:in|within)|\\s*[:~]| t-)?\\s*${span}${tail}(?: left| to go)?${friends}`),
  rule(`(?:t-)?${span}(?: left)? (?:to|until|till|before) ${resetWord}`),
  rule(`(?:还有|再过|再等)?\\s*(\\d{1,2})\\s*分钟(?:后|内)?(?:就|将|会)?重置`)
]
// A clause that counts down to something it does not name.
const lead = `(?:just )?(?:(?:give|allow) (?:it|us|me) |you(?: have|'ve)?(?: got)? |we(?: have|'ve)?(?: got)? |(?:please )?wait |(?:less than|under) |eta(?: is|:)? |(?:(?:it|this|they|everything)(?: is| are|'s|'ll| will| should)? |is |are |should |will )?(?:be )?(?:all )?(?:(?:${verb}|set|check again|look again) )?(?:in|within) |t-)`
const ending = `(?: left| to go| remaining| from now)`
const phrase = [
  rule(`${lead}${span}${tail}${ending}?(?: (?:for (?:it|everything) )?to (?:land|propagate|roll out|go live|show up|finish|complete))?${friends}`),
  rule(`(?:just |only )?${span}${ending}${friends}`),
  rule(`(?:just |only )?(?:about |around )?another ${count}\\s*(?:minutes?|mins?|m)${friends}`),
  rule(`(?:just |only )?(?:about |around )?${count} more (?:minutes?|mins?|m)${friends}`),
  rule(`(?:还有|再等|再过|等)\\s*(\\d{1,2})\\s*分钟(?:左右|就好)?`)
]
const bare = rule(span)
// "Give me 10 minutes" can be about anything. These forms say that something is already on its way.
const underway = /^(?:just )?(?:give|allow) it\b|\bt-|\b(?:left|to go|remaining|another|more)\b|\bto (?:land|propagate|roll out|go live)\b|再等|再过|还有/i
const extension = /\b(?:another|more|left|to go|remaining)\b|再等|再过/i
// Words that may surround a countdown without changing what it says.
const filler = rule(`(?:(?:(?:it|we|you|everything|things|all)(?: will|'ll)? |should |will |then |and |you're |we're )*(?:be )?(?:all |fully )?(?:set|good|live|there|done|ready|propagated)(?: (?:soon|by then))?|almost (?:there|done|ready)|nearly there|stay tuned|hang (?:tight|on|in there)|patience|enjoy|soon|get ready|hurry(?: up)?|tick tock|go go(?: go)?|yes|yep|yeah|ok|okay|sorry|thanks|thank you|happy holidays)`)
const resetCue = rule(`(?:time (?:to|for (?:a |the |another )?)\\s*reset|it(?: is|'s) (?:reset time|time (?:to|for (?:a |the |another )?)\\s*reset)|reset time|(?:pressing|pushing|hitting|pressed|pushed|hit) the (?:reset )?button(?: now)?|(?:the )?(?:reset )?button (?:is |has been )?(?:pressed|pushed)|reset(?:ting)? (?:is )?(?:now|incoming|on its way|rolling out(?: now)?|starting(?: now)?|started|underway|in progress))`)
const timeCue = rule(`(?:it(?: is|'s) (?:finally )?time|the time has come|it(?: is|'s) happening)`)
const holdBack = rule(`(?:(?:sorry )?(?:it(?: is|'s) )?(?:slightly |a bit )?(?:delayed|postponed|on hold|cancell?ed)|false alarm|change of plans?|not today|(?:it(?: is|'s) )?taking (?:a bit |a little )?longer)`)

const minutesOf = match => {
  const values = match.slice(1).filter(Boolean).map(value => words[value.toLowerCase()] ?? Number(value))
  // The later end of "10-15 mins" cannot promise a time that is too early.
  return values.length ? Math.max(...values) : NaN
}
function read(original) {
  if (String(original || '').length > 600) return null
  let text = String(original || '').replace(/https?:\/\/\S+/g, ' ').trim().replace(/^(?:@\w+[\s,:]*){1,5}/, '')
  // A joke, a question or a long explanation is not a countdown.
  if (!text || text.length > 160 || /[?？"“”😂🤣😜😝😉🙃🤡]/u.test(text)) return null
  if (/\d\s*M\b/.test(text)) return null // "10M" is ten million users, not ten minutes.
  text = text.replace(/[’‘]/g, "'").replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, ' ')
    .replace(/\bapprox\./gi, 'approx').replace(/\bt\s*(?:[-−–]|minus)\s*(?=\d)/gi, 't-').replace(/(\d)\s*[-–]\s*(?=\d)/g, '$1-')
  const parts = text.split(/(?<!\d)\.|\.(?!\d)|[!。！,，;；…\n]+|\s[-–—]+\s|\s+and\s+(?=(?:it|we|you|everything|should|then)\b)/i)
    .map(part => part?.replace(/\s+/g, ' ').trim()).filter(Boolean)
  if (!parts.length || parts.length > 5) return null
  const found = {}
  for (const part of parts) {
    const direct = explicit.map(r => part.match(r)).find(Boolean)
    const hint = direct || phrase.map(r => part.match(r)).find(Boolean)
    const plain = !hint && part.match(bare)
    if (hint || plain) {
      const minutes = minutesOf(hint || plain)
      if (found.minutes || !(minutes > 0 && minutes <= LONGEST)) return null
      Object.assign(found, {minutes, explicit:!!direct, bare:!!plain, underway:underway.test(part), extension:extension.test(part)})
    } else if (resetCue.test(part)) found.cue = 'reset'
    else if (timeCue.test(part)) found.cue ||= 'time'
    else if (holdBack.test(part)) found.hold = true
    else if (!filler.test(part)) return null
  }
  return found.minutes || found.cue || found.hold ? found : null
}
function signal(row, now) {
  const at = dateOf(row)
  if (!canonical(row) || !sources.has(row.textSource) || row.isQuote || !(at <= now) || card(row)) return null
  const found = read(row.original)
  if (!found) return null
  const mention = /^@\w/.test(String(row.original).trim())
  const to = String(row.replyingTo || '').replace(/^@/, '').toLowerCase()
  // The feed keeps a leading mention. The archive removes it, so a reply that is
  // known only from the archive may answer anyone and cannot speak for the account.
  const own = !mention && (to ? to === 'thsottiaux' : !row.isReply || (row.visibilityOnly && row.textSource === FEED))
  return {row, at, own, ...found, target:found.minutes ? at + found.minutes * MINUTE : NaN}
}

// Keep a few recent short lines between independent feed and archive reads. They
// stay visibilityOnly and never enter history, totals or completion checks.
export function retainShortContext(row, now) {
  return now - dateOf(row) < KEEP && !!signal(row, now) ||
    (dateOf(row) <= now && now - dateOf(row) < 8*24*HOUR && clockPost(row))
}

// Only an unquoted clock from Tibo can refine a previously announced day.
// Mirror context stays display-only for all other classifiers and statistics.
function clockPost(row) {
  return canonical(row) && (sources.has(row.textSource) || row.textStatus==='verified') &&
    !card(row) && !row.isQuote && (!row.isReply || row.replyingTo==='thsottiaux') &&
    (!row.replyingTo || row.replyingTo==='thsottiaux') &&
    typeof row.original==='string' && row.original.length<=40 &&
    /^(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*(?:PST|PDT|PT|UTC|GMT)?[.!]?$/i.test(row.original.trim())
}

// Resolve from the complete snapshot, not the order posts reached the worker.
// Keep the preview ID stable when a newer clock corrects the previous time.
export function withClockPlan(plan,records,confirmation,now) {
  const clocks=records.filter(r=>dateOf(r)<=now && now-dateOf(r)<8*24*HOUR && clockPost(r))
    .sort((a,b)=>dateOf(b)-dateOf(a)||b.id.localeCompare(a.id))
  if(!clocks.length)return plan
  const rows=records.filter(r=>!card(r))
  const evidence=resetEvidence(rows,confirmation,now)
  const day=announcedDay(rows,[],now,24*HOUR)
  if(!day || day.record.isQuote || (plan && dateOf(plan.record)>=dateOf(day.record)))return plan
  for(const record of clocks){
    const at=dateOf(record)
    if(at<=dateOf(day.record))break
    if(record.isReply && ![day.record.id,day.record.conversationId].filter(Boolean)
      .some(id=>id===record.inReplyToId||id===record.conversationId))continue
    const target=clockInDay(record.original,day)
    if(target===null)continue
    if(target<=at)return plan
    if(rows.some(r=>canonical(r)&&dateOf(r)>at&&dateOf(r)<=now&&
      !r.isReply&&holdBack.test(String(r.original||'').trim().replace(/[.!]+$/,''))))return plan
    const proof=evidence.filter(e=>e.at>=dateOf(day.record) &&
      (e.at>=day.start || !provesEarlier(e,day.record,rows))).sort((a,b)=>a.at-b.at)[0]
    const completedAt=proof?.at??null
    if(now-target>=24*HOUR)return plan
    return {record,clockAnchor:day.record,scheduledAt:new Date(target).toISOString(),
      phase:proof?(confirmation?.confirmationSource==='tibo_confirmed'?'completed':'observed'):
        now>=target?'awaiting':'scheduled',
      completedAt,remainingMs:proof?0:Math.max(0,target-now),approximate:false,before:false,
      showCard:!proof||now-completedAt<HOUR,observation:proof?confirmation:null}
  }
  return plan
}

// A recent post can promise a reset without any date: "We'll reset limits soon".
function promise(rows, evidence, now) {
  const recent = rows.filter(row => canonical(row) && !row.visibilityOnly && dateOf(row) <= now && now - dateOf(row) < 12 * HOUR)
    .sort((a, b) => dateOf(b) - dateOf(a))
  const open = row => evidence.some(e => e.at >= dateOf(row) && !provesEarlier(e, row, rows)) ? null : row
  for (const row of recent) {
    const text = String(row.original || ''), directive = interpretResetDirective(row)
    // A postponed reset is still expected. A cancelled one is not.
    if (directive) return directive.kind === 'cancelled' && directive.scope !== 'banked' && text.length < 600 &&
      /\b(?:delayed|postponed|pushed (?:back|out))\b|推迟|延期/i.test(text) && !/\bcancel|取消/i.test(text) ? open(row) : null
    if (!/\breset(?:s|ting)?\b/i.test(text) || classifyTiboPost(row, {parent:row.parent})?.kind !== 'commitment') continue
    if (!/\b(?:will|we'll|we’ll|going to|landing|coming|incoming|soon|shortly|today|tonight)\b/i.test(text) ||
        /[?？]|\b(?:not|no|never|maybe|if|landed|done|live|has|have|had|was|were)\b|n['’]t\b/i.test(text)) return null
    return open(row)
  }
  return null
}

function anchors(rows, plan, evidence, now) {
  const list = [], day = announcedDay(rows, evidence, now, HOUR)
  const open = day && now >= day.start - 3 * HOUR
  // When another round was announced shortly before this one, an early countdown may
  // still belong to it. Only the usual window counts then.
  const named = (record, early, cue) => rows.some(row => !row.visibilityOnly &&
    dateOf(record) - dateOf(row) < 24 * HOUR && provesEarlier({id:row.id}, record, rows)) ? Math.max(early, cue) : early
  if (plan && ['scheduled','awaiting'].includes(plan.phase) && canonical(plan.record) && !plan.record.visibilityOnly && !card(plan.record)) {
    const end = Date.parse(plan.scheduledAt)
    list.push({kind:'plan', record:plan.record, scheduledAt:plan.scheduledAt, end,
      named:named(plan.record, end - 36 * HOUR, end - 12 * HOUR), cue:end - 12 * HOUR, near:end - 6 * HOUR, last:end + 2 * HOUR,
      // Another announcement that is already due outranks a distant or missed plan.
      rank:open && (plan.phase === 'awaiting' ? dateOf(day.record) > dateOf(plan.record) : end - now > 12 * HOUR) ? 2 : 0})
  }
  if (day) list.push({kind:'day', record:day.record, window:day, end:day.end,
    named:named(day.record, dateOf(day.record), day.start - 3 * HOUR), cue:day.start - 3 * HOUR, near:day.start, last:day.end, rank:1})
  const post = promise(rows, evidence, now)
  if (post) {
    const at = dateOf(post)
    list.push({kind:'post', record:post, end:at + 12 * HOUR, named:at, cue:at, near:at, last:at + 12 * HOUR, rank:3})
  }
  return list.sort((a, b) => a.rank - b.rank)
}

// Read the short lines in the order they were published, whatever order they arrived in.
function follow(signals, anchor) {
  const {record} = anchor, posted = dateOf(record)
  const lines = signals.filter(s => s.at > posted && s.at <= anchor.last && s.row.id !== record.id)
  const thread = [record.id, ...(record.replyingTo === 'thsottiaux' ? [record.inReplyToId, record.parent?.id] : [])].filter(Boolean)
  const linked = s => [s.row.inReplyToId, s.row.conversationId].some(id => id && thread.includes(id))
  const cues = lines.filter(s => s.cue && s.own && s.at >= (s.cue === 'reset' ? anchor.named : anchor.cue))
  let current = null, start = null, began = null
  for (const s of lines) {
    if (s.hold && !s.minutes && (s.own || linked(s))) { current = start = began = null; continue }
    if (!s.minutes || s.at < anchor.named) continue
    const near = s.at >= anchor.near, clear = !s.bare
    const cue = cues.find(c => s.at - c.at >= -5 * MINUTE && s.at - c.at <= 15 * MINUTE)
    const elsewhere = s.row.conversationId && !linked(s) && s.row.conversationId !== cue?.row.id
    // An answer to somebody else may adjust a running countdown, but it cannot
    // move it far or revive one that has passed: it may be about their own deadline.
    const live = current && s.at <= current.target + 30 * MINUTE, aside = elsewhere || (!s.own && !linked(s))
    const shift = current ? Math.abs(s.target - current.target) : Infinity
    const adjusts = s.extension ? s.at <= current?.target + 15 * MINUTE && shift <= 20 * MINUTE : s.at <= current?.target && shift <= 10 * MINUTE
    const accepted = (s.explicit && (s.own || linked(s) || s.at >= anchor.cue)) ||
      (live && aside ? clear && adjusts : (cue && (clear || !elsewhere)) || (live && (clear || shift <= 10 * MINUTE))) ||
      (near && clear && (linked(s) || (s.own && !s.row.isReply && s.underway) ||
        (anchor.kind === 'plan' && Math.abs(s.target - anchor.end) <= 5 * MINUTE))) ||
      (near && lines.some(o => o !== s && o.minutes && !(o.bare && s.bare) &&
        Math.abs(o.at - s.at) <= 10 * MINUTE && Math.abs(o.target - s.target) <= 5 * MINUTE &&
        (o.at - s.at) * (o.minutes - s.minutes) < 0))
    if (!accepted || s.target > anchor.last + HOUR) continue
    const from = Math.min(cue?.at ?? s.at, s.at)
    // Any evidence since the first countdown closes the round. A countdown that
    // starts long after the previous one lapsed is still announced as a new one.
    start = Math.min(start ?? Infinity, from)
    began = live ? Math.min(began, from) : from
    current = s
  }
  return current && {current, start, began}
}
const settledAt = (evidence, start, record, rows) => evidence
  .filter(e => e.at >= start || (e.at >= start - 15 * MINUTE && !provesEarlier(e, record, rows)))
  .sort((a, b) => a.at - b.at)[0]

function prepare(rows, now) {
  const global = rows.filter(row => !card(row) && now - dateOf(row) < 8 * 24 * HOUR)
  return {rows:global, signals:global.map(row => signal(row, now)).filter(Boolean).sort((a, b) => a.at - b.at)}
}

// A reading published after Tibo started counting down closes that plan, even when
// the source attached it to one of the short replies instead of the plan itself.
export function settlePlan(plan, records, confirmation, now) {
  if (!plan || !['scheduled','awaiting'].includes(plan.phase)) return plan
  const {rows, signals} = prepare(records, now)
  if (!signals.length) return plan
  const evidence = resetEvidence(rows, confirmation, now)
  const anchor = anchors(rows, plan, evidence, now).find(a => a.kind === 'plan')
  const found = anchor && follow(signals, anchor)
  const proof = found && settledAt(evidence, found.start, plan.record, rows)
  if (!proof) return plan
  const matched = confirmation?.id === proof.id ? confirmation : null
  return {...plan, phase:matched?.confirmationSource === 'tibo_confirmed' ? 'completed' : 'observed',
    completedAt:proof.at, remainingMs:0, showCard:now - proof.at < HOUR, observation:matched}
}

// An estimate layered on an announcement. It never replaces the announcement,
// never claims completion and always counts from the time the reply was posted.
export function resetEstimate(records, plan, confirmation, now) {
  const {rows, signals} = prepare(records, now)
  if (!signals.some(s => s.minutes)) return null
  const evidence = resetEvidence(rows, confirmation, now)
  for (const anchor of anchors(rows, plan, evidence, now)) {
    const found = follow(signals, anchor)
    if (!found || found.current.target + SETTLE <= now) continue
    if (settledAt(evidence, found.start, anchor.record, rows)) continue
    const {row, minutes, target} = found.current
    return {record:row, anchor:anchor.record, source:anchor.kind, minutes, scheduledAt:new Date(target).toISOString(),
      ...(plan?.clockAnchor?{clockAnchorId:plan.clockAnchor.id}:{}),
      originalTarget:anchor.scheduledAt || null, window:anchor.window ? {start:anchor.window.start, end:anchor.window.end} : null,
      startedAt:new Date(found.began).toISOString()}
  }
  return null
}
// The part of an estimate that can still be announced in advance.
export function contextualCountdown(records, plan, confirmation, now) {
  const estimate = resetEstimate(records, plan, confirmation, now)
  return estimate && Date.parse(estimate.scheduledAt) > now ? estimate : null
}
