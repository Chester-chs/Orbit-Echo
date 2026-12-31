// Only public, fixed-source summaries go through this cache. It is deliberately
// separate from the live reset feed, alarms and all subscription operations.
export async function publicSummary(name, read, ttl, ctx, cache=globalThis.caches?.default, now=Date.now()) {
  const key=new Request('https://orbit-echo.pages.dev/internal/v3/'+name)
  let cached
  try {
    const hit=await cache?.match(key)
    if(hit)cached=await hit.json()
  } catch { /* An unavailable cache should not make a healthy feed fail. */ }
  const age=now-cached?.storedAt
  if(cached?.value && age>=0 && age<ttl*1000)return cached.value
  async function update(){
    let value=await read()
    // A saved fallback never replaces a live list that was fetched later than it.
    if(value?.snapshot && cached?.value && !cached.value.snapshot)value=cached.value
    const lifetime=name==='services'?900:86400
    if(cache)try {
      await cache.put(key,Response.json({storedAt:now,value},{headers:{'Cache-Control':'public,max-age='+lifetime}}))
    } catch { /* Keep serving the fresh result on a cache write error. */ }
    return value
  }
  if (cached?.value && age>=0 && age<(name==='services'?900:86400)*1000) {
    // The first visitor after a quiet period should see the latest clock reading.
    // Preserve the last good data on a timeout, including the original asOf.
    if (name==='observations-v2') return update().catch(()=>cached.value)
    if (!ctx?.waitUntil) return update()
    ctx.waitUntil(update().catch(()=>null))
    return cached.value
  }
  return update()
}
