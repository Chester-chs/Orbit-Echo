import test from 'node:test'
import assert from 'node:assert/strict'
import {claudeGrant, noticeScope, syncClaude} from '../web/benefits.mjs'
import {classifyTiboPost, getResetPlanState} from '../src/lib/reset-plan.mjs'
import {formatBark} from '../web/bark.mjs'
const at=Date.parse('2026-12-27T01:21:52Z')
const post=original=>({id:'2136995950824673692',postedAt:new Date(at).toISOString(),url:'https://x.com/thsottiaux/status/2136995950824673692',original,textStatus:'mirror'})
test('short explicit countdowns use publication time. Missing context, questions and device resets are excluded',()=>{
 for(const s of ['Codex reset in 10min','10 mins until the reset!','10 minutes to reset','Reset: 10m','Global reset in 10 minutes.']){
  assert.equal(classifyTiboPost(post(s))?.scheduledAt,'2026-12-27T01:31:52.000Z',s)
 }
 for(const s of ['Maybe a reset in 10m?','10 min','Device reset in 10 minutes','No reset in 10min','10mins left'])assert.notEqual(classifyTiboPost(post(s))?.kind,'plan',s)
 assert.equal(classifyTiboPost({...post('10 minutes left'),isReply:true,replyingTo:'thsottiaux'},{parent:post('Global reset coming')})?.scheduledAt,'2026-12-27T01:31:52.000Z')
})
test('a separate sentence links tomorrow to the PST deadline without borrowing the previous completion',()=>{
 const item=post('Plus reset got a bit stuck, but done now. Tomorrow there is another one to celebrate the holidays. Lands by 4pm PST.')
 const p=getResetPlanState([item],at+10000)
 assert.equal(p.scheduledAt,'2026-12-28T00:00:00.000Z')
 assert.equal(p.phase,'scheduled')
 assert.ok(p.before||p.approximate)
})
test('Claude grants require explicit receipt language inside the official article',()=>{
 const article=text=>'<article><p>'+text+'</p></article>'
 assert.ok(claudeGrant(article('Eligible plans get one limit reset to use.')))
 for(const s of ['You do not get one limit reset.','Double usage is available.','How to use a limit reset.','Get one limit reset automatically.'])assert.equal(claudeGrant(article(s)),false)
 assert.equal(claudeGrant('You get one limit reset to use.'),false)
 assert.match(formatBark({kind:'reminder',event:{id:'123',scheduledAt:new Date(at).toISOString()}},{language:'zh'}).body,/伦敦.*\n北京/)
})
test('an expired or withdrawn promotion cannot be revived by a separate sentence about the grant',()=>{
 const article=text=>'<article>Eligible plans get one limit reset. '+text+'</article>'
 for(const ended of ['This promotion has ended.','The offer is no longer available.','Resets expire on November 16, 2026 at 11:59 pm PT.','Valid until 2026-12-01.']){
  assert.equal(claudeGrant(article(ended),at),false,ended)
 }
 const deadline=article('These resets expire on December 26, 2026 at 11:59 pm PT.')
 assert.equal(claudeGrant(deadline,Date.parse('2026-12-27T07:58:59Z')),true)
 assert.equal(claudeGrant(deadline,Date.parse('2026-12-27T07:59:00Z')),false)
 assert.equal(claudeGrant(article('These resets expire on January 4, 2027.'),at),true)
})
test('mixed notices describe the grant, while standalone offers do not suggest a global reset',()=>{
 const event={...post('Global reset and banked reset in 2 hours.'),scope:'banked',kind:'tweet',tweetClass:'plan',scheduledAt:new Date(at+7200000).toISOString()}
 assert.equal(noticeScope(event),'mixed')
 assert.match(formatBark({kind:'alert',event},{language:'zh'}).title,/重置与重置卡/)
 assert.match(formatBark({kind:'alert',event},{language:'en'}).title,/reset and banked reset/)
 const pure={...event,original:'Banked reset in 2 hours.'}
 assert.equal(noticeScope(pure),'banked')
 assert.equal(noticeScope({...pure,original:'Banked reset only. This is not a global reset.'}),'banked')
 assert.equal(noticeScope({...pure,original:'Global reset. No banked resets this time.'}),'automatic')
 assert.match(formatBark({kind:'alert',event:pure},{language:'zh'}).title,/重置卡公告/)
})
const grantPage=s=>'<article>Everyone gets one free reset. '+s+'</article>'
test('an ended Claude offer stays silent however its end date is written',()=>{
 const now=Date.parse('2026-12-29T00:00Z')
 for(const s of ['Claim it by 11:59 PM PT on December 26, 2026.','The offer ends at 11:59pm PT on December 26, 2026.','This offer runs December 20 through December 26, 2026.','This offer runs December 20–26, 2026.','Offer ends Sunday, December 26, 2026.','Offer ends on December 26.','Offer ends 26 December 2026.','Claim it by 11:59 p.m. PT on Dec. 26, 2026.','Available from December 20 to December 26, 2026.','Offer ends 12/26/2026.','Offer ends December 28, 2026 at 3:00 pm PT.','Claim it before December 29, 2026.','Resets expire on January 4, 2027. Claim by December 20, 2026.'])assert.equal(claudeGrant(grantPage(s),now),false,s)
 for(const s of ['','Available starting December 20, 2026.','Offer ends January 4.','Offer runs December 20, 2026 through January 4, 2027.','Offer ends December 28, 2026 at 11:59 pm PT.','You have 30 days to use it.','Accounts created before December 18, 2026 are eligible.','Claim it by January 3, 2027.','Resets expire 30 days after you receive them.','Usage resets at the end of each week.'])assert.equal(claudeGrant(grantPage(s),now),true,s||'no date')
})
test('a direct limit reset next to a card reaches both audiences, card descriptions do not',()=>{
 for(const [scope,original] of [['mixed','We reset usage limits and added a banked reset for everyone.'],['mixed','We will reset usage limits by 4pm PST and also give one banked reset.'],['mixed','A usage limit reset and a banked reset are coming.'],['banked','A banked reset lets you reset your usage limits whenever you like.'],['banked','We will not reset usage limits, but everyone gets one banked reset.'],['automatic','We have reset usage limits.']])assert.equal(noticeScope({original,resetType:'automatic'}),scope,original)
})
test('only clauses after tomorrow inherit its day',()=>{
 const plan=original=>classifyTiboPost({id:'1',postedAt:'2026-12-20T18:00:00Z',original})?.scheduledAt
 for(const [target,original] of [['2026-12-22T00:00:00.000Z','Reset is done. Tomorrow there is another one. Reset will land by 4pm PST.'],['2026-12-22T00:00:00.000Z','Reset is done. Tomorrow there is another one. Lands by 4pm PST.'],['2026-12-21T00:00:00.000Z','Reset will land by 4pm PST. Tomorrow there is another one.'],['2026-12-22T00:00:00.000Z','Reset landing by 4pm PST tomorrow.'],['2026-12-22T07:59:00.000Z','Reset landing tomorrow by EOD PST.'],['2026-12-21T07:59:00.000Z','Global reset landing by EOD PST.'],['2026-12-21T00:00:00.000Z','Reset landing today by 4pm PST.']])assert.equal(plan(original),target,original)
})
test('one unavailable article does not hold back another offer',async()=>{
 const NOW=Date.parse('2026-12-29T00:00Z'),saved=[]
 const db={prepare:sql=>({bind:(...args)=>({first:async()=>({value:JSON.stringify({seen:[],items:[]})}),run:async()=>{saved.push(args)}})})}
 const slugs=['11111111-broken-offer','22222222-holiday-resets-offer','33333333-usage-guide']
 const html=body=>new Response(body,{headers:{'content-type':'text/html'}})
 await syncClaude({NOTIFY_DB:db},NOW,async url=>{
  if(url.includes('/collections/'))return html(slugs.map(s=>`<a href="/en/articles/${s}">`).join(''))
  if(url.includes('broken'))return new Response(null,{status:404})
  return html('"datePublished":"2026-12-28T00:00:00Z"'+grantPage('Offer ends January 4.'))
 })
 const value=JSON.parse(saved[0][1])
 assert.deepEqual(value.items.map(x=>x.id),['22222222'])
 assert.deepEqual(value.seen,['22222222'])
})
test('a claim deadline wins over a later use-by date, and midnight is a readable time',()=>{
 const now=Date.parse('2026-12-20T12:00Z')
 for(const s of ['Claim your reset by December 19. You can use it until January 5.','Claim by December 19. Use it by January 5.','Offer ends December 19. Redeemed resets can be used until January 5.','This offer is no longer active.','Offer ends at midnight on December 20.','Offer ends December 20, 2026 at 12:30 pm CET.'])assert.equal(claudeGrant(grantPage(s),now),false,s)
 for(const s of ['Offer ends at midnight on December 26.','The offer is valid until midnight on December 26.','Offer ends December 26 at midnight PT.','Claim it by noon ET on December 21.'])assert.equal(claudeGrant(grantPage(s),now),true,s)
})
test('first-person and full resets next to a card reach both audiences, refusals and card descriptions do not',()=>{
 for(const [scope,original] of [
  ['mixed','I reset usage limits for everyone and granted a banked reset.'],
  ['mixed','Full reset of usage limits, plus a banked reset.'],
  ['mixed','We reset the 5h limits and added a banked reset.'],
  ['banked','We are not doing a global reset, have a banked reset.'],
  ['banked','A banked reset gives you a full reset of your usage limits.'],
 ])assert.equal(noticeScope({original,resetType:'automatic'}),scope,original)
})
test('a completion that teases another reset still counts as completed',()=>{
 const read=original=>classifyTiboPost({id:'1',postedAt:'2026-12-20T18:00:00Z',original})
 for(const s of ['Reset done. Tomorrow we have another one.','Reset is complete. Tomorrow there is another reset.'])assert.equal(read(s)?.kind,'completed',s)
})
test('a named weekday or date moves the target, an uncertain one gives no time',()=>{
 // Sunday 20 December, 10:00 in Los Angeles.
 const plan=original=>classifyTiboPost({id:'1',postedAt:'2026-12-20T18:00:00Z',original})?.scheduledAt
 for(const [target,original] of [
  ['2026-12-22T18:00:00.000Z','We will reset on Tuesday at 10am.'],
  ['2026-12-24T00:00:00.000Z','Reset will land by 4pm PST on Wednesday.'],
  ['2026-12-23T00:00:00.000Z','Reset will land Tuesday by 4pm PST.'],
  ['2026-12-22T18:00:00.000Z','We will reset on Dec 22 at 10am.'],
  ['2026-12-26T07:59:00.000Z','Reset landing by EOD Friday.'],
  ['2026-12-21T00:00:00.000Z','Reset will land by 4pm PST, happy Sunday.'],
  [undefined,'We will reset next Tuesday at 10am.'],
  [undefined,'We will reset on January 20 at 10am.'],
 ])assert.equal(plan(original),target,original)
})
test('failing articles give up their slots, and an undated offer is read again instead of dropped',async()=>{
 const NOW=Date.parse('2026-12-29T00:00Z');let value=JSON.stringify({seen:[],items:[]}),dated=false
 const db={prepare:sql=>({bind:(...args)=>({first:async()=>({value}),run:async()=>{value=args[1]}})})}
 const slugs=['11111111-a-offer','22222222-b-offer','33333333-c-offer','44444444-d-offer','55555555-e-offer']
 const html=body=>new Response(body,{headers:{'content-type':'text/html'}})
 const run=()=>syncClaude({NOTIFY_DB:db},NOW,async url=>{
  if(url.includes('/collections/'))return html(slugs.map(s=>`<a href="/en/articles/${s}">`).join(''))
  if(!url.includes('55555555'))return new Response(null,{status:404})
  return html((dated?'"datePublished":"2026-12-28T00:00:00Z"':'')+grantPage('Offer ends January 4.'))
 })
 await run();await run()
 assert.deepEqual(JSON.parse(value).seen,[])
 dated=true;await run();await run()
 assert.deepEqual(JSON.parse(value).items.map(x=>x.id),['55555555'])
 assert.equal(JSON.parse(value).failed['55555555'],undefined)
})
test('broken markup cannot stall the offer check',()=>{
 const started=performance.now()
 claudeGrant('<article>'+'<'.repeat(200000)+'</article>');claudeGrant('<article '.repeat(20000))
 assert.ok(performance.now()-started<3000)
})
