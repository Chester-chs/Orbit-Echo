// This browser check reads only public GETs. Share/copy use local stubs.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdirSync,writeFileSync} from 'node:fs'
import {launch} from './shots.mjs'
import {getProjects,getServices} from '../server/explore.mjs'

const live=process.argv[2]
if(live && live!=='https://orbit-echo.pages.dev') throw Error('Unexpected test host')
process.env.NOVA_PREVIEW_PORT='0'
const preview=live?null:(await import('./preview.mjs')).previewServer
if(preview&&!preview.listening)await once(preview,'listening')
const base=live||'http://127.0.0.1:'+preview.address().port
const dest='artifacts/'+(live?'public-review':'local-review')
mkdirSync(dest,{recursive:true})
const browser=await launch()
const errors=[]
try{
 const page=await browser.newPage({viewport:{width:1440,height:960},serviceWorkers:'block',reducedMotion:'reduce',acceptDownloads:true})
 page.setDefaultTimeout(15500)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,145))})
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'share',{value:async data=>{window.lastShare=data}})
  Object.defineProperty(navigator,'canShare',{value:()=>true})
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}})
 })
 await page.route('**/*',async r=>{
  const req=r.request(), url=new URL(req.url())
  if(req.method()!=='GET'||url.origin!==base){
   errors.push('unexpected '+req.method()+' '+url.pathname)
   return r.abort()
  }
  if(url.pathname.startsWith('/api/bark'))return r.fulfill({json:{bound:false}})
  if(!live && url.pathname==='/api/feed'){
   const [res,services,projects]=await Promise.all([r.fetch(),getServices(),getProjects()])
   return r.fulfill({json:{...await res.json(),projects,services}})
  }
  return r.continue()
 })
 async function shot(name){
  await page.waitForTimeout(400)
  const over=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.cx-grid,.cx-clock,.oe-tools,.oe-issue,.oe-pager,.rh-head,.rh-options,dialog[open],.share-actions,.detail-actions')].filter(el=>el.clientWidth>0&&el.scrollWidth>el.clientWidth+2).map(el=>[el.className,el.scrollWidth,el.clientWidth]))
  await page.screenshot({path:dest+'/'+name+'.png'})
  assert.deepEqual(over,[],name+' horizontal overflow')
 }
 const click=s=>page.locator(s).first().click()
 async function openShare(selector,name){
  await click(selector)
  const modal=page.locator('.share-sheet[open]')
  await modal.locator('.share-preview img').waitFor()
  await shot(name+'-dialog')
  const image=await modal.locator('img').evaluate(el=>({src:el.src.split(',')[1],w:el.naturalWidth,h:el.naturalHeight}))
  assert.equal(image.w,1080);assert.ok(image.h<=1180&&image.h>=960,'card height '+image.h)
  writeFileSync(dest+'/'+name+'-card.png',Buffer.from(image.src,'base64'))
  await modal.locator('.share-actions button.primary').click()
  assert.ok(await page.evaluate(()=>window.lastShare.files?.[0]?.type==='image/png'&&window.lastShare.files[0].size>3000))
  await modal.locator('.share-actions button.secondary').click()
  assert.ok(await page.evaluate(()=>window.copied.includes('https://')&&!window.copied.includes('api.day.app')))
  const pending=page.waitForEvent('download')
  await modal.locator('a[download]').click()
  const dl=await pending
  assert.match(dl.suggestedFilename(),/\.png$/)
  await page.keyboard.press('Escape')
  await modal.waitFor({state:'detached'})
 }
 await page.goto(base+'/#codex',{waitUntil:'domcontentloaded'})
 await page.locator('.cx-hms, .cx-clock-range').waitFor()
 if(await page.locator('.cx-clock-range').count()){
   assert.equal(await page.locator('.cx-clock-range time').count(),2)
   assert.equal(await page.locator('.cx-clock .cx-hms').count(),0)
 }
 console.log('time',await page.locator('.cx-clock').innerText())
 await shot('codex')
 await openShare('.cx-overview .orbit-share','reset')
 await click('#rh-tab-patterns')
 console.log('patterns',(await page.locator('.rh-caption').innerText()).slice(0,120))
 await page.locator('.cx-history').scrollIntoViewIfNeeded()
 await shot('patterns')
 const basis=page.locator('.rh-options select')
 assert.equal(await basis.inputValue(),'observed')
 await click('#rh-tab-heatmap')
 await page.locator('.cx-history').scrollIntoViewIfNeeded()
 await shot('heatmap')
 await basis.selectOption('announcement')
 assert.match(await page.locator('.rh-caption').innerText(),/公告/)
 await basis.selectOption('observed')
 await page.locator('.rh-switch button').last().click()
 await shot('heat-calendar')
 await click('.cx-tools button:not(.orbit-share)')
 await page.locator('.cx-source-row').first().waitFor()
 await shot('sources')
 await page.keyboard.press('Escape')
 await click('#codex-posts .news-row h3 button')
 await page.locator('.cx-panel dialog[open]').waitFor()
 await openShare('.cx-panel dialog[open] .orbit-share','post')
 assert.equal(await page.locator('.cx-panel dialog[open]').count(),1)
 await page.keyboard.press('Escape')
 await click('#area-ai')
 await page.locator('.oe-tools button').first().click()
 await shot('ai')
 await openShare('.oe-content .orbit-share','brief')
 await page.locator('.oe-tools button').nth(2).click()
 await page.locator('.oe-line').first().waitFor()
 await shot('status')
 await page.locator('.oe-tools button').nth(3).click()
 await shot('projects')
 await click('#area-feed .spot button.read')
 await openShare('dialog.detail[open] .orbit-share','release')
 await page.keyboard.press('Escape')
 for(const width of [390,320,820]){
   await page.setViewportSize({width,height:900})
   await page.emulateMedia({colorScheme:width===320?'dark':'light'})
   await page.locator('.language button').nth(width===320?1:0).click()
   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}))
   await shot('ai-'+width)
  if(width===320){
   await page.locator('.oe-tools button').first().click()
   const select=page.locator('.oe-date select')
   const latest=await select.inputValue()
   await page.locator('.oe-step').first().click()
   assert.notEqual(await select.inputValue(),latest)
   await shot('brief-320-en')
   await page.locator('.language button').first().click()
   await shot('brief-320-zh')
   await page.locator('.oe-latest').click()
   assert.equal(await select.inputValue(),latest)
   await page.locator('.language button').last().click()
  }
   await click('#area-codex')
   await shot('codex-'+width)
   if(width===320){
     const days=page.locator('.cx-panel .calendar .dates button.day')
     const labels=await days.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')))
     assert.ok(labels.length>=28)
     for(const label of labels){
       const [,count,noun]=label.match(/· (\d+) (posts?)\b/)||[]
       assert.equal(noun,count==='1'?'post':'posts',label)
     }
     const single=labels.findIndex(label=>label.includes('· 1 post'))
     if(single>=0){
       await days.nth(single).click()
       const intro=page.locator('.cx-panel dialog[open] .intro')
       await intro.waitFor()
       assert.match(await intro.innerText(),/· 1 post$/)
       await page.keyboard.press('Escape')
     }
     await openShare('.cx-overview .orbit-share','mobile')
   }
   await click('#rh-tab-heatmap')
   await page.locator('.rh-options').scrollIntoViewIfNeeded()
   await shot('heat-'+width)
   await click('#area-ai')
 }
 assert.deepEqual(errors,[])
 console.log('Share, export, overlays, history controls and mobile layout OK')
}finally{await browser.close();if(preview){preview.closeAllConnections();preview.close()}}
