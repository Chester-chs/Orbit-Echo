import {translatePublicText} from '../../src/lib/translation.mjs'
// Short editorial descriptions for repositories seen in the ranking. New entries
// use a translation of their public GitHub description until one is written.
const written={
 'mrnote-ai/mrnote':['写作、绘图、规划一体的 AI 工作台，也能编辑 Word、Excel、PPT 和 PDF。','An AI workspace for writing, drawing and planning, with Word, Excel, PowerPoint and PDF editing.'],
 'pyckamil/skyfall':['在 Mac 本地运行的电脑操作代理，能看懂屏幕并给出操作建议，数据不上传云端。'],
 'erkamyaman/sleepytoken':['趁你睡觉时用掉剩余的 AI Token，把笔记里的想法做成项目。'],
 'xuliang2024/lowb':['AI 订阅与 API 中转站比价工具，提供历史价格和可用率监控。','A price and uptime tracker for AI subscriptions and API relays.'],
 'aporiafox/ai-xue':['免费的高中 AI 与大模型数学教材，附互动实验，有中英文版。','A free high-school textbook on the maths behind AI and LLMs, with interactive labs.'],
 'dominikscholz/walzer':['用几行 JavaScript 写歌的音频库，可实时编辑，并能嵌入任意应用。'],
 'zeeekh35k/deepseek-pojia':['DeepSeek 提示词与预设合集。','A collection of DeepSeek prompts and presets.'],
 'masslab-sii/worldaakit':['世界模型统一评测工具，覆盖视觉理解、视频生成、交互响应和机器人控制。'],
 'oy-ai/konyok':['面向 Apple 芯片 Mac 的本地大模型推理引擎，用 Rust 编写，兼容 OpenAI 接口。']
}
const chinese=/[\u3400-\u9fff]/
// Repository text is untrusted. Keep one plain, bounded line of it.
function short(text,max){
 const value=String(text||'').replace(/[<>\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim()
 let result=''
 for(const part of value.match(/.+?(?:[。！？]|[.!?](?=\s|$)|$)\s*/g)||[]){
  if(result&&(result+part).length>max)break
  result+=part
 }
 result=result.trim()
 return result.length>max?result.slice(0,max-1).trimEnd()+'…':result
}
export async function projectIntro(name,description,fetcher){
 const own=written[name.toLowerCase()]
 // Descriptions often open with the repository name, which is already the heading.
 const repo=name.split('/').pop().toLowerCase(),raw=String(description||'')
 const rest=raw.toLowerCase().startsWith(repo)?raw.slice(repo.length).match(/^\s*[-–—:：]\s*(.+)$/s)?.[1]:null
 const text=short(rest?rest[0].toUpperCase()+rest.slice(1):raw,170)
 const en=own?.[1]||(chinese.test(text)?'Description available in Chinese on GitHub.':text)
 let zh=own?.[0]||''
 if(!zh&&chinese.test(text))zh=short(text,80)
 if(!zh&&text)try{
  // The site's existing keyless translator. One attempt with a short limit.
  zh=short(await translatePublicText(text,{fetcher:(url,options)=>fetcher(url,{...options,signal:AbortSignal.timeout(3500)})}),80)
 }catch{ /* The page says that no Chinese introduction is available. */ }
 return {zh:chinese.test(zh)?zh:'暂无中文简介，详情见项目主页。',en}
}
