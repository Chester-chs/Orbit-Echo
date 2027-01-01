// Release-note parsers sometimes store an API slug as a headline. Show the product
// name. Real model IDs in prose, such as claude-opus-5-5, keep their spelling.
const family=name=>name[0].toUpperCase()+name.slice(1).toLowerCase()
export function modelName(text){
 return String(text??'')
  .replace(/\bClaude (opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d{1,2}))?(?![\w-])/gi,(_,name,major,minor)=>'Claude '+family(name)+' '+major+(minor?'.'+minor:''))
  .replace(/\bGPT-(live|realtime|audio|image)-(\d+(?:\.\d+)?)(?![\w-])/g,(_,name,version)=>'GPT-'+family(name)+' '+version)
}
// Chinese copy from several collectors: one space beside Latin words, none after a full stop.
const spaced=text=>modelName(text).replace(/([\u4e00-\u9fff])(?=[A-Za-z0-9])/g,'$1 ').replace(/([A-Za-z0-9])(?=[\u4e00-\u9fff])/g,'$1 ').replace(/([。；！？]) +/g,'$1')
const cyberUrl=/^https:\/\/openai\.com\/index\/introducing-gpt-6-2-cyber\/?$/
// Use the official slug even for older stored headlines that dropped the suffix.
export function releaseLabel(row){
 if(row.org==='openai'&&cyberUrl.test(row.url))return {...row,title:{zh:'GPT-6.2 Cyber',en:'GPT-6.2 Cyber'},summary:{
  zh:'OpenAI 发布面向网络安全工作的 GPT-6.2 Cyber，适用于 Daybreak 项目。',
  en:'OpenAI announced GPT-6.2 Cyber for cybersecurity work in Daybreak.'
 },detail:null}
 const pair=value=>value?.zh||value?.en?{...value,zh:spaced(value.zh),en:modelName(value.en)}:value
 const title=pair(row.title),summary=pair(row.summary)
 if(summary?.zh)summary.zh=summary.zh.replace(/^(?:OpenAI|Claude) 已正式公布 (.+?)。可用范围和接入方式请查看官方发布说明。$/,'$1 已正式发布，可用范围和接入方式见官方说明。')
 if(summary?.en)summary.en=summary.en.replace(/^(?:OpenAI|Claude) announced (.+?)\. See the official source for access and availability\.$/,'$1 has been released. See the announcement for access and availability.')
 // Correct the public view only. Stored events and Bark jobs use the original category.
 const view={...row,title,summary}
 if(!['model','feature'].includes(row.category))return view
 if(isClient(view))return {...view,category:'feature'}
 if(row.category==='feature'&&announcement(view))return {...view,category:'model'}
 return view
}

// Parse the subject of an announcement, not every model mentioned in its text.
// Codenames are open-ended. The word after a version can also be a verb.
const products={
 openai:/^(?:GPT[- ](\d+(?:\.\d+)*[a-z]?)|(o\d+))(?:[- ]([a-z][a-z0-9]+))?\b/i,
 claude:/^Claude[- ](?:([a-z]+)[- ])?(\d+(?:\.\d+)*)(?:-(\d{1,2}))?(?: ([a-z]+))?\b/i,
 gemini:/^Gemini[- ](?:(\d+(?:\.\d+)*)(?:[- ]([a-z][a-z0-9]*))?|([a-z][a-z0-9]*)(?:[- ](\d+(?:\.\d+)*))?)\b/i,
 deepseek:/^DeepSeek[- ]([VR]\d+(?:\.\d+)*)(?:[- ]([a-z]+))?(?:[- ](\d{4}))?\b/i
}
const intro=/^(?:(?:OpenAI|Anthropic|Google(?: DeepMind)?|DeepSeek) )?(?:introducing|announc(?:ing|es|ed)|launch(?:ing|es|ed)|releas(?:ing|es|ed)|(?:正式)?发布(?:了)?|推出)\s+/i
const launched=/^(?:(?:is|has been) )?(?:(?:now|officially) )?(?:released?|launch(?:ed)?|announced|generally available|available|(?:现已|正式|官方)?(?:发布|上线|推出))(?=$|[ ,，.。!！:：])/i
const notName=/^(?:is|has|was|now|officially|generally|released?|launch(?:es|ed)?|announced?|available|update[ds]?|improves?|upgrades?|gets|adds?|gains|for|with|in|on|and|to|new|model|the|API|SDK|CLI|app|code|search|cache|pricing|price|support|access|default|retirement|beta|preview)$/i
const client=/^(?:Claude (?:Code|API|SDK)|Codex|Gemini (?:CLI|API|App|SDK)|DeepSeek (?:App|Harness|API|SDK))\b/i
const incidental=/\b(?:pricing|price (?:cut|change)|retir\w+|deprecat\w+|shut(?:s down|down)|default(?:s| model)?|migrat\w+|rate limits?|access to|batch API|available (?:in|on|to) (?:the )?(?:codex|claude code|gemini (?:cli|app)|deepseek harness))\b|调价|降价|涨价|默认(?:使用|模型)|下线|停用|弃用/i
const specialist=/\b(?:cyber(?:security)?|live|audio|images?|realtime|mini|nano|codex|transcribe|decision|duplex|embedding|tts|voice|speech|video)\b/i
const isClient=row=>/^https:\/\/github\.com\//.test(row.url)||
 [row.title.en,row.title.zh].some(title=>client.test((title||'').replace(intro,'')))
const word=part=>part&&!notName.test(part)?family(part):''
function parseHeadline(org,text){
 const value=text.replace(/[‐‑‒–—−]/g,'-').replace(/\s+/g,' ').trim()
 const headline=value.replace(/^(?:OpenAI|Anthropic|Google(?: DeepMind)?) (?=GPT[- ]|o\d|Claude[- ]|Gemini[- ])/i,'')
 const subject=headline.replace(intro,'')
 const m=Object.hasOwn(products,org)&&products[org].exec(subject)
 if(!m||client.test(subject))return
 let parts
 switch(org){
  case 'openai': parts=[m[2]?.toLowerCase()||'GPT-'+m[1],word(m[3])];break
  case 'claude': parts=['Claude',word(m[1]||m[4]),m[2]+(m[3]?'.'+m[3]:'')];break
  case 'gemini': parts=['Gemini',m[1],word(m[2]||m[3]),m[4]];break
  case 'deepseek': parts=['DeepSeek',m[1].toUpperCase(),word(m[2]),m[3]];break
 }
 const name=parts.filter(Boolean).join(' ')
 if(name==='Gemini')return
 const last=m[0].split(/[- ]/).at(-1)
 const end=m[0].length-(notName.test(last)?last.length:0)
 const after=subject.slice(end).trim()
 return {name,release:subject!==headline||launched.test(after),edition:org==='deepseek'?m[3]:null}
}

// A feature headline can consist solely of the model ID. Require the
// announcement slug or the opening sentence to identify that very model.
function corroborates(row,name){
 const slug=String(row.url).replace(/\/$/,'').split('/').pop()
 const id=name.toLowerCase().replace(/[ .]+/g,'-')
 if(slug==='introducing-'+id||slug===id+'-now-available')return true
 return ['en','zh'].some(lang=>{
  const intro=row.summary?.[lang]?.split(/(?:[。！？]|[.!?] )/,1)[0]
  if(!intro||incidental.test(intro))return false
  const model=parseHeadline(row.org,intro)
  return model?.release&&model.name===name
 })
}
function announcement(row){
 const en=row.title.en||'',zh=row.title.zh||''
 if(incidental.test(en+' '+zh))return
 const english=parseHeadline(row.org,en),chinese=parseHeadline(row.org,zh)
 const product=english||chinese
 if(!product)return
 // The DeepSeek changelog sometimes headlines a capability rather than a launch.
 // Match its MMDD revision to the publication day, never the indexing time.
 const dated=product.edition&&product.edition===row.date?.slice(5).replace('-','')&&
  /^https:\/\/api-docs\.deepseek\.com\/zh-cn\/updates\//.test(row.url)
 if(row.category==='model'||dated||english?.release||chinese?.release||corroborates(row,product.name))return product.name
}

// Prefer a more recent publication over a known family. Only use version
// numbers and family preferences for releases on the same calendar date.
const preference=['Opus','Astra','Pro','Ultra','Fable','Sonnet','Sol','Flash','Haiku']
const rank=name=>{
 const words=name.split(' ')
 const index=preference.findIndex(word=>words.includes(word))
 return index<0?preference.length:index
}
const numeric=new Intl.Collator('en',{numeric:true,sensitivity:'base'})
const version=name=>name.match(/\d+(?:\.\d+)*/)?.[0]||''
const newest=(a,b)=>(b.date||'').localeCompare(a.date||'')
function order(a,b){
 const x=a.title.en,y=b.title.en
 return newest(a,b)||numeric.compare(version(y),version(x))||
  rank(x)-rank(y)||numeric.compare(y,x)||String(a.id).localeCompare(String(b.id))
}
export function highlights(items){
 const best=new Map()
 for(const item of items){
  if(!['model','feature'].includes(item.category))continue
  const row=releaseLabel(item)
  if(row.category!=='model')continue
  const {org,title,url}=row
  const slug=String(url).replace(/\/$/,'').split('/').pop()
  const name=Object.hasOwn(products,org)?announcement(row):title.en
  if(!name||specialist.test(name)||/\bcybersecurity\b/i.test(title.en)||specialist.test(slug))continue
  const card={...row,title:{en:name,zh:name}}
  if(!best.has(org)||order(card,best.get(org))<0)best.set(org,card)
 }
 return [...best.values()].sort(newest)
}

// End the hero summary on a sentence rather than inside a word or number.
export function lead(text,max){
 const value=String(text??'').trim().replace(/^官方正式发布新模型 [^。]+，定位为新的模型发布。(?=.)/,'')
 if(value.length<=max)return value
 const sentences=value.match(/[\s\S]+?(?:[。！？]|[.!?](?=\s|$)|$)\s*/g)||[value]
 let result=''
 for(const part of sentences){
  if(result&&(result+part).trim().length>max)break
  result+=part
 }
 return result.trim()
}
