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
test('client updates and specialist models never replace the general flagship',()=>{
 const picks=highlights([
  row('claude','2026-12-21','Claude Code v2.1.354: Claude Opus 5.6 and Sonnet 5.6 added'),
  row('claude','2026-12-21','Claude sonnet-5-6'),row('claude','2026-12-21','Claude opus-5-6'),row('claude','2026-12-28','Claude haiku-5-7'),
  row('gemini','2026-12-18','Gemini Helium officially released'),row('gemini','2026-12-02','Gemini 4 Live'),row('gemini','2026-11-18','Gemini 4 Neon'),row('gemini','2026-11-10','Gemini 4 Carbon'),
  row('openai','2026-12-15','Codex New Chats Default to GPT-6.3 Astra'),row('openai','2026-12-18','GPT-live-1.2'),row('openai','2026-12-11','GPT-6.3 Astra'),row('openai','2026-11-17','GPT-6.2 Astra and Sol')
 ])
 assert.deepEqual(picks.map(x=>x.title.en).sort(),['Claude Opus 5.6','GPT-6.3 Astra','Gemini 4 Carbon'])
 assert.equal(releaseLabel(row('claude','2026-12-21','Claude Code v2.1.354')).category,'feature')
 // A new flagship takes over, and an unfamiliar provider still gets a card.
 assert.equal(highlights([row('gemini','2027-01-05','Gemini 5 Pro'),row('gemini','2026-11-10','Gemini 4 Carbon')])[0].title.en,'Gemini 5 Pro')
 assert.equal(highlights([row('other','2027-01-05','Something 1')]).length,1)
})
test('the hero summary stops at a sentence, not inside a version or price',()=>{
 const text='新增 Opus 5.6，定价 $4/$20。新增 Sonnet 5.6，也很长。'
 assert.equal(lead(text,24),'新增 Opus 5.6，定价 $4/$20。')
 assert.equal(lead('Costs $1.50 now. More text follows here.',20),'Costs $1.50 now.')
 assert.equal(lead('short',20),'short')
})
