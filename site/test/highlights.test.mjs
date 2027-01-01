import test from 'node:test'
import assert from 'node:assert/strict'
import {highlights,lead,modelName,releaseLabel} from '../src/highlights.mjs'
import {archive} from '../src/archive.mjs'
test('specialist releases retain their name without displacing Astra',()=>{
 const cyber={org:'openai',url:'https://openai.com/index/introducing-gpt-6-2-cyber',category:'model',title:{en:'GPT-6.2'}}
 const items=[cyber,{...cyber,title:{en:'GPT-live-1.2'},url:'https://developers.openai.com/api/docs/changelog'},...archive].map(releaseLabel)
 assert.equal(items[0].title.zh,'GPT-6.2 Cyber')
 assert.equal(highlights(items).find(x=>x.org==='openai').title.en,'GPT-6.3 Astra')
})
const row=(org,date,en,extra={})=>({org,date,url:'https://platform.claude.com/docs/en/release-notes/overview',category:'model',title:{zh:en,en},summary:{zh:'',en:''},...extra})
test('API slugs become product names while model IDs in prose are kept',()=>{
 assert.equal(modelName('Claude sonnet-5-6'),'Claude Sonnet 5.6')
 assert.equal(modelName('Claude opus-5'),'Claude Opus 5')
 assert.equal(modelName('GPT-live-1.2'),'GPT-Live 1.2')
 assert.equal(modelName('use /model claude-opus-5-5 or claude-sonnet-4-5-20250929'),'use /model claude-opus-5-5 or claude-sonnet-4-5-20250929')
 const label=releaseLabel(row('claude','2026-12-21','Claude opus-5-6',{summary:{zh:'Claude 已正式公布 Claude opus-5-6。可用范围和接入方式请查看官方发布说明。',en:'Claude announced Claude opus-5-6. See the official source for access and availability.'}}))
 assert.equal(label.title.en,'Claude Opus 5.6')
 assert.equal(label.summary.zh,'Claude Opus 5.6 已正式发布，可用范围和接入方式见官方说明。')
 assert.deepEqual(releaseLabel(label),label)
})
test('the newest general release wins, including unnumbered names and lighter families',()=>{
 const picks=highlights([
  row('claude','2026-12-21','Claude Code v2.1.354: Claude Opus 5.6 and Sonnet 5.6 added'),
  row('claude','2026-12-21','Claude sonnet-5-6'),row('claude','2026-12-21','Claude opus-5-6'),row('claude','2026-12-28','Claude haiku-5-7'),
  row('gemini','2026-12-18','Gemini Helium officially released'),row('gemini','2026-12-02','Gemini 4 Live'),row('gemini','2026-11-18','Gemini 4 Neon'),row('gemini','2026-11-10','Gemini 4 Carbon'),
  row('openai','2026-12-15','Codex New Chats Default to GPT-6.3 Astra'),row('openai','2026-12-18','GPT-live-1.2'),row('openai','2026-12-11','GPT-6.3 Astra'),row('openai','2026-11-17','GPT-6.2 Astra and Sol')
 ])
 assert.deepEqual(picks.map(x=>x.title.en).sort(),['Claude Haiku 5.7','GPT-6.3 Astra','Gemini Helium'])
 assert.equal(releaseLabel(row('claude','2026-12-21','Claude Code v2.1.354')).category,'feature')
 // A new flagship takes over, and an unfamiliar provider still gets a card.
 assert.equal(highlights([row('gemini','2027-01-05','Gemini 5 Pro'),row('gemini','2026-11-10','Gemini 4 Carbon')])[0].title.en,'Gemini 5 Pro')
 assert.equal(highlights([row('other','2027-01-05','Something 1')]).length,1)
})
test('a dated DeepSeek changelog revision is a release even under a feature headline',()=>{
 const entry=row('deepseek','2026-12-14','DeepSeek-V4.1-Flash-1214 Computer Use Upgrade',{
  category:'feature',url:'https://api-docs.deepseek.com/zh-cn/updates/#'+encodeURIComponent('时间-2026-12-14'),
  title:{en:'DeepSeek-V4.1-Flash-1214 Computer Use Upgrade',zh:'DeepSeek-V4.1-Flash-1214 强化自动电脑操作'}
 })
 const news=releaseLabel(entry)
 assert.equal(news.category,'model')
 assert.equal(entry.category,'feature')
 assert.deepEqual(releaseLabel(news),news)
 for(const entries of [[entry,...archive],[...archive,news,entry]]){
  const card=highlights(entries).find(x=>x.org==='deepseek')
  assert.deepEqual(card.title,{zh:'DeepSeek V4.1 Flash 1214',en:'DeepSeek V4.1 Flash 1214'})
  assert.equal(card.date,entry.date)
  assert.equal(card.url,entry.url)
 }
 assert.equal(releaseLabel({...entry,date:'2026-12-24'}).category,'feature')
 assert.equal(releaseLabel({...entry,category:'access'}).category,'access')
})
test('new releases are detected across providers, even with new names, slugs and headlines',()=>{
 for(const [org,en,name] of [
  ['openai','Introducing GPT‑7.10 Aurora: a new generation','GPT-7.10 Aurora'],
  ['claude','Anthropic launches Claude opus-6-1','Claude Opus 6.1'],
  ['gemini','Gemini Pulsar is now generally available','Gemini Pulsar'],
  ['deepseek','DeepSeek-V5-Flash-0105 发布','DeepSeek V5 Flash 0105']
 ]){
  const item=row(org,'2027-01-05',en,{category:'feature'})
  assert.equal(releaseLabel(item).category,'model',en)
  const card=highlights([...archive,item]).find(x=>x.org===org)
  assert.equal(card.title.en,name)
  assert.equal(card.title.zh,name)
  assert.equal(card.date,item.date)
 }
})
test('a same-day tie is independent of retrieval order and compares versions numerically',()=>{
 for(const [org,preferred,other] of [
  ['claude','Claude Opus 5.6','Claude Sonnet 5.6'],
  ['openai','GPT-6.10 Astra','GPT-6.9 Astra'],
  ['gemini','Gemini 5 Pro','Gemini 5 Flash'],
  ['deepseek','DeepSeek V5.1 Flash','DeepSeek V4.10 Flash']
 ]){
  const items=[preferred,other].map(s=>row(org,'2027-01-05',s))
  assert.equal(highlights(items)[0].title.en,preferred)
  assert.equal(highlights(items.reverse())[0].title.en,preferred)
 }
})
test('mentions, client builds, pricing, specialist launches and retirements cannot replace a general model',()=>{
 const nonReleases=[
  ['openai','Codex new chats default to GPT-7.1'],
  ['openai','GPT-7.1 is now the default in Codex'],
  ['claude','Claude Code v3.1: Claude Opus 7.0 added'],
  ['claude','Claude Opus 7.0 API retirement announced'],
  ['gemini','Gemini 5 cache pricing changes'],
  ['gemini','Gemini Live gains new tools'],
  ['deepseek','DeepSeek Search API Adds Image Search'],
  ['deepseek','DeepSeek-V4.1-Flash-1214 price cut'],
  ['gemini','Introducing Gemini CLI 3.1'],
  ['gemini','Google announces Gemini API 5'],
  ['claude','Introducing Claude Code 3.1'],
  ['openai','Introducing GPT-7.1 batch API'],
  ['openai','GPT-7.1 now available in Codex'],
  ['gemini','Gemini Helium now available in the Gemini app']
 ]
 const baseline=highlights(archive).map(x=>x.id)
 const extra=nonReleases.map(([org,en])=>row(org,'2027-01-06',en,{category:'feature'}))
 for(const item of extra)assert.equal(releaseLabel(item).category,'feature',item.title.en)
 assert.deepEqual(highlights([...extra.map(x=>({...x,category:'model'})),
  row('gemini','2027-01-07','Gemini Titanium cybersecurity model released'),
  row('openai','2027-01-07','GPT-7.1 Cyber'),...archive]).map(x=>x.id),baseline)
})
test('capabilities in the description do not turn a general model into a specialist',()=>{
 for(const [org,en,name] of [
  ['openai','OpenAI announces GPT-7 and GPT-7 Mini','GPT-7'],
  ['claude','Claude Opus 6.1 released with image support','Claude Opus 6.1'],
  ['gemini','Gemini Helium 2 is now generally available','Gemini Helium 2'],
  ['gemini','Google launches Gemini 5 Pro with video support','Gemini 5 Pro'],
  ['openai','OpenAI o5 released','o5'],
  ['deepseek','DeepSeek-R2-0112: new reasoning model','DeepSeek R2 0112']
 ]){
  const item=row(org,'2027-01-12',en,{category:'feature',url:org==='deepseek'?'https://api-docs.deepseek.com/zh-cn/updates/':''})
  assert.equal(highlights([item])[0]?.title.en,name,en)
 }
})
test('read both languages and retain links, localized descriptions and unmodified source titles',()=>{
 const item=row('openai','2027-01-11','Next generation announcement',{
  id:'post',category:'feature',title:{en:'New flagship',zh:'OpenAI 正式发布 GPT-7.1 Astra'},
  summary:{zh:'提供更长上下文。',en:'Longer context.'}
 })
 const card=highlights([item])[0]
 assert.equal(card.title.zh,'GPT-7.1 Astra')
 assert.deepEqual(card.summary,item.summary)
 assert.equal(card.id,item.id)
 assert.equal(releaseLabel(item).title.en,'New flagship')
 const cyber=row('openai','2027-01-11','GPT-7',{url:'https://openai.com/index/introducing-gpt-7-cyber/'})
 assert.equal(highlights([cyber,...archive]).find(x=>x.org==='openai').title.en,'GPT-6.3 Astra')
})
test('a terse title needs corroboration from the same release, never a different model',()=>{
 const terse=row('openai','2027-01-05','GPT-7.2 Nova',{category:'feature',url:'https://developers.openai.com/api/docs/changelog'})
 assert.equal(releaseLabel(terse).category,'feature')
 for(const [url,category] of [
  ['https://openai.com/index/introducing-gpt-7-2-nova/','model'],
  ['https://openai.com/index/introducing-gpt-7-2-nova-batch-api/','feature'],
  ['https://openai.com/index/introducing-gpt-7-2/','feature']
 ])assert.equal(releaseLabel({...terse,url}).category,category)
 for(const [en,category] of [
  ['OpenAI released GPT-7.2 Nova with enhanced reasoning.','model'],
  ['OpenAI released GPT-7.2 Aurora with enhanced reasoning.','feature'],
  ['The Codex client now uses GPT-7.2 Nova.','feature']
 ])assert.equal(releaseLabel({...terse,summary:{en,zh:''}}).category,category)
 const claim=row('gemini','2027-01-05','Gemini Sigma',{category:'feature',url:'https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-sigma/'})
 assert.equal(releaseLabel(claim).category,'model')
})
test('the hero summary stops at a sentence, not inside a version or price',()=>{
 const text='新增 Opus 5.6，定价 $4/$20。新增 Sonnet 5.6，也很长。'
 assert.equal(lead(text,24),'新增 Opus 5.6，定价 $4/$20。')
 assert.equal(lead('Costs $1.50 now. More text follows here.',20),'Costs $1.50 now.')
 assert.equal(lead('short',20),'short')
 assert.equal(lead('官方正式发布新模型 Gemini Helium，定位为新的模型发布。该模型面向高吞吐负载。',30),'该模型面向高吞吐负载。')
 assert.equal(lead('官方正式发布新模型 Gemini Helium，定位为新的模型发布。',60),'官方正式发布新模型 Gemini Helium，定位为新的模型发布。')
})
