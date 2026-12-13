// Offline browser check. Every network request is intercepted, including static assets.
import assert from 'node:assert/strict'
import {launch} from './shots.mjs'
import {assets} from '../build/assets.mjs'
import {respond} from '../server/router.mjs'

const origin='https://orbit.chqua75.workers.dev'
const subscription='https://pulse-radar-api.chqua75.workers.dev/api/bark/subscription'
const device='synthetic-browser-device'
const calls=[]
const browser=await launch()
try{
 const page=await browser.newPage({viewport:{width:375,height:750},serviceWorkers:'block'})
 page.setDefaultTimeout(7000)
 const local={feed:()=>({items:[]}),fetch:()=>Response.json({bound:false})}
 const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, PATCH, DELETE, OPTIONS','Access-Control-Allow-Headers':'content-type, authorization'}
 let settings,version=0
 const errors=[]
 page.on('pageerror',()=>errors.push('page error'))
 await page.route('**/*',async route=>{
  const request=route.request(),url=request.url(),method=request.method()
  if(new URL(url).origin===origin&&method==='GET'){
   const res=await respond(new Request(url),assets,()=>local,async()=>Response.json({status:'live',posts:[],resets:[],signals:[]}))
   return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())})
  }
  if(url!==subscription&&url!==subscription+'/test'){errors.push('unexpected request');return route.abort()}
  if(method==='OPTIONS')return route.fulfill({status:204,headers:cors})
  calls.push(method+(url.endsWith('/test')?' test':''))
  const body=request.postDataJSON()
  if(method==='POST'&&url===subscription){
   assert.equal(body.deviceAddress,'https://api.day.app/'+device)
   settings=body.settings
   version++
   return route.fulfill({status:201,headers:cors,json:{bound:true,settings,version,token:'mock-session'}})
  }
  assert.equal(request.headers().authorization,'Bearer mock-session')
  if(method==='PATCH'){assert.equal(body.version,version);settings=body.settings;version++}
  if(method==='DELETE')return route.fulfill({headers:cors,json:{bound:false,deleted:true}})
  if(method==='POST')return route.fulfill({status:202,headers:cors,json:{queued:true}})
  return route.fulfill({headers:cors,json:{bound:true,settings,version}})
 })
 await page.goto(origin+'/#codex')
 const click=selector=>page.locator(selector).first().click()
 await click('.codex-alert')
 await page.locator('#codex-bark').fill("curl -X GET 'https://api.day.app/"+device+"/title/body?ttl=600'")
 assert.deepEqual(calls,[])
 await click('.codex-bark button[type=submit]')
 await page.locator('.codex-bark .bound').waitFor()
 assert.equal(await page.evaluate(d=>JSON.stringify(localStorage).includes(d),device),false)
 await page.locator('#codex-threshold').selectOption('75')
 await click('.codex-bark button[type=submit]')
 await page.getByText('已保存重置提醒设置。').waitFor()
 assert.equal(settings.threshold,75)
 await click('.codex-bark .close')
 await click('.codex-alert')
 await page.locator('.codex-bark .bound').waitFor()
 assert.equal(await page.locator('#codex-threshold').inputValue(),'75')
 await click('.codex-bark .submit-row .secondary')
 await page.getByText('测试已排队，请稍后查看手机。').waitFor()
 await click('.codex-bark .unsub button')
 await click('.codex-bark .danger')
 await page.locator('#codex-bark').waitFor()
 assert.equal(await page.locator('#codex-bark').inputValue(),'')
 assert.deepEqual(calls,['POST','PATCH','GET','POST test','DELETE'])
 assert.deepEqual(errors,[])
 console.log('Simulated Codex management passed. All external requests intercepted.')
}finally{await browser.close()}
