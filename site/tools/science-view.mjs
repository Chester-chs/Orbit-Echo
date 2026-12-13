import {launch} from './shots.mjs'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {once} from 'node:events'
if(!process.argv[2])process.env.NOVA_PREVIEW_PORT='0'
const preview=!process.argv[2]?(await import('./preview.mjs')).previewServer:null
if(preview&&!preview.listening)await once(preview,'listening')
const base=process.argv[2]||'http://127.0.0.1:'+preview.address().port
const browser=await launch()
mkdirSync('artifacts',{recursive:true})
try{
 for(const [width,height,scheme] of [[1440,970,'dark'],[390,852,'dark'],[320,740,'light']]){
  const errors=[]
  const page=await browser.newPage({viewport:{width,height},isMobile:width<500,hasTouch:width<500,colorScheme:scheme,reducedMotion:'reduce'})
  page.setDefaultTimeout(14000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',route=>{
   const req=route.request()
   return new URL(req.url()).origin===base&&req.method()==='GET'?route.continue():route.abort()
  })
  await page.goto(base+'/#science',{waitUntil:'networkidle',timeout:30000})
  await page.locator('.spot.discovery').waitFor()
  assert.equal(await page.locator('html').getAttribute('data-theme'),scheme)
  assert.equal(await page.locator('article').count(),await page.locator('article .tag.science').count())
  assert.ok(await page.locator('article').count()>=6)
  assert.equal(await page.locator('.order-trigger,dialog.order').count(),0)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.screenshot({path:'artifacts/research-'+width+'.png'})
  await page.locator('.read').click()
  assert.ok((await page.locator('dialog .primary').getAttribute('href')).startsWith('https://'))
  await page.locator('.close').click()
  await page.locator('.controls .filter').click()
  await page.locator('.types button').first().click()
  await page.locator('.spot:not(.discovery)').waitFor()
  await page.getByRole('textbox').fill('数学')
  assert.ok(await page.locator('.news-row .tag.science').count()>=3)
  await page.locator('.search button').click()
  if(process.argv[2]){
   await page.locator('.subscribe').click()
   const science=page.locator('.science-choice input')
   await science.waitFor({state:'attached'})
   assert.equal(await science.isChecked(),false)
   await science.check()
   assert.equal(await science.isChecked(),true)
   await page.locator('.close').click()
  }
  assert.deepEqual(errors,[])
  await page.close()
  console.log('Science, filters and opt-in checked',width,scheme)
 }
}finally{await browser.close();preview?.close()}
