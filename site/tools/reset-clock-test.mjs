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

 // 26 December: replies move the countdown from the deadline to a ten-minute estimate.
 await page.close()
 const day=async(posts,when,{width=390}={})=>{
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'})
  const view=await context.newPage()
  view.on('pageerror',e=>errors.push(e.message))
  const state={posts,resetConfirmation:before26}
  await view.route('**/*',route=>{
   const request=route.request(),url=new URL(request.url())
   if(url.origin!==base||request.method()!=='GET')return route.abort()
   if(url.pathname!=='/api/codex/feed')return route.continue()
   return route.fulfill({json:{status:'live',generatedAt:when,lastPolledAt:when,...state,resets:state.posts.filter(p=>!p.visibilityOnly)}})
  })
  await view.clock.install({time:new Date(Date.parse(when)-3000)})
  await view.clock.pauseAt(new Date(when))
  await view.goto(base+'/#codex',{waitUntil:'domcontentloaded'})
  const card=view.locator('#area-resets .spot')
  await card.locator('.hero-more').waitFor()
  return {view,card,state,async reload(){
   const response=view.waitForResponse(r=>r.url().endsWith('/api/codex/feed'))
   await view.locator('.cx-overview .status').click()
   await response
   await view.waitForSelector('.cx-overview .status:not([disabled])')
  }}
 }
 const context=(id,original,postedAt,more={})=>({...record(id,original,0),postedAt,category:'post',resetType:'unknown',visibilityOnly:true,
  textSource:'https://codex-reset.com/api/feed',textStatus:'mirror',...more})
 const plan26=context('2136595292728484104','Mostly propagated. Second reset landing tomorrow by 4pm PST. Enjoy the holidays.','2026-12-25T22:49:48Z',{visibilityOnly:false})
 const replies=[context('2136951193494839677','@javpixel_art You have 10 mins','2026-12-26T22:24:01Z',{isReply:true}),
  context('2136950577896870018','Give it 15 mins, should be all set','2026-12-26T22:21:35Z',{isReply:true}),
  context('2136950463580999714','It is time','2026-12-26T22:21:07Z')]
 const before26={...proof(plan26,0),id:last.id,url:last.url,sourceAt:'2026-12-25T22:49:12Z',observedAt:'2026-12-25T22:49:12Z'}
 {
  const {view,card,state,reload}=await day([plan26],'2026-12-26T22:25:36Z',{width:1360})
  const clockText=()=>card.locator('.cx-hms').textContent()
  assert.equal(await clockText(),'01:34:24')
  assert.match(await card.innerText(),/最晚/)
  state.posts=[...replies,plan26]
  await reload()
  assert.equal(await clockText(),'00:08:25')
  assert.match(await card.innerText(),/根据 Tibo 跟帖估算/)
  assert.match(await card.innerText(),/预计约\s+2026\/12\/26 22:34/)
  assert.match(await card.innerText(),/原计划最晚\s+2026\/12\/27 00:00/)
  // The estimate and the original deadline are separate marks in the calendar.
  assert.equal(await view.locator('.day .cx-planned').count(),2)
  await view.locator('.cx-panel .day[aria-label^="2026-12-26"]').click()
  assert.match(await view.locator('dialog[open]').innerText(),/跟帖估算/)
  await view.locator('dialog[open] .close').click()
  await card.locator('.read').click()
  assert.match(await view.locator('dialog[open]').innerText(),/You have 10 mins/)
  assert.match(await view.locator('dialog[open]').innerText(),/加 10 分钟推算/)
  await view.locator('dialog[open] .close').click()
  await view.clock.fastForward(505*1000)
  assert.equal(await clockText(),'01:25:59')
  assert.match(await card.innerText(),/跟帖估算的时间已过，尚未确认完成/)
  assert.doesNotMatch(await card.innerText(),/已重置/)
  state.resetConfirmation={...proof(replies[2],0),sourceAt:'2026-12-26T22:33:59Z',observedAt:'2026-12-26T22:33:59Z'}
  await reload()
  assert.equal(await card.locator('[data-state]').getAttribute('data-state'),'elapsed')
  assert.match(await card.innerText(),/本轮已重置/)
  assert.equal(await view.locator('.day .cx-planned').count(),0)
  await view.context().close()
 }
 {
  // A date-only preview gains a clock and keeps its announced range.
  const preview=context('2138509638547222619','Tomorrow = Reset','2026-12-31T05:36:44Z',{visibilityOnly:false,isReply:true,replyingTo:'Cowsep'})
  const hints=[context('2138700000000000002','@b You have 15 mins','2026-12-31T23:52:00Z'),context('2138700000000000001','It is time','2026-12-31T23:50:00Z')]
  const {view,card,state,reload}=await day([hints[0],preview],'2026-12-31T23:53:00Z',{width:320})
  assert.equal(await card.locator('.cx-clock-range time').count(),2)
  state.posts=[...hints,preview]
  await reload()
  assert.equal(await card.locator('.cx-hms').textContent(),'00:14:00')
  assert.match(await card.innerText(),/2027\/01\/01 00:07/)
  assert.match(await card.innerText(),/原预告/)
  await view.context().close()
 }
 {
  // The clock was a separate, display-only post. Neither post alone is a timed plan.
  const preview=context('2138509638547222619','Tomorrow = Reset','2026-12-31T05:36:44Z',{visibilityOnly:false,isReply:true,replyingTo:'Cowsep'})
  const clock=context('2138759663550452084','5pm PST','2026-12-31T22:10:14Z')
  const {view,card,state,reload}=await day([clock],'2027-01-01T00:50:00Z',{width:390})
  assert.equal(await card.locator('.cx-clock-target').count(),0)
  state.posts=[clock,preview]
  await reload()
  assert.equal(await card.locator('.cx-hms').textContent(),'00:10:00')
  assert.match(await card.innerText(),/2027\/01\/01 01:00/)
  await card.locator('button.read').click()
  const modal=view.locator('.cx-panel dialog[open]')
  await modal.waitFor()
  for(const post of [preview,clock])assert.ok(await modal.locator('a[href="'+post.url+'"]').count())
  await view.keyboard.press('Escape')
  await view.locator('.cx-times button').last().click()
  await view.locator('.language button:last-child').click()
  assert.match(await card.innerText(),/2027\/01\/01 09:00/)
  await view.clock.fastForward(10*minute)
  assert.equal(await card.locator('.cx-clock-target').count(),0)
  assert.match(await card.innerText(),/unconfirmed/i)
  assert.doesNotMatch(await card.innerText(),/enjoy codex/i)
  state.resetConfirmation={...proof(preview,0),sourceAt:'2027-01-01T01:00:00Z',observedAt:'2027-01-01T01:00:00Z'}
  await reload()
  assert.match(await card.innerText(),/enjoy codex/i)
  await view.context().close()
 }
 assert.deepEqual(errors,[])
 console.log('Passed automatic plan refresh, countdown, zero, elapsed, early observation, cache, language and zone changes, and replies that move the estimate.')
}finally{
 await browser.close()
 previewServer.closeAllConnections()
 previewServer.close()
}
