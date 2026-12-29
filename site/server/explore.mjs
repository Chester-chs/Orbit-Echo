import {projectIntro} from './project-intros.mjs'
const open='https://status.openai.com/',claude='https://status.claude.com/'
const google='https://www.google.com/appsstatus/dashboard/',deep='https://status.deepseek.com/'
async function read(fetcher,url,html=false){
 try{
  const r=await fetcher(url,{method:'GET',redirect:'manual',headers:{Accept:html?'text/html':'application/json','User-Agent':'Orbit-Echo','Accept-Language':'en-US'},signal:AbortSignal.timeout(5500)})
  const limit=384*1024
  if(r.status!==200||r.redirected||r.headers.get('Content-Type')?.split(';')[0]!== (html?'text/html':'application/json')||Number(r.headers.get('Content-Length'))>limit){
   await r.body?.cancel()
   return null
  }
  const reader=r.body.getReader(),decode=new TextDecoder()
  let n=0,s=''
  for(;;){
   const {value,done}=await reader.read()
   if(done)break
   n+=value.byteLength
   if(n>limit){await reader.cancel();return null}
   s+=decode.decode(value,{stream:true})
  }
  s+=decode.decode()
  return html?s:JSON.parse(s)
 }catch{return null}
}
function state(key){
 switch(key){
  case 'none':case 'operational':return 'operational'
  case 'minor':case 'degraded_performance':return 'degraded'
  case 'partial_outage':case 'major':return 'partial'
  case 'major_outage':case 'critical':return 'major'
  case 'maintenance':case 'under_maintenance':return 'maintenance'
  default:return 'unknown'
 }
}
function codexState(data){
 if(!Array.isArray(data?.components))return 'unknown'
 const names=['Codex on Web','Codex API','CLI','VS Code extension']
 const states=names.map(name=>state(data.components.find(c=>c?.name===name)?.status))
 return ['major','partial','degraded','maintenance','unknown','operational'].find(s=>states.includes(s))
}
function geminiState(html){
 // Only the current marker in the Gemini row, never another product or a past day.
 const row=html?.split('</tr>').find(r=>/>\s*Gemini\s*<\/div>/.test(r))
 const current=row?.split('class="status-container end-marker"')[1]?.split('</div>')[0]
 switch(current?.match(/aria-label="(\w+) status"/)?.[1]){
  case 'Available':return 'operational'
  case 'Disruption':return 'degraded'
  case 'Outage':return 'major'
  default:return 'unknown'
 }
}
function deepState(html){
 // Flashduty's JSON widget can be weeks stale. Read the rendered banner only.
 if(!html?.includes('<title>DeepSeek Status</title>'))return 'unknown'
 const heading=html.split('<h2 ')[1]?.split('</h2>')[0]?.split('>').pop()?.trim()
 switch(heading){
  case 'Everything is running smoothly':return 'operational'
  case "We're experiencing issues":case 'We&#x27;re experiencing issues':return 'degraded'
  case 'We are performing scheduled maintenance':return 'maintenance'
  default:return 'unknown'
 }
}
export async function getServices(fetcher=fetch,now=Date.now()){
 const [o,c,g,d]=await Promise.all([read(fetcher,open+'api/v2/summary.json'),read(fetcher,claude+'api/v2/summary.json'),read(fetcher,google,true),read(fetcher,deep,true)])
 function row(id,name,url,status,zh,en,data){
  const t=Date.parse(data?.page?.updated_at)
  return {id,name,url,status,scope:{zh,en},updatedAt:Number.isFinite(t)&&t<=now?new Date(t).toISOString():null}
 }
 return {asOf:new Date(now).toISOString(),items:[
  row('openai','OpenAI',open,state(o?.status?.indicator),'全平台汇总','All services',o),
  row('codex','Codex',open,codexState(o),'网页版、API、CLI 和 VS Code','Web, API, CLI and VS Code',o),
  row('claude','Claude',claude,state(c?.status?.indicator),'全平台汇总','All services',c),
  row('gemini','Gemini',google,geminiState(g),'Google Workspace 中的 Gemini','Gemini in Google Workspace'),
  row('deepseek','DeepSeek',deep,deepState(d),'全平台汇总','All services')
 ]}
}
const seed=[
 ['mrnote-ai/MRNote',4600,'TypeScript','2026-12-02T12:46:30Z','AI workspace for writing, drawing and planning.'],
 ['PycKamil/skyfall',3157,'Swift','2026-12-19T22:45:06Z','Local-first macOS computer-use agent powered by Gemma and Apple Core AI.'],
 ['erkamyaman/sleepytoken',2869,'Rust','2026-12-08T11:07:44Z','Uses spare AI tokens to turn notes into projects overnight.']
]
function project(name,stars,language,createdAt,description){
 return {name,stars,language,createdAt,url:'https://github.com/'+name,description}
}
function query(asOf){
 const since=new Date(Date.parse(asOf)-29*86400000).toISOString().slice(0,10)
 const q='topic:ai is:public archived:false fork:false created:'+since+'..'+asOf.slice(0,10)
 return {since,q,url:'https://github.com/search?'+new URLSearchParams({q,type:'repositories',s:'stars',o:'desc'})}
}
export async function getProjects(fetcher=fetch,now=Date.now()){
 const asOf=new Date(now).toISOString(),{since,q,url}=query(asOf)
 const data=await read(fetcher,'https://api.github.com/search/repositories?'+new URLSearchParams({q,sort:'stars',order:'desc',per_page:'10'}))
 const items=[],seen=new Set()
 if(data?.incomplete_results===false&&Array.isArray(data.items))for(const x of data.items.slice(0,10)){
  const name=x?.full_name,t=Date.parse(x?.created_at)
  if(typeof name!=='string'||!/^[-a-z0-9]{1,39}\/[a-z0-9_.-]{1,100}$/i.test(name)||/\/\.{1,2}$/.test(name)||seen.has(name.toLowerCase()))continue
  if(x.private!==false||x.fork!==false||x.archived!==false||x.disabled||!Array.isArray(x.topics)||!x.topics.includes('ai'))continue
  if(!Number.isSafeInteger(x.stargazers_count)||x.stargazers_count<0||!(t>=Date.parse(since)&&t<=now))continue
  const language=typeof x.language==='string'&&/^[\w .+#-]{1,40}$/.test(x.language)?x.language:null
  const description=typeof x.description==='string'?x.description.slice(0,300).replace(/https?:\/\/\S+|[<>\x00-\x1f\u202a-\u202e\u2066-\u2069]/gi,' ').trim():''
  items.push(project(name,x.stargazers_count,language,new Date(t).toISOString(),description))
  seen.add(name.toLowerCase())
 }
 const introduce=rows=>Promise.all(rows.map(async row=>({...row,intro:await projectIntro(row.name,row.description,fetcher)})))
 if(items.length)return {asOf,snapshot:false,since,url,items:await introduce(items.sort((a,b)=>b.stars-a.stars))}
 // First three GitHub Search results observed on 2026-12-27, descriptions condensed.
 const saved='2026-12-27T22:35:34.000Z',source=query(saved)
 return {asOf:saved,snapshot:true,since:source.since,url:source.url,items:await introduce(seed.map(row=>project(...row)))}
}
