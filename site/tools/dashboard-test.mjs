import {launch} from './shots.mjs'
import {getProjects,getServices} from '../server/explore.mjs'
import assert from 'node:assert/strict'
const live=process.argv[2],base=live||'http://127.0.0.1:4177'
const b=await launch()
const errors=[]
try{
 const p=await b.newPage({viewport:{width:1400,height:1000}})
 p.setDefaultTimeout(10000)
 p.on('pageerror',e=>errors.push(e.message))
 await p.route('**/*',async route=>{
  if(route.request().method()!=='GET')return route.abort()
  if(!live&&route.request().url()===base+'/api/feed'){
   const res=await route.fetch()
   return route.fulfill({json:{...await res.json(),projects:await getProjects(),services:await getServices()}})
  }
  return route.continue()
 })
 await p.goto(base+'/')
 await p.waitForSelector('.oe-tools button')
 await p.locator('.oe-tools button').nth(1).click()
 await p.screenshot({path:'artifacts/desk-compare.png'})
 for(const width of [320,390,1240]){
  await p.setViewportSize({width,height:940})
  for(const i of [2,3,0,1]){
   await p.locator('.oe-tools button').nth(i).click()
   if(i===2)await p.waitForSelector('.oe-line')
   if(i===3)await p.waitForSelector('a.oe-line')
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+width+' panel '+i)
  }
  if(width===390)await p.screenshot({path:'artifacts/phone-compare.png'})
  await p.locator('#area-codex').click()
  await p.waitForSelector('.cx-history [role=tab]')
  await p.waitForSelector('.cx-panel .spot .hero-more')
  assert.equal(await p.locator('.cx-estimate').count(),0)
  for(const tab of await p.locator('.cx-history [role=tab]').all()){
   await tab.click()
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'history overflow')
  }
  await p.evaluate(()=>window.scrollTo(0,0))
  await p.waitForTimeout(450)
  console.log(width,(await p.locator('.cx-panel .spot').innerText()).slice(0,104))
  await p.screenshot({path:'artifacts/reset-'+width+'.png'})
  await p.locator('.codex-alert').click()
  await p.waitForSelector('#lead-time')
  assert.equal(await p.locator('#lead-time').inputValue(),'10')
  assert.equal(await p.locator('#codexCards').isChecked(),false)
  assert.equal(await p.locator('#claudeCards').isChecked(),false)
  await p.locator('.codex-bark .close').click()
  await p.locator('#area-ai').click()
  await p.locator('.language button').nth(width===320?1:0).click()
 }
 assert.deepEqual(errors,[])
 console.log('Dashboard OK')
}finally{await b.close()}
