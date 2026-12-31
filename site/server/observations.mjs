// Observations are public measurements, never an account-specific resetAt or a Bark event.
const timeline = 'https://codex-reset.com/api/timeline'
const maximumBytes = 768 * 1024
const rolloutWindow = 60 * 60_000

function globalPost(event) {
  return event?.type === 'reset' && event.scope === 'global' && event.banked_grant === false &&
    typeof event.id === 'string' && /^\d{15,22}$/.test(event.id) &&
    event.url === 'https://x.com/thsottiaux/status/' + event.id
}

function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) return NaN
  const at = Date.parse(value)
  return Number.isFinite(at) && new Date(at).toISOString().slice(0,19) === value.slice(0,19) ? at : NaN
}

export function selectObservations(events, now = Date.now()) {
  if (!Array.isArray(events)) throw Error('Missing event list')
  const rows = events.slice(0, 2000).filter(globalPost)
  const announcements = rows.filter(e => e.confirmed === true && e.preview === false &&
    e.source === 'live' && e.announcement_state === 'announced')
  const byId = new Map()
  for (const event of rows) {
    if (event.source !== 'operator-observed' || event.observation_result !== 'reset_observed') continue
    const at = timestamp(event.observed_at)
    if (!(at <= now)) continue
    const reading = {id:event.id, observedAt:new Date(at).toISOString()}
    // A measurement can be filed on a preview while the separate rollout post
    // carries the confirmation. Keep both IDs. A preview alone is never proof.
    if (event.preview === true && event.confirmed === false && event.announcement_state === 'announced') {
      const matches = announcements.filter(post => {
        const lag = at - timestamp(post.announced_at)
        return post.id !== event.id && lag >= 0 && lag <= rolloutWindow
      })
      if (matches.length !== 1) continue
      reading.announcementId = matches[0].id
    } else if (event.confirmed !== true || (event.preview !== false && event.preview !== undefined)) continue
    const previous = byId.get(event.id)
    if (!previous || previous.observedAt > reading.observedAt) byId.set(event.id,reading)
  }
  return [...byId.values()].sort((a,b)=>b.observedAt.localeCompare(a.observedAt)).slice(0,500)
}

// Require the matching public post to be an explicit global announcement too.
// The clock always uses the measured instant, never the announcement time.
export function linkObservations(readings, resets) {
  const posts = new Map(resets.map(row => [row.id, row]))
  const linked = []
  for (const row of readings) {
    if (!row.announcementId) {
      linked.push(row)
      continue
    }
    const post = posts.get(row.announcementId)
    if (!post || post.visibilityOnly || post.resetType !== 'automatic' ||
        post.resetTypes?.includes('banked') || post.explicitResetClaim !== true ||
        !['reset','schedule'].includes(post.category) || !['verified','mirror'].includes(post.textStatus) ||
        post.url !== 'https://x.com/thsottiaux/status/' + post.id) continue
    const lag = timestamp(row.observedAt) - timestamp(post.postedAt)
    if (lag >= 0 && lag <= rolloutWindow) {
      linked.push({id:post.id, observedAt:row.observedAt, sourcePostId:row.id})
    }
  }
  return linked
}

export async function getObservations(fetcher = fetch, now = Date.now()) {
  const response = await fetcher(timeline,{
    method:'GET',redirect:'manual',signal:AbortSignal.timeout(3000),
    headers:{Accept:'application/json','User-Agent':'Orbit-Echo/1.0 (+https://orbit-echo.pages.dev/)'}
  })
  if (response.status !== 200 || !response.body || response.redirected ||
      !/^application\/json\b/i.test(response.headers.get('Content-Type') || '') ||
      Number(response.headers.get('Content-Length')) > maximumBytes) {
    await response.body?.cancel()
    throw Error('Observation history unavailable')
  }
  const reader = response.body.getReader(), decoder = new TextDecoder()
  let text='',size=0
  for (;;) {
    const {value,done}=await reader.read()
    if (done) break
    if ((size+=value.byteLength)>maximumBytes) {
      await reader.cancel()
      throw Error('Oversize observation history')
    }
    text+=decoder.decode(value,{stream:true})
  }
  const observations=selectObservations(JSON.parse(text+decoder.decode())?.events,now)
  if (!observations.length) throw Error('No verified observation rows')
  return {observations,asOf:new Date(now).toISOString()}
}
