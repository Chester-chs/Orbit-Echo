import {createFeedLoader} from '../../../src/lib/feed-store.mjs'
import {getForecast} from '../../../src/lib/domain.mjs'
import {displayText} from '../../../src/lib/localized-content.mjs'

const endpoint = '/api/codex/'
const minute = 60_000
const day = 1440 * minute
const postUrl = /^https:\/\/(?:x\.com|twitter\.com)\/\w+\/status\/\d+(?:\?[^\s]*)?$/

async function readPublic(path, request) {
  const response = await request(path, {
    method: 'GET', credentials: 'omit', mode: 'same-origin', redirect: 'error',
    cache: 'no-store', signal: AbortSignal.timeout(12000)
  })
  if (!response.ok) throw new Error('Codex data unavailable')
  return response.json()
}

// The feed cache contains public records only. Keep a fallback when storage is disabled.
export function createCodexLoader(request = fetch, storage) {
  let retained
  const stored = key => {
    if (retained) return retained
    try { return JSON.parse(storage?.getItem(key)) } catch { return null }
  }
  const cacheKey = 'pulse:feed:' + endpoint + 'feed'
  const load=createFeedLoader({
    url: endpoint + 'feed',
    request: async path => {
      const data = await readPublic(path, request)
      if (data?.status === 'demo' || data?.demo || !Array.isArray(data?.resets))
        throw new Error('Invalid public feed')
      // Keep the last verified measurements when a secondary read fails or a
      // different edge returns an older snapshot. Never fabricate a confirmation.
      const prev=stored(cacheKey)?.payload
      if (Array.isArray(prev?.observations) && (!Array.isArray(data.observations) ||
          Date.parse(data.observationsCheckedAt) < Date.parse(prev.observationsCheckedAt))) {
        data.observations=prev.observations
        data.observationsCheckedAt=prev.observationsCheckedAt
        data.observationsCached=true
      }
      return {statusCode: 200, data}
    },
    storage: {
      get:stored,
      set(key, value) {
        retained = value
        storage?.setItem(key, JSON.stringify(value))
      }
    }
  })
  return async()=>{
    const result=await load()
    const payload=stored(cacheKey)?.payload
    const claudeCards=Array.isArray(payload?.claudeCards)?payload.claudeCards.filter(c=>
      /^https:\/\/support\.claude\.com\/en\/articles\/\d+-[a-z0-9-]+$/.test(c?.url)&&Number.isFinite(c.seenAt)).slice(0,12):[]
    const observations=Array.isArray(payload?.observations)?payload.observations.filter(x=>
      typeof x?.id==='string'&&/^\d{15,22}$/.test(x.id)&&typeof x.observedAt==='string'&&Date.parse(x.observedAt)<=Date.now()).slice(0,500):[]
    const checked=Date.parse(payload?.observationsCheckedAt)
    return {...result,feed:{...result.feed,claudeCards,observations,
      observationsCheckedAt:Number.isFinite(checked)?new Date(checked).toISOString():null,
      observationsCached:result.mode==='cached'||!!payload?.observationsCached}}
  }
}

export function effectiveMode(snapshot, now = Date.now()) {
  if (!['live', 'degraded'].includes(snapshot.mode)) return snapshot.mode
  const sourceTime = Date.parse(snapshot.feed.lastPolledAt || snapshot.feed.generatedAt || snapshot.checkedAt)
  return sourceTime > now + minute || now - sourceTime >= 30 * minute ? 'stale' : snapshot.mode
}

export function currentForecast(snapshot, now = Date.now()) {
  if (!['live', 'degraded'].includes(effectiveMode(snapshot, now))) return null
  return getForecast(snapshot.feed.forecast, now)
}

// Snapshots in the history deliberately omit current-source freshness timestamps.
export async function loadForecastArchive(request = fetch, now = Date.now()) {
  const payload = await readPublic(endpoint + 'forecasts', request)
  if (!Array.isArray(payload?.forecasts)) throw new Error('Invalid forecast history')
  return payload.forecasts.filter(row =>
    Number.isFinite(row?.probability) && row.probability >= 0 && row.probability <= 100 &&
    typeof row.sourceUrl === 'string' && postUrl.test(row.sourceUrl) &&
    typeof row.basis === 'string' && row.basis.trim() &&
    typeof row.publishedAt === 'string' && Date.parse(row.publishedAt) <= now &&
    typeof row.validUntil === 'string' && Date.parse(row.validUntil) > Date.parse(row.publishedAt)
  ).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
}

export function resetRecords(feed) {
  return feed.records.filter(r => !r.visibilityOnly && (!r.category || r.category === 'reset'))
}

export function collectPosts(feed) {
  // Some older responses omit posts or provide a shorter slice of the timeline.
  const posts = new Map()
  for (const entry of [...(feed.posts || []), ...feed.records, ...(feed.signals || [])]) {
    if (!posts.has(entry.id)) posts.set(entry.id, entry)
  }
  return [...posts.values()].sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt))
}

export function indexPosts(posts, zone) {
  return posts.map(post => {
    const {date, time} = clockParts(Date.parse(post.postedAt), zone)
    const text = [post.original, displayText(post, 'zh'), post.author, post.id, date + ' ' + time]
      .join(' ').toLowerCase().replaceAll('/', '-')
    return {post, text}
  })
}

export function filterPosts(index, type, query) {
  const match = query.trim().toLowerCase().replaceAll('/', '-')
  return index.filter(({post, text}) => {
    if (type === 'reset' && !['automatic','banked','unknown','scheduled'].includes(post.type)) return false
    if (type !== 'all' && type !== 'reset' && post.type !== type) return false
    return text.includes(match)
  }).map(entry => entry.post)
}

// Port of Codex Echo's world-time helpers. Literal PST/PDT stay fixed year-round.
export const fixedZones = {PST: -8, PDT: -7, EST: -5, EDT: -4}
const formatters = new Map()
export function clockParts(epoch, zone) {
  if (!formatters.has(zone)) {
    const timeZone = Object.hasOwn(fixedZones, zone) ? 'Etc/GMT+' + Math.abs(fixedZones[zone]) : zone
    formatters.set(zone, new Intl.DateTimeFormat('en-GB', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }))
  }
  const parts = Object.fromEntries(formatters.get(zone).formatToParts(epoch).map(p => [p.type, p.value]))
  const date = [parts.year.padStart(4, '0'), parts.month, parts.day].join('-')
  const time = parts.hour + ':' + parts.minute
  const offset = Date.parse(date + 'T' + time + ':00Z') - Math.floor(epoch / minute) * minute
  const label = !offset ? 'UTC' : 'UTC' + (offset > 0 ? '+' : '') + offset / 3600000
  return {date, time, offset, label}
}

// Round-trip both possible offsets to reject skipped hours and retain repeated ones.
export function wallInstants(date, time, zone) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return []
  const wall = Date.parse(date + 'T' + time + ':00Z')
  if (!Number.isFinite(wall) || new Date(wall).toISOString().slice(0, 10) !== date) return []
  try {
    const offsets = new Set([wall - day, wall, wall + day].map(t => clockParts(t, zone).offset))
    return [...offsets].map(offset => wall - offset).filter(t => {
      const local = clockParts(t, zone)
      return local.date === date && local.time === time
    }).sort((a,b) => a - b)
  } catch (error) {
    if (error instanceof RangeError) return []
    throw error
  }
}
