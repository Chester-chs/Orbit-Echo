import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdirSync} from 'node:fs'
import {launch} from './shots.mjs'

const defaults=['OpenAI','Claude','DeepSeek','Gemini']
const reordered=['Gemini','OpenAI','Claude','DeepSeek']
const errors=[]
const button=(root,name)=>root.getByRole('button',{name,exact:true})
const tab=(page,name)=>button(page.locator('.brands'),name)

async function checkTabs(page,order,active){
 const strip=page.locator('.brands')
 assert.deepEqual(await strip.locator('button').allTextContents(),['全部',...order])
 assert.deepEqual(await strip.locator('[aria-pressed=true]').allTextContents(),[active])
 assert.equal(new URL(page.url()).hash,active==='全部'?'':'#'+active.toLowerCase())
 const rows=page.locator('.news-row .avatar img')
 assert.ok(await rows.count()>0)
 if(active!=='全部'){
  assert.ok(await rows.evaluateAll((images,name)=>images.every(img=>img.alt===name),active))
  assert.ok((await page.locator('.hero-meta').innerText()).includes(active))
 }
}

async function checkFit(page){
 const overflow=await page.evaluate(()=>{
  const parts=document.querySelectorAll('html,.brands,.brands button,.controls .filter,.appearance .menu,dialog[open]')
  return [...parts].filter(el=>{
   const box=el.getBoundingClientRect()
   return el.scrollWidth>el.clientWidth+1||box.left < -1||box.right>innerWidth+1
  }).map(el=>[el.className||el.tagName,el.clientWidth,el.scrollWidth])
 })
 assert.deepEqual(overflow,[],'Horizontal overflow at '+page.viewportSize().width+'px: '+JSON.stringify(overflow))
}

async function checkTheme(page,preference,scheme){
 await button(page,'外观 · '+preference).waitFor()
 await page.locator('html[data-theme="'+scheme+'"]').waitFor({state:'attached'})
 const dark=await page.evaluate(()=>getComputedStyle(document.documentElement).colorScheme==='dark')
 assert.equal(dark,scheme==='dark')
}

async function chooseTheme(page,name){
 const appearance=page.locator('.appearance')
 await appearance.locator('.theme-button').click()
 assert.deepEqual(await appearance.locator('.menu button').allTextContents(),['跟随系统','浅色','深色'])
 await checkFit(page)
 await button(appearance,name).click()
}

async function center(locator){
 const {x,y,width,height}=await locator.boundingBox()
 return {x:x+width/2,y:y+height/2}
}

async function dragGeminiFirst(page,touch){
 const from=await center(tab(page,'Gemini')),to=await center(tab(page,'OpenAI'))
 const first=page.locator('.tab-sort button:first-child').filter({hasText:'Gemini'})
 if(!touch){
  await page.mouse.move(from.x,from.y)
  await page.mouse.down()
  try{
   await page.mouse.move(to.x,to.y,{steps:12})
   await first.waitFor()
  }finally{await page.mouse.up()}
 }else{
  // Playwright has tap but no continuous finger drag. Keep contact until the long press takes effect.
  const session=await page.context().newCDPSession(page)
  const send=(type,point)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:point?[point]:[]})
  try{
   await send('touchStart',from)
   await page.locator('.tab-sort .order-chosen').waitFor()
   for(let i=1;i<=12;i++)await send('touchMove',{x:from.x+(to.x-from.x)*i/12,y:to.y})
   await first.waitFor()
  }finally{
   await send('touchEnd')
   await session.detach()
  }
 }
 await page.locator('.brands.sorting').waitFor({state:'detached'})
 await checkTabs(page,reordered,'Claude')
}

process.env.NOVA_PREVIEW_PORT='0'
const previewServer=process.argv[2]?null:(await import('./preview.mjs')).previewServer
let browser
try{
 if(previewServer&&!previewServer.listening)await once(previewServer,'listening')
 const url=process.argv[2]||'http://127.0.0.1:'+previewServer.address().port
 mkdirSync('artifacts',{recursive:true})
 browser=await launch()
 async function openPage(width,height){
  const mobile=width<500
  // browser.newPage creates a separate browser context, including its own preferences.
  const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,
   colorScheme:'light',reducedMotion:mobile?'reduce':'no-preference'})
  page.setDefaultTimeout(10000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,150))})
  await page.route('**/*',route=>{
   const req=route.request()
   return new URL(req.url()).origin===url&&req.method()==='GET'?route.continue():route.abort()
  })
  await page.goto(url)
  await checkTabs(page,defaults,'全部')
  await checkTheme(page,'跟随系统','light')
  await checkFit(page)
  return page
 }

 const desktop=await openPage(1366,940)
 await tab(desktop,'Claude').click()
 await checkTabs(desktop,defaults,'Claude')
 await dragGeminiFirst(desktop,false)
 await tab(desktop,'DeepSeek').click()
 await checkTabs(desktop,reordered,'DeepSeek')
 await chooseTheme(desktop,'深色')
 await desktop.reload({waitUntil:'networkidle'})
 await checkTheme(desktop,'深色','dark')
 await checkTabs(desktop,reordered,'DeepSeek')
 await desktop.screenshot({path:'artifacts/pref-night.png'})
 assert.equal(await desktop.locator('.order-trigger,dialog.order').count(),0)
 assert.ok(!(await desktop.locator('body').innerText()).includes('标签排序'))
 await checkTabs(desktop,reordered,'DeepSeek')
 console.log('Passed: 1366px mouse drag, filtering, dark mode, reload without any order dialog')

 for(const width of [390,320]){
  const phone=await openPage(width,width===320?700:844)
  await phone.emulateMedia({colorScheme:'dark'})
  await checkTheme(phone,'跟随系统','dark')
  await chooseTheme(phone,'浅色')
  await phone.reload()
  await checkTheme(phone,'浅色','light')
  await chooseTheme(phone,'跟随系统')
  await checkTheme(phone,'跟随系统','dark')
  await tab(phone,'Claude').tap()
  await checkTabs(phone,defaults,'Claude')
  await dragGeminiFirst(phone,true)
  await tab(phone,'DeepSeek').tap()
  await phone.reload()
  await checkTabs(phone,reordered,'DeepSeek')
  await checkTheme(phone,'跟随系统','dark')
  await checkFit(phone)

  await phone.emulateMedia({colorScheme:'light'})
  await checkTheme(phone,'跟随系统','light')
  await phone.close()
  console.log('Passed:',width+'px touch drag, tap, light and system themes, and reload')
 }

 // An independent phone profile must not affect the original desktop profile.
 await desktop.reload()
 await checkTabs(desktop,reordered,'DeepSeek')
 await checkTheme(desktop,'深色','dark')
 await tab(desktop,'OpenAI').focus()
 await desktop.keyboard.press('Alt+ArrowLeft')
 await checkTabs(desktop,['OpenAI','Gemini','Claude','DeepSeek'],'DeepSeek')
 assert.ok(await tab(desktop,'OpenAI').evaluate(el=>el===document.activeElement))
 await desktop.keyboard.press('Alt+ArrowLeft')
 await checkTabs(desktop,['OpenAI','Gemini','Claude','DeepSeek'],'DeepSeek')
 await desktop.keyboard.press('Alt+ArrowRight')
 await checkTabs(desktop,reordered,'DeepSeek')

 await checkTheme(desktop,'深色','dark')
 assert.deepEqual(errors,[])
 console.log('Passed: profile isolation, keyboard order and focus, fixed first tab and no editor')
}finally{
 previewServer?.close()
 await browser?.close()
}
