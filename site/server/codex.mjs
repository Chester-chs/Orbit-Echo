// Fixed, public read endpoints only. No browser cookie, authorization or arbitrary URL is accepted.
const root='https://pulse-radar-api.chqua75.workers.dev/api/'
const sources=new Map([['/api/codex/feed','feed'],['/api/codex/forecasts','forecasts']])
const postFields='id url postedAt timeBasis resetAt resetType author translation original category textStatus textSource isReply replyingTo inReplyToId conversationId providerKind explicitResetClaim visibilityOnly firstSeenAt detectedAt context confirmationSource confirmed isQuote approximate before scheduledAt classificationNote classificationNoteZh'
const forecastFields='id kind probability windowText windowStart windowEnd sourceUrl providerUrl provider basis publishedAt timeBasis validUntil savedAt basisZh checkedAt sourceFreshUntil'
const columns=new Map()
function pick(obj,list){
 if(!obj||typeof obj!=='object'||Array.isArray(obj))return null
 if(!columns.has(list))columns.set(list,list.split(' '))
 const clean={}
 for(const k of columns.get(list)){
  const v=obj[k]
  if(v===null||typeof v==='boolean'||typeof v==='number'||(typeof v==='string'&&v.length<=24000))clean[k]=v
 }
 return clean
}
function post(value){
 const out=pick(value,postFields)
 if(!out)return null
 if(Array.isArray(value.resetTypes))out.resetTypes=value.resetTypes.filter(x=>['automatic','banked'].includes(x))
 if(value.parent)out.parent=pick(value.parent,postFields)
 return out
}
const rows=(xs,map)=>Array.isArray(xs)?xs.slice(0,2500).map(map).filter(Boolean):[]
export async function codexData(path,fetcher=fetch){
 const route=sources.get(path)
 if(!route)throw Error('Unknown Codex route')
 const res=await fetcher(root+route,{method:'GET',redirect:'manual',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)})
 const limit=4*1024*1024
 if(!res.ok||!res.body||!/^application\/json\b/i.test(res.headers.get('Content-Type')||'')||Number(res.headers.get('content-length'))>limit)throw Error('Codex data unavailable')
 const reader=res.body.getReader(),decoder=new TextDecoder()
 let raw='',length=0
 for(;;){
  const {done,value}=await reader.read()
  if(done)break
  length+=value.length
  if(length>limit){await reader.cancel();throw Error('Oversize response')}
  raw+=decoder.decode(value,{stream:true})
 }
 const data=JSON.parse(raw+decoder.decode())
 if(route==='forecasts'){
  if(!Array.isArray(data?.forecasts))throw Error('Invalid archive')
  return {forecasts:rows(data.forecasts,r=>pick(r,forecastFields))}
 }
 if(!Array.isArray(data?.resets)||!Array.isArray(data.posts)||!['live','stale','degraded'].includes(data.status))throw Error('Invalid data')
 return {
  ...pick(data,'generatedAt lastPolledAt lastAttemptAt status'),
  resets:rows(data.resets,post),posts:rows(data.posts,post),signals:rows(data.signals,post),
  sources:rows(data.sources,r=>pick(r,'name status checkedAt lastSuccessAt')),
  sourceCredits:rows(data.sourceCredits,r=>pick(r,'label url')),
  claudeCards:rows(data.claudeCards,r=>pick(r,'id url seenAt expiresAt')).filter(r=>/^https:\/\/support\.claude\.com\/en\/articles\/\d{6,12}-[a-z0-9-]+$/.test(r.url)&&Number.isFinite(r.seenAt)).slice(0,12),
  resetConfirmation:pick(data.resetConfirmation,'id kind state sourceAt url summary confirmationSource observedAt confirmedAt confirmationUrl')
 }
}
