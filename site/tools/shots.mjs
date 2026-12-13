import {chromium} from 'playwright'
import {existsSync,mkdirSync} from 'node:fs'
import {archive} from '../src/archive.mjs'
const previous=process.env.LOCALAPPDATA+'/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-win64/chrome-headless-shell.exe'
export const launch=()=>chromium.launch({headless:true,...(existsSync(previous)?{executablePath:previous}:{})})
if(process.argv[1]?.endsWith('shots.mjs')){
const browser=await launch()
mkdirSync('artifacts',{recursive:true})
try{
 const url=process.argv[2]||'http://127.0.0.1:4177'
 for(const [width,height] of [[1440,1000],[393,852],[1024,800]]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'})
  page.on('pageerror',e=>console.log('ERROR',e.message))
  if(!process.argv[2])await page.route('**/api/**',r=>r.fulfill({json:r.request().url().includes('feed')?{items:archive,checkedAt:new Date().toISOString()}:{bound:false}}))
  await page.goto(url,{waitUntil:'networkidle'})
  await page.screenshot({path:'artifacts/web-'+width+'.png'})
  console.log(width,await page.evaluate(()=>[document.documentElement.scrollWidth, document.querySelector('.hero-inner')?.offsetHeight]))
  if(width===393){await page.locator('.subscribe').click();await page.screenshot({path:'artifacts/bark.png'})}
 }
}finally{await browser.close()}
}
