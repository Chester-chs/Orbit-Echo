// Offline browser check. Every network request is intercepted, including static assets.
import assert from 'node:assert/strict'
import {launch} from './shots.mjs'
import {assets} from '../build/assets.mjs'
import {respond} from '../server/router.mjs'

const origin='https://orbit-echo.pages.dev'
const subscription=origin+'/api/bark/subscription'
const device='synthetic-browser-device'
const example=(kind,state)=>({kind,state,updatedAt:'2026-12-01T21:30:00.000Z'})
const calls=[]
const browser=await launch()
try{
 const page=await browser.newPage({viewport:{width:375,height:750},serviceWorkers:'block'})
 page.setDefaultTimeout(7000)
 const local={feed:()=>({items:[]}),fetch:()=>Response.json({bound:false})}
 const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, PATCH, DELETE, OPTIONS','Access-Control-Allow-Headers':'content-type, authorization'}
 let settings,version=0,receipts=[],failRefresh=false
 const errors=[]
 page.on('pageerror',()=>errors.push('page error'))
 await page.route('**/*',async route=>{
  const request=route.request(),url=request.url(),method=request.method()
  if(new URL(url).origin===origin&&method==='GET'&&url!==subscription){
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
   return route.fulfill({status:201,headers:cors,json:{bound:true,options:settings,settings,version,token:'mock-session'}})
  }
  assert.equal(request.headers().authorization,'Bearer mock-session')
  if(method==='PATCH'){assert.equal(body.version,version);settings=body.settings;version++}
  if(method==='DELETE')return route.fulfill({headers:cors,json:{bound:false,deleted:true}})
  if(method==='POST'){
   receipts=[example('test','pending')]
   return route.fulfill({status:202,headers:cors,json:{queued:true}})
  }
  if(method==='GET'&&failRefresh)return route.fulfill({status:503,headers:cors,json:{error:'unavailable'}})
  // The first receipt refresh sees a different revision. PATCH must still use the draft's original one.
  const revision=method==='GET'&&version===1?version+1:version
  return route.fulfill({headers:cors,json:{bound:true,settings,options:settings,version:revision,receipts}})
 })
 await page.goto(origin+'/#codex')
 const click=selector=>page.locator(selector).first().click()
 const toggle='.codex-bark [aria-controls=codex-receipts]'
 const refresh='.codex-bark .receipts .refresh'
 const rows=page.locator('#codex-receipts li')
 const fits=async()=>assert.ok(await page.locator('.codex-bark').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
 await click('.codex-alert')
 await page.locator('#codex-bark').fill("curl -X GET 'https://api.day.app/"+device+"/title/body?ttl=600'")
 assert.equal(await page.locator(toggle).count(),0)
 assert.deepEqual(calls,[])
 await click('.codex-bark button[type=submit]')
 await page.locator('.codex-bark .bound').waitFor()
 assert.equal(await page.evaluate(d=>JSON.stringify(localStorage).includes(d),device),false)
 assert.equal(await page.locator(toggle).getAttribute('aria-expanded'),'false')
 await click(toggle)
 await page.getByText('暂无推送记录。').waitFor()
 assert.deepEqual(calls,['POST'])
 await page.locator('#lead-time').selectOption('15')
 await page.locator('#codex-language').selectOption('en')
 await click('.codex-bark label:has(#claudeCards)')
 receipts=[example('test','pending'),example('reset','sent'),example('forecast','sent'),example('alert','unknown'),example('card','failed')]
 await click(refresh)
 await rows.first().waitFor()
 assert.deepEqual(await rows.locator('span:nth-child(2)').allTextContents(),['已排队','Bark 已接受','结果未知','发送失败'])
 assert.equal(await rows.first().locator('time').innerText(),'2026/12/01 21:30')
 await fits()
 failRefresh=true
 await click(refresh)
 await page.getByText('刷新失败，请稍后重试。').waitFor()
 failRefresh=false
 assert.equal(await rows.count(),4)
 assert.equal(await page.locator('#lead-time').inputValue(),'15')
 assert.equal(await page.locator('#codex-language').inputValue(),'en')
 assert.equal(await page.locator('#claudeCards').isChecked(),true)
 assert.deepEqual(calls,['POST','GET','GET'])
 await click(toggle)
 await click('.codex-bark button[type=submit]')
 await page.getByText('提醒设置已保存。').waitFor()
 assert.equal(settings.leadMinutes,15)
 assert.equal(settings.claudeCards,true)
 assert.equal(settings.language,'en')
 await click('.codex-bark .close')
 assert.deepEqual(calls,['POST','GET','GET','PATCH'])
 await page.setViewportSize({width:320,height:720})
 await page.emulateMedia({colorScheme:'dark'})
 await click('.language button:last-child')
 await click('.time-zone .zone')
 await page.getByRole('button',{name:'Beijing',exact:true}).click()
 await click('.codex-alert')
 await page.locator('.codex-bark .bound').waitFor()
 assert.equal(await page.locator(toggle).getAttribute('aria-expanded'),'false')
 assert.equal(await page.locator('#lead-time').inputValue(),'15')
 await click(toggle)
 await page.getByText('Accepted by Bark',{exact:true}).waitFor()
 assert.equal(await rows.first().locator('time').innerText(),'2026/12/02 05:30')
 await fits()
 await click('.codex-bark .submit-row .secondary')
 await page.getByText('Test queued.',{exact:false}).waitFor()
 await click(refresh)
 await rows.nth(1).waitFor({state:'detached'})
 await page.getByText('Queued',{exact:true}).waitFor()
 assert.equal(await rows.count(),1)
 await fits()
 await click('.codex-bark .unsub button')
 await click('.codex-bark .danger')
 await page.locator('#codex-bark').waitFor()
 assert.equal(await page.locator('#codex-bark').inputValue(),'')
 assert.equal(await page.locator(toggle).count(),0)
 assert.deepEqual(calls,['POST','GET','GET','PATCH','GET','POST test','GET','DELETE'])
 assert.deepEqual(errors,[])
 console.log('Simulated Codex management passed. All external requests intercepted.')
}finally{await browser.close()}
