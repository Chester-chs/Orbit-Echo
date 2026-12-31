import {codexData} from './codex.mjs'
import {linkObservations} from './observations.mjs'
const safeHeaders={
 'X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer',
 'Cross-Origin-Resource-Policy':'same-origin',
 'Cross-Origin-Opener-Policy':'same-origin',
 'X-Frame-Options':'DENY',
 'Strict-Transport-Security':'max-age=31536000',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'",
 'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()'
}
const fail=(status,code)=>Response.json({error:code},{status,headers:{...safeHeaders,'Cache-Control':'no-store'}})
export async function respond(request,assets,bind,fetcher=fetch,readHistory){
 const url=new URL(request.url),path=url.pathname
 if(url.hostname==='nova-echo.chqua75.workers.dev'){
  if(!['GET','HEAD'].includes(request.method))return fail(410,'site_moved')
  return new Response(null,{status:302,headers:{...safeHeaders,'Cache-Control':'no-store',Location:'https://orbit-echo.pages.dev/'}})
 }
 if(url.protocol!=='https:'&&!['127.0.0.1','localhost'].includes(url.hostname))return fail(400,'https_required')
 try{
  if(url.search&&path.startsWith('/api/'))return fail(400,'invalid_input')
  if(['/api/bark','/api/bark/bind','/api/bark/test'].includes(path)){
    if(request.method!=='GET'&&request.headers.get('Origin')!==url.origin)return fail(403,'origin_denied')
    const res=await bind().fetch(request)
    const copy=new Response(res.body,res)
    for(const [k,v] of Object.entries(safeHeaders))copy.headers.set(k,v)
    return copy
  }
  if(!['GET','HEAD'].includes(request.method))return fail(405,'method_not_allowed')
  if(path==='/api/codex/feed'||path==='/api/codex/forecasts'){
   const [payload,history]=await Promise.all([
    codexData(path,fetcher),
    path==='/api/codex/feed' && request.method==='GET' && readHistory
     ? Promise.resolve().then(readHistory).catch(()=>null) : null
   ])
   if(history?.observations) {
    payload.observations=linkObservations(history.observations,payload.resets)
    payload.observationsCheckedAt=history.asOf
   }
   return new Response(request.method==='HEAD'?null:JSON.stringify(payload),{headers:{...safeHeaders,'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=30'}})
  }
  if(path==='/api/feed'){
   const feed=await bind().feed()
   return new Response(request.method==='HEAD'?null:JSON.stringify(feed),{headers:{...safeHeaders,'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=20'}})
  }
  const name=path==='/'?'/index.html':path
  if(!Object.hasOwn(assets,name))return fail(404,'not_found')
  const {mime,body,encoded}=assets[name]
  const headers={...safeHeaders,'Content-Type':mime,'Cache-Control':name.startsWith('/assets/')?'public, max-age=31536000, immutable':name==='/index.html'?'no-cache':'public, max-age=3600'}
  return new Response(request.method==='HEAD'?null:encoded?Uint8Array.from(atob(body),c=>c.charCodeAt(0)):body,{headers})
 }catch{return fail(503,'unavailable')}
}
