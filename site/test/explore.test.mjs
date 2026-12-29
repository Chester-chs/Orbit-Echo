import test from 'node:test'
import assert from 'node:assert/strict'
import {getServices,getProjects} from '../server/explore.mjs'
const now=Date.parse('2026-12-28T08:00:00Z')
const html=s=>new Response(s,{headers:{'Content-Type':'text/html; charset=utf-8'}})
test('read only official current states, keep Codex and Workspace scoped',async()=>{
 const calls=[]
 const result=await getServices(async (url,options)=>{
  calls.push(new URL(url).host)
  assert.equal(options.method,'GET')
  assert.equal(options.redirect,'manual')
  if(url.includes('openai'))return Response.json({status:{indicator:'minor'},components:[{name:'CLI',status:'major_outage'}]})
  if(url.includes('claude'))return Response.json({status:{indicator:'none'}})
  if(url.includes('google'))return html('<div>Gemini</div><svg aria-label="Available status"></svg><div class="status-container end-marker"><svg aria-label="Disruption status"></svg></div></tr>')
  return html('<title>DeepSeek Status</title><script>Everything is running smoothly</script>')
 },now)
 assert.deepEqual(calls,['status.openai.com','status.claude.com','www.google.com','status.deepseek.com'])
 assert.deepEqual(result.items.map(s=>s.status),['degraded','major','operational','degraded','unknown'])
})
test('invalid data, redirects and oversized bodies do not imply availability',async()=>{
 const responses=[Response.json({status:{indicator:'none'}},{headers:{'content-length':'900000'}}),Response.redirect('https://example.com/'),html('x'.repeat(400000)),new Response('fail',{status:500})]
 const result=await getServices(async()=>responses.shift(),now)
 assert.ok(result.items.every(s=>s.status==='unknown'))
 const seed=await getProjects(async()=>{throw Error('offline')},now)
 assert.equal(seed.snapshot,true)
 assert.equal(seed.since,'2026-11-28')
 assert.equal(seed.items.length,3)
 assert.ok(Date.parse(seed.asOf)<now)
})
test('rank public AI repositories by total stars across thirty UTC dates, never forward repository URLs',async()=>{
 const repo={private:false,archived:false,fork:false,topics:['ai'],created_at:'2026-11-29T00:00:00Z',full_name:'foo/bar',html_url:'https://example.com/',stargazers_count:10}
 const p=await getProjects(async()=>Response.json({incomplete_results:false,items:[repo,{...repo,full_name:'x/..'},{...repo,full_name:'x/y',fork:true},{...repo,full_name:'b/c',stargazers_count:99}]}),now)
 assert.equal(p.snapshot,false)
 assert.equal(p.since,'2026-11-29')
 assert.deepEqual(p.items.map(x=>x.url),['https://github.com/b/c','https://github.com/foo/bar'])
})
test('every project has a short introduction in both languages, without markup or invented Chinese',async()=>{
 const repo=(full_name,description)=>({private:false,archived:false,fork:false,topics:['ai'],created_at:'2026-12-01T00:00:00Z',full_name,description,stargazers_count:5})
 const hosts=[]
 const fetcher=async url=>{
  hosts.push(new URL(url).host)
  if(url.includes('translate.googleapis.com')){
   const q=new URL(url).searchParams.get('q')
   if(q.includes('broken'))return new Response('no',{status:500})
   return Response.json([[['<b>本地</b>工具。第二句话很长'+'长'.repeat(90)]]])
  }
  return Response.json({incomplete_results:false,items:[repo('mrnote-ai/MRNote','x'),repo('a/tool','tool — a local tool'),repo('a/cn','中文说明。Second'),repo('a/broken','broken text'),repo('a/none',null)]})
 }
 const p=await getProjects(fetcher,now),of=name=>p.items.find(x=>x.name===name).intro
 assert.match(of('mrnote-ai/MRNote').zh,/AI 工作台/)
 assert.equal(of('a/tool').en,'A local tool')
 assert.equal(of('a/tool').zh,'b 本地 /b 工具。')
 assert.equal(of('a/cn').en,'Description available in Chinese on GitHub.')
 assert.match(of('a/cn').zh,/^中文说明。/)
 assert.match(of('a/broken').zh,/暂无中文简介/);assert.equal(of('a/broken').en,'broken text')
 assert.match(of('a/none').zh,/暂无中文简介/);assert.equal(of('a/none').en,'')
 assert.deepEqual([...new Set(hosts)],['api.github.com','translate.googleapis.com'])
})
