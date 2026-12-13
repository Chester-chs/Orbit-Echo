import {launch} from './shots.mjs'
import {once} from 'node:events'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const remote=process.argv[2]
process.env.NOVA_PREVIEW_PORT='0'
const preview=remote?null:(await import('./preview.mjs')).previewServer
if(preview&&!preview.listening)await once(preview,'listening')
const url=remote||'http://127.0.0.1:'+preview.address().port
mkdirSync('artifacts',{recursive:true})
const browser=await launch()
const spread=points=>Math.max(...points)-Math.min(...points)
async function metrics(menu){
 return menu.evaluate(box=>{
  const r=box.getBoundingClientRect()
  const x=n=>n.getBoundingClientRect().left-r.left
  const buttons=[...box.querySelectorAll('button')]
  const labels=buttons.map(b=>{
   const walk=document.createTreeWalker(b,NodeFilter.SHOW_TEXT)
   let n
   while((n=walk.nextNode())){
    if(n.textContent.trim()){const range=new Range();range.selectNodeContents(n);return x(range)}
   }
   throw Error('button missing label')
  })
  return {labels,icons:buttons.map(b=>b.querySelector('svg:not(.lucide-check)')).filter(Boolean).map(x),
   checks:buttons.map(b=>b.querySelector('svg.lucide-check')).filter(Boolean).map(x),
   fits:[box,...buttons].every(b=>b.scrollWidth<=b.clientWidth+1)&&r.x>=0&&r.right<=innerWidth+1,
   width:r.width}
 })
}
try{
 for(const [width,height] of [[1366,910],[390,844],[320,740]]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',colorScheme:'dark',hasTouch:width<500})
  page.setDefaultTimeout(8500)
  await page.route('**/*',r=>r.request().method()==='GET'&&r.request().url().startsWith(url+'/')?r.continue():r.abort())
  await page.goto(url,{waitUntil:'networkidle',timeout:25000})
  const trigger=page.locator('.theme-button'),menu=page.locator('.appearance .menu')
  const open=async()=>{await trigger.click();await menu.waitFor()}
  for(const lang of ['zh','en']){
   if(lang==='en')await page.locator('.language button').last().click()
   const samples=[]
   for(const id of ['dark','light','system']){
    await open()
    await menu.locator('[data-theme-id="'+id+'"]').click()
    await open()
    assert.equal(await menu.locator('button[aria-pressed=true]').getAttribute('data-theme-id'),id)
    const m=await metrics(menu)
    if(lang==='zh'&&id==='dark'){
     await menu.locator('[data-theme-id="system"]').hover()
     const b=await menu.boundingBox()
     await page.screenshot({path:'artifacts/menu-'+width+'.png',clip:{x:b.x-9,y:b.y-8,width:b.width+18,height:b.height+16}})
     console.log(width,m)
    }
    assert.ok(m.fits)
    assert.equal(m.icons.length,3)
    assert.ok(spread(m.icons)<1,'leading icons must align: '+m.icons)
    assert.ok(spread(m.labels)<1,'theme labels must align: '+m.labels)
    assert.equal(m.checks.length,1)
    assert.ok(m.checks[0]>m.width-41,'check must sit on the right')
    samples.push(m)
    await page.keyboard.press('Escape')
   }
   assert.ok(spread(samples.map(s=>s.width))<1,'theme selection changed menu width')
   await page.locator('.zone').click()
   const time=await metrics(page.locator('.time-zone .menu'))
   assert.ok(time.fits&&spread(time.labels)<1)
   await page.keyboard.press('Escape')
   const types=page.locator('.types')
   const choices=[]
   for(let i=0;i<2;i++){
    await page.locator('.controls .filter').click()
    const m=await metrics(types)
    assert.ok(m.fits&&m.icons.length===1&&m.icons[0]<25)
    assert.equal(m.checks.length,1)
    choices.push(m)
    await types.locator('button').nth(i?0:5).click()
   }
   assert.ok(spread(choices.map(s=>s.icons[0]))<1)
   assert.ok(spread(choices.map(s=>s.labels.at(-1)))<1)
  }
  console.log('Passed themes, time zones, category filters in Chinese and English:',width)
  await page.close()
 }
}finally{await browser.close();preview?.close()}
