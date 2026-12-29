import {archive} from '../src/archive.mjs'
import {releaseLabel} from '../src/highlights.mjs'
import {enqueueBark,initBark} from './bark.mjs'
import {isGeminiSource} from '../monitor/gemini-source.mjs'
import {instituteFor} from '../monitor/research-sources.mjs'
import {mathDay} from '../monitor/math-source.mjs'

const allowed={
  openai:['openai.com','developers.openai.com'],
  claude:['www.anthropic.com','claude.com','platform.claude.com'],
  deepseek:['api-docs.deepseek.com']
}
const handles={openai:'openai',claude:'anthropics',deepseek:'deepseek-ai'}
function check(ok){if(!ok)throw new Error('Invalid public event')}
export function validSource(org,value){
 try{
  if(mathDay(value))return org==='openai'
  if(org==='gemini')return isGeminiSource(value)
  if(instituteFor(value))return instituteFor(value)===org
  if(!Object.hasOwn(allowed,org)||typeof value!=='string'||value.length>540)return false
  const u=new URL(value)
  if(u.protocol!=='https:'||u.href!==value||u.port||u.username||u.password||u.search||/[\x00-\x20\\]/.test(value))return false
  if(u.hostname==='github.com')return u.pathname.startsWith('/'+handles[org]+'/')&&
    /^\/[\w-]+\/[\w.-]+(?:\/releases\/tag\/[\w.%+~/-]+)?$/.test(u.pathname)&&!u.hash
  if(!allowed[org].includes(u.hostname))return false
  if(org==='deepseek')return u.pathname==='/zh-cn/updates/'&&/^#?[\w%-]*$/.test(u.hash)
  if(u.hash)return false
  if(u.hostname==='developers.openai.com')return ['/api/docs/changelog','/api/docs/deprecations'].includes(u.pathname)
  if(u.hostname==='platform.claude.com')return u.pathname==='/docs/en/release-notes/overview'
  return /^\/[\w-]+(?:\/[\w-]+)*\/?$/.test(u.pathname)
 }catch{return false}
}
function labeled(pair,max){
 const sanitize=value=>{
  check(typeof value==='string'&&value.trim()&&value.length<=max)
  check(!/[\x00-\x1f<>\u202a-\u202e\u2066-\u2069]|https?:|www\.|api\.day\.app|(?:sk|cf)-[a-zA-Z0-9_-]{14,}|Bearer\s/i.test(value))
  return value.trim()
 }
 return {zh:sanitize(pair?.zh),en:sanitize(pair?.en)}
}
// Redraw the complete object from allowlisted fields. Never serialize a Worker
// binding, model response, private notification, or a visitor record.
export function publicEvent(input,now=Date.now()){
 check(input&&typeof input.id==='string'&&/^[a-f0-9]{40}$/.test(input.id))
 check(['model','feature','access','project','science'].includes(input.category)&&validSource(input.org,input.url))
 if(instituteFor(input.url))check(input.category==='science')
 const math=mathDay(input.url)
 if(math)check(input.category==='science'&&input.date===math&&input.summary?.zh?.includes('待独立复核')&&input.summary?.en?.includes('pending independent review'))
 else if(input.category==='science')check(!!instituteFor(input.url)||(['openai','claude','deepseek'].includes(input.org)&&!input.url.startsWith('https://github.com/')))
 check(typeof input.date==='string'&&/^20\d\d-\d\d-\d\d$/.test(input.date)&&Number.isFinite(Date.parse(input.date)))
 check(new Date(input.date).toISOString().slice(0,10)===input.date&&Date.parse(input.date)<now+86400000)
 const timestamp=Date.parse(input.createdAt)
 check(Number.isFinite(timestamp)&&timestamp<=now+60000)
 return {id:input.id,org:input.org,category:input.category,date:input.date,createdAt:new Date(timestamp).toISOString(),url:input.url,
   title:labeled(input.title,136),summary:labeled(input.summary,480)}
}

export function init(storage){
 initBark(storage)
 storage.sql.exec('CREATE TABLE IF NOT EXISTS releases (id TEXT PRIMARY KEY, content TEXT NOT NULL, created INTEGER NOT NULL)')
 storage.sql.exec('CREATE TABLE IF NOT EXISTS pulse (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, partial INTEGER NOT NULL)')
}
export function pulse(storage, partial){
 const ts=Date.now()
 storage.sql.exec('INSERT OR REPLACE INTO pulse(id,ts,partial) VALUES (1,?,?)',ts,Number(!!partial))
 return true
}
export function readFeed({sql}){
 const state=sql.exec('SELECT ts,partial FROM pulse WHERE id=1').toArray()[0]
 const live=sql.exec('SELECT content FROM releases ORDER BY created DESC LIMIT 350').toArray().map(r=>JSON.parse(r.content))
 const items=[...live,...archive].map(releaseLabel).sort((a,b)=>b.date.localeCompare(a.date))
 return {items,checkedAt:state?new Date(state.ts).toISOString():null,partial:!!state?.partial}
}
export async function publish(storage,input){
 const event=publicEvent(input)
 const canonical=url=>url.replace(/\/$/,'')
 if(archive.some(row=>row.org===event.org&&row.date===event.date&&canonical(row.url)===canonical(event.url)))return true
 const affected=storage.transactionSync(()=>{
  const sql=storage.sql
  const added=sql.exec('INSERT OR IGNORE INTO releases (id, content, created) VALUES(?,?,?) RETURNING id',
    event.id,JSON.stringify(event),Date.parse(event.createdAt)).toArray()
  if(added.length)enqueueBark(storage,event)
  return sql.exec('SELECT due FROM bark_jobs ORDER BY due LIMIT 1').toArray()[0]
 })
 if(affected)await storage.setAlarm(Math.max(affected.due, Date.now()+500))
 return true
}
