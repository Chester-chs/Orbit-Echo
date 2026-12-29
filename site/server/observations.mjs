// Read-only history supplements the chart. It never drives an alert, timer or resetAt.
const timeline = 'https://codex-reset.com/api/timeline'
const maximumBytes = 768 * 1024

export function selectObservations(events, now = Date.now()) {
  if (!Array.isArray(events)) throw Error('Missing event list')
  const byId = new Map()
  for (const event of events.slice(0, 2000)) {
    if (event?.type !== 'reset' || event.scope !== 'global' || event.confirmed !== true ||
        event.banked_grant !== false || event.preview === true || event.source !== 'operator-observed' ||
        event.observation_result !== 'reset_observed') continue
    const {id, url, observed_at: observed} = event
    if (typeof id !== 'string' || !/^\d{15,22}$/.test(id) || url !== 'https://x.com/thsottiaux/status/' + id) continue
    if (typeof observed !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(observed)) continue
    const at = Date.parse(observed)
    if (!Number.isFinite(at) || at > now || new Date(at).toISOString().slice(0,19) !== observed.slice(0,19)) continue
    if (!byId.has(id) || at < byId.get(id)) byId.set(id,at)
  }
  return [...byId].sort((a,b)=>b[1]-a[1]).slice(0,500)
    .map(([id,at])=>({id,observedAt:new Date(at).toISOString()}))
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
