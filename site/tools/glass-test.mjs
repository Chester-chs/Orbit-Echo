import {launch} from './shots.mjs'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
const src=readFileSync('src/glass/engine.ts')
const upstream=createHash('sha1').update('blob '+src.length+'\0').update(src).digest('hex')
assert.equal(upstream,'c37fa1f53f380cd5ba11af4368ba1711d7be5f02')
if(!process.argv[2])process.env.NOVA_PREVIEW_PORT='0'
const preview=!process.argv[2] ? (await import('./preview.mjs')).previewServer : null
const browser=await launch(), url=process.argv[2]||'http://127.0.0.1:'+preview.address().port
mkdirSync('artifacts',{recursive:true})
const errors=[]
try{
 for(const test of ['motion','mobile','no-gpu','low-transparency']){
  const mobile=test==='mobile'
  const gl=test==='motion'||mobile
  const page=await browser.newPage({viewport:mobile?{width:393,height:852}:{width:1440,height:940},reducedMotion:mobile?'reduce':'no-preference',deviceScaleFactor:mobile?2:1})
  await page.addInitScript(name=>{
    const original=HTMLCanvasElement.prototype.getContext
    window.testGraphics=[]
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      if(type==='webgl2'&&name==='no-gpu')return null
      const ctx=original.call(this,type,...args)
      if(type==='webgl2'&&ctx&&!window.testGraphics.includes(ctx))window.testGraphics.push(ctx)
      return ctx
    }
    if(name==='low-transparency'){
      const initial=window.matchMedia.bind(window)
      window.matchMedia=s=>s.includes('prefers-reduced-transparency')?initial('all'):initial(s)
    }
  },test)
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,100))})
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/api/bark**',r=>r.request().method()==='GET'?r.continue():r.abort())
  await page.goto(url,{waitUntil:'networkidle',timeout:30000})
  if(gl){
   await page.locator('.optic-sky.lit').waitFor({timeout:10000})
   assert.equal(await page.evaluate(()=>window.testGraphics.length),1)
   assert.ok(await page.locator('.glass-optic.lit').count()>=6)
   const sample=await page.evaluate(()=>{
    const c=document.querySelector('.optic-sky canvas')
    const data=c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data
    return Array.from(data)
   })
   assert.ok(sample[3]>235&&sample[2]>sample[0])
  }else assert.equal(await page.locator('.glass-optic.lit').count(),0)
  await page.screenshot({path:'artifacts/glass-'+test+'.png'})
  await page.locator('.brands button').filter({hasText:'Gemini'}).click()
  await page.locator('.news-row .avatar.gemini').first().waitFor()
  if(gl){
    // Check the final selection in the rendered alpha channel, independent of CSS.
    await page.waitForFunction(()=>{
      const c=document.querySelector('.brands .lit canvas'),b=document.querySelector('.brands [aria-pressed=true]')
      if(!c||!b)return false
      const r=c.getBoundingClientRect(),target=b.getBoundingClientRect()
      const data=c.getContext('2d').getImageData(0,Math.floor(c.height/2),c.width,1).data
      const px=[]
      for(let x=0;x<c.width;x++)if(data[4*x+3]>130)px.push(x)
      return px.length&&Math.abs((px[0]+px.at(-1))/2*r.width/c.width+r.left-target.left-target.width/2)<3
    },null,{timeout:8000})
  }
  await page.locator('.carousel .round').last().click()
  await page.locator('.read').click()
  await page.locator('dialog.detail').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.calendar-view').click()
  await page.locator('.big.calendar').waitFor()
  await page.locator('.back-to-feed').click()
  if(gl)await page.locator('.optic-sky.lit').waitFor({timeout:10000})
  await page.locator('.subscribe').click()
  await page.locator('dialog.bark').waitFor()
  assert.equal(await page.locator('dialog.bark canvas').count(),0)
  await page.keyboard.press('Escape')
  if(gl){
   const hasContextLoss=await page.evaluate(()=>{
    const ext=window.testGraphics[0]?.getExtension('WEBGL_lose_context')
    if(ext)ext.loseContext()
    return !!ext
   })
   if(hasContextLoss)await page.waitForFunction(()=>!document.querySelector('.glass-optic.lit'),null,{timeout:5000})
   await page.locator('.read').click()
   await page.locator('dialog.detail').waitFor()
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  console.log('Passed:',test)
  await page.close()
 }
 assert.deepEqual(errors,[])
}finally{await browser.close();preview?.close()}
