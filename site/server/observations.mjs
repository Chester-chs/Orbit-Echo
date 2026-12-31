import {selectObservations} from '../../backend/reset-observations.mjs'
export {selectObservations,linkObservations} from '../../backend/reset-observations.mjs'

const timeline = 'https://codex-reset.com/api/timeline'
const maximumBytes = 768 * 1024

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
