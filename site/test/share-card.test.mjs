import test from 'node:test'
import assert from 'node:assert/strict'
import {linesFor,shareData} from '../src/share-card.mjs'
const measure=s=>[...s].reduce((n,ch)=>n+(/[\u2e80-\uffef“”‘’…]/.test(ch)?2:1),0)
test('a date-only reset share preserves both endpoints across time zones and New Year',()=>{
 const start=Date.parse('2026-12-31T08:00:00Z'),end=Date.parse('2027-01-01T08:00:00Z')
 const card=shareData({section:'codex',instant:start,windowEnd:end},'zh','Europe/London')
 assert.equal(card.windowEnd,end)
 assert.deepEqual(card.rows.map(r=>[r.date,r.time,r.endDate,r.endTime]),
  ['00:00','03:00','08:00','16:00'].map(t=>['2026-12-31',t,'2027-01-01',t]))
 for(const invalid of [undefined,start,start-1,NaN]){
  const timed=shareData({section:'codex',instant:start,windowEnd:invalid},'en','UTC')
  assert.equal(timed.windowEnd,null)
  assert.ok(timed.rows.every(r=>!r.endDate))
 }
})
const copy='今天太平洋标准时间下午 4 点，有人按下了按钮。各地用户（包括 Plus、Pro）需要等 10 到 15 分钟，才能看到“变化”！GPT-6.3 Astra 已上线：用得开心……好的。'
test('no width leaves closing punctuation first or an opening mark last',()=>{
 for(let width=12;width<=60;width++){
  const lines=linesFor(copy,'zh',width,99,measure)
  for(const line of lines){
   assert.doesNotMatch(line,/^[，。、；：！？）”’…]/,width+': '+line)
   assert.doesNotMatch(line,/[（“‘]$/,width+': '+line)
  }
  assert.equal(lines.join('').replace(/\s/g,''),copy.replace(/\s/g,''),'text kept at '+width)
 }
})
test('truncation never ends in dangling punctuation and long tokens still wrap',()=>{
 const cut=linesFor(copy,'zh',20,2,measure)
 assert.equal(cut.length,2);assert.match(cut[1],/[^，。、；：]…$/)
 assert.ok(linesFor('a'.repeat(90),'en',20,9,measure).every(line=>measure(line)<=20))
 assert.ok(linesFor('！'.repeat(40),'zh',20,9,measure).length>1)
})
test('brief headlines stay separate and private links are never shared',()=>{
 const card=shareData({title:'简报',text:'A 1\nB 2',url:'https://api.day.app/secret/key'},'zh','Europe/London',0)
 assert.deepEqual(card.items,['A 1','B 2']);assert.equal(card.text,'A 1 / B 2')
 assert.equal(card.url,'https://orbit-echo.pages.dev/')
 assert.doesNotMatch(JSON.stringify(card),/day\.app|secret/)
 assert.deepEqual(shareData({section:'codex',title:'t',text:'a\nb'},'en','UTC',0).items,[])
})
