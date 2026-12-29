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
 // A client update that adds or switches models is not itself a model release.
 const client=row.category==='model'&&/^(?:Claude Code|Codex)\b/i.test(title?.en||'')
 return {...row,title,summary,...(client?{category:'feature'}:{})}
}

// Each list runs from the general flagship line to lighter general models.
const lines={
 openai:[/^GPT-\d+(?:\.\d+)?(?: Astra)?$/i,/^GPT-\d+(?:\.\d+)?(?: Astra)? (?:and|&) \w+$/i,/^GPT-\d+(?:\.\d+)? (?:Sol|Luna)$/i],
 claude:[/^Claude Opus \d+(?:\.\d+)?$/i,/^Claude Fable \d+(?:\.\d+)?$/i,/^Claude Sonnet \d+(?:\.\d+)?$/i,/^Claude Haiku \d+(?:\.\d+)?$/i],
 gemini:[/^Gemini \d+(?:\.\d+)? (?:Carbon|Argon|Ultra|Pro)$/i,/^Gemini \d+(?:\.\d+)?$/i,/^Gemini \d+(?:\.\d+)? (?:Neon|Hydrogen|Flash)$/i],
 deepseek:[/^DeepSeek[- ]V\d+(?:\.\d+)?(?:[- ](?:Pro|Flash))?(?:[- ]\d{4})?$/i]
}
const specialist=/\b(?:cyber|live|audio|images?|realtime|mini|nano|codex|transcribe|decision|duplex)\b/i
export function highlights(items){
 const models=items.map(releaseLabel).filter(x=>x.category==='model')
 const orgs=[...new Set(models.map(x=>x.org))]
 return orgs.map(org=>{
  const own=models.filter(x=>x.org===org)
  const general=own.filter(x=>!specialist.test(x.title.en)&&!(org==='openai'&&specialist.test(x.url.split('/').pop())))
  const name=x=>x.title.en.replace(/[‑–]/g,'-').trim()
  for(const pattern of lines[org]||[]){
   const match=general.filter(x=>pattern.test(name(x))).sort((a,b)=>b.date.localeCompare(a.date))[0]
   if(match)return match
  }
  return general[0]||own[0]
 }).sort((a,b)=>b.date.localeCompare(a.date))
}

// End the hero summary on a sentence rather than inside a word or number.
export function lead(text,max){
 const value=String(text??'').trim()
 if(value.length<=max)return value
 const sentences=value.match(/[\s\S]+?(?:[。！？]|[.!?](?=\s|$)|$)\s*/g)||[value]
 let result=''
 for(const part of sentences){
  if(result&&(result+part).trim().length>max)break
  result+=part
 }
 return result.trim()
}
