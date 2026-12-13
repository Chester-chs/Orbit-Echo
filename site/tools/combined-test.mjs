import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdirSync} from 'node:fs'
import {launch} from './shots.mjs'
const target=process.argv[2]
if(!target)process.env.NOVA_PREVIEW_PORT='0'
const preview=target?null:(await import('./preview.mjs')).previewServer
if(preview&&!preview.listening)await once(preview,'listening')
const base=target||'http://127.0.0.1:'+preview.address().port
const browser=await launch()
const dir=process.env.QA_DIR||'artifacts'
mkdirSync(dir,{recursive:true})
try{
 for(const [width,height,scheme] of [[1440,1000,'light'],[393,852,'dark'],[820,900,'light'],[320,720,'light']]){
  const page=await browser.newPage({viewport:{width,height},colorScheme:scheme,reducedMotion:'reduce',hasTouch:width<500})
  page.setDefaultTimeout(15000)
  const errors=[], requests=[]
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,120))})
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/*',route=>{
   const req=route.request()
   if(req.url().startsWith(base+'/api/'))requests.push(new URL(req.url()).pathname)
   return req.method()==='GET'&&new URL(req.url()).origin===base?route.continue():route.abort()
  })
  const shot=async(name)=>page.screenshot({path:dir+'/'+name+'-'+width+'.png'})
  const click=async s=>page.locator(s).first().click()
  const fit=async()=>{
   const overflow=await page.evaluate(()=>[...document.querySelectorAll('html, .topbar, .area-switch nav, #area-feed .controls, .cx-panel .cx-grid,dialog[open]')].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>[el.className||el.tagName,el.clientWidth,el.scrollWidth]))
   assert.deepEqual(overflow,[])
  }
  try{
   await page.goto(base,{waitUntil:'networkidle',timeout:32000})
   assert.match(await page.title(),/Orbit Echo/)
   assert.deepEqual(await page.locator('.area-switch nav button').allTextContents(),['AI 动态','Codex 重置'])
   assert.equal(await page.locator('#area-feed').isVisible(),true)
   assert.ok(await page.locator('#area-feed .news-row').count()>0)
   await fit();await shot('home')
   await click('[data-provider="gemini"]')
   assert.ok(page.url().endsWith('#gemini'))
   assert.ok(!requests.some(x=>x.startsWith('/api/codex/')))
   await click('#area-codex')
   assert.ok(page.url().endsWith('#codex'))
   await page.locator('#codex-posts .news-row').first().waitFor()
   assert.equal(await page.locator('#area-feed').isVisible(),false)
   const current=await page.locator('.cx-panel .spot h1').innerText()
   assert.ok(current.trim().length)
   assert.equal(await page.locator('a[href*="pulse-radar.chesterchs"]').count(),0)
   await click('header .codex-alert')
   const field=page.locator('#codex-bark')
   assert.equal(await field.getAttribute('type'),'password')
   assert.equal(await field.inputValue(),'')
   await field.fill('https://api.day.app/sample-device-only/title/body')
   await field.press('Enter')
   assert.equal(await page.locator('.codex-bark[open]').count(),1)
   await fit();await shot('codex-bark')
   await click('.codex-bark .close')
   await click('#area-resets .banner button')
   assert.equal(await field.inputValue(),'')
   await click('.codex-bark .close')
   await fit();await shot('codex')
   console.log(width,scheme,current,await page.locator('.cx-panel .status').first().innerText())
   await click('.cx-panel .calendar .day.marked')
   await page.locator('.cx-panel dialog[open]').waitFor()
   await fit();await click('.cx-panel .close')
   await click('.cx-grid article:nth-child(2) .cx-title button')
   await page.locator('.cx-panel dialog[open]').waitFor()
   await page.waitForFunction(()=>document.querySelector('.cx-panel dialog')?.innerText.includes('%'))
   await click('.cx-panel .close')
   await click('.cx-grid article:nth-child(3) .cx-title button')
   await page.locator('.cx-panel dialog[open]').waitFor()
   await fit();await click('.cx-panel .close')
   await page.locator('#codex-posts .search input').fill('zzzzzzzzzznothing')
   await page.locator('#codex-posts .empty').waitFor()
   await click('#area-ai')
   assert.ok(page.url().endsWith('#gemini'))
   assert.equal(await page.locator('[data-provider="gemini"]').getAttribute('aria-pressed'),'true')
   await click('#area-codex')
   assert.equal(await page.locator('#codex-posts .search input').inputValue(),'zzzzzzzzzznothing')
   await page.goBack()
   await page.locator('#area-feed:visible').waitFor()
   await page.goForward()
   await page.locator('#area-resets:visible').waitFor()
   await page.reload({waitUntil:'networkidle',timeout:30000})
   await page.locator('#codex-posts .news-row').first().waitFor()
   await click('.language button:last-child')
   assert.deepEqual(await page.locator('.area-switch nav button').allTextContents(),['AI updates','Codex resets'])
   await fit()
   assert.ok(!requests.some(x=>x.startsWith('/api/codex/bark')))
   assert.deepEqual(errors,[])
   console.log('Navigation, preserved filters, source data, calendar, forecast, time converter, back/forward, English and error checks passed:',width)
  }catch(error){await shot('issue');console.log(errors,requests.slice(-8));throw error}
  finally{await page.close()}
 }
}finally{await browser.close();preview?.close()}
