// Controlled browser timestamps and synthetic public posts. No messages or API writes.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdirSync} from 'node:fs'
import {launch} from './shots.mjs'

process.env.NOVA_PREVIEW_PORT='0'
const {previewServer}=await import('./preview.mjs')
if (!previewServer.listening) await once(previewServer,'listening')
const base='http://127.0.0.1:'+previewServer.address().port
const browser=await launch()
const minute=60_000, hour=60*minute
const start=Date.parse('2026-12-28T13:12:00Z')
const iso=delta=>new Date(start+delta).toISOString()
const record=(id,original,offset)=>({
  id,url:'https://x.com/thsottiaux/status/'+id,original,postedAt:iso(offset),
  category:'reset',resetType:'automatic',textStatus:'verified',author:'Tibo'
})
const proof=(row,offset)=>({
  id:row.id,url:row.url,kind:'reset',state:'confirmed',sourceAt:row.postedAt,
  observedAt:iso(offset),confirmationSource:'operator_observed'
})
const last=record('2136995950824673692','Global reset by 4pm PST.',-36*hour)
const next=record('2137338978378641753','Reset in 10min.',minute)
const another=record('2137338978378641754','Global reset by 4pm PST.',12*minute)
const prior=proof(last,-13*hour-10*minute)
const errors=[]
mkdirSync('artifacts',{recursive:true})
try {
 const page=await browser.newPage({viewport:{width:1360,height:850},reducedMotion:'reduce'})
 page.setDefaultTimeout(8000)
 page.on('pageerror',e=>errors.push(e.message))
 let data={resets:[last],posts:[last],resetConfirmation:prior},polls=0
 await page.route('**/*',route=>{
  const request=route.request(),url=new URL(request.url())
  if(url.origin!==base||request.method()!=='GET'){
    errors.push('Unexpected request '+request.method()+' '+url.pathname)
    return route.abort()
  }
  if(url.pathname==='/api/codex/feed'){
    polls++
    return route.fulfill({json:{status:'live',generatedAt:iso(0),lastPolledAt:iso(0),...data}})
  }
  return route.continue()
 })
 await page.clock.install({time:new Date(start-3000)})
 await page.clock.pauseAt(new Date(start))
 await page.goto(base+'/#codex',{waitUntil:'domcontentloaded'})
 const card=page.locator('#area-resets .spot')
 const digits=card.locator('.cx-hms')
 const refresh=async()=>{
  const response=page.waitForResponse(r=>r.url().endsWith('/api/codex/feed'))
  await page.locator('.cx-overview .status').click()
  await response
  await page.waitForSelector('.cx-overview .status:not([disabled])')
 }
 const assertClock=async(mode,text)=>{
   await card.locator('[data-state="'+mode+'"]').waitFor()
   if(text)assert.equal(await digits.textContent(),text)
   else assert.equal(await digits.count(),0)
   assert.doesNotMatch(await card.innerText(),/NaN|undefined|Invalid/)
 }
 async function capture(name,width){
   await page.setViewportSize({width,height:width>800?850:920})
   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}))
   await page.clock.runFor(80)
   const overflow=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.cx-clock,.cx-clock h1,.cx-clock .hero-meta,.cx-clock-info p,.cx-clock .hero-more')].filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>[el.className,el.clientWidth,el.scrollWidth]))
   assert.deepEqual(overflow,[],name)
   await page.screenshot({path:'artifacts/clock-'+name+'.png',animations:'disabled'})
 }
 await assertClock('elapsed','13:10:00')
 assert.match(await card.innerText(),/下次重置时间未公布/)
 await capture('elapsed',1360)
 await capture('elapsed-phone',390)
 await page.clock.fastForward(2000)
 await assertClock('elapsed','13:10:02')
 const requests=polls
 data={...data,resets:[next,last],posts:[next,last]}
 await page.clock.fastForward(58*1000)
 await assertClock('countdown','00:10:00')
 assert.equal(polls,requests+1)
 assert.equal(await page.locator('.day .cx-planned').count(),1)
 await capture('scheduled',1360)
 await capture('scheduled-phone',390)
 await page.clock.fastForward(1000)
 await assertClock('countdown','00:09:59')
 await page.locator('.cx-times button').last().click()
 await assertClock('countdown','00:09:59')
 assert.match(await card.locator('.cx-clock-target').textContent(),/21:23\s*· 北京/)
 await page.locator('.language button:last-child').click()
 await capture('scheduled-en',320)
 assert.match(await card.innerText(),/Reset countdown/)
 await page.clock.fastForward(599*1000)
 await assertClock('elapsed','13:21:00')
 assert.match(await card.innerText(),/Next reset not announced/)
 assert.match(await card.innerText(),/unconfirmed/)
 assert.equal(await page.locator('.day .cx-planned').count(),0)
 await capture('deadline-en',320)
 await page.locator('.language button:first-child').click()
 await page.locator('.cx-times button').nth(2).click()
 const announcement=record('2137338978378641980','Tomorrow = Reset',11*minute)
 data={...data,posts:[announcement,next,last]}
 await refresh()
 await assertClock('window')
 const range=card.locator('.cx-clock-range')
 assert.equal(await range.locator('time').count(),2)
 assert.deepEqual(await range.locator('time').evaluateAll(rows=>rows.map(r=>r.dateTime)),
  ['2026-12-29T08:00:00.000Z','2026-12-30T08:00:00.000Z'])
 assert.equal(await card.locator('.cx-clock-latest time').getAttribute('datetime'),prior.observedAt)
 assert.doesNotMatch(await card.innerText(),/距上次|已过/)
 assert.match(await card.innerText(),/下次重置时间范围/)
 await capture('range-phone',320)
 await page.locator('.cx-times button').last().click()
 assert.deepEqual(await range.locator('strong').allTextContents(),['16:00','16:00'])
 await page.locator('.language button:last-child').click()
 assert.match(await card.innerText(),/Next reset window/)
 await capture('range-en',390)
 await page.clock.fastForward(60*1000)
 data={...data,posts:[another,next,last],resets:[another,next,last]}
 await refresh()
 await assertClock('countdown','10:36:00')
 assert.match(await card.innerText(),/2026\/12\/29 08:00/)
 data.resetConfirmation=proof(another,12*minute)
 await refresh()
 await assertClock('elapsed','00:00:00')
 await page.clock.fastForward(1000)
 await assertClock('elapsed','00:00:01')
 await capture('completed-en',350)
 await page.locator('.language button:first-child').click()
 await capture('completed',390)
 // No revival when a stale upstream snapshot temporarily loses the observation.
 data.resetConfirmation=null
 await refresh()
 await assertClock('elapsed','00:00:01')
 await page.clock.fastForward(26*hour)
 await assertClock('elapsed','02:00:01')
 assert.match(await card.innerText(),/1\s*天/)
 await capture('multiday',320)
 await page.locator('.language button:last-child').click()
 await capture('multiday-en',320)
 assert.deepEqual(errors,[])
 console.log('Passed automatic plan refresh, countdown, zero, elapsed, early observation, cache, language and zone changes.')
}finally{
 await browser.close()
 previewServer.closeAllConnections()
 previewServer.close()
}
