// One public hostname. The original worker retains the feed, alarm and encrypted subscriptions.
const origin='https://orbit.chqua75.workers.dev'
const publicPaths=new Set(['/','/index.html','/nova.svg','/aurora.svg','/aurora-night.svg','/horizon.webp',
 '/static/pulse.png','/licenses.txt','/echo-license.txt','/glass-license.txt','/lobe-license.txt',
 '/api/feed','/api/codex/feed','/api/codex/forecasts'])
const barkPaths=new Set(['/api/bark','/api/bark/bind','/api/bark/test'])
const blocked=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}})

export default {
 fetch(request,env){
  const url=new URL(request.url)
  if(url.origin!==origin){
   if(url.origin==='http://orbit.chqua75.workers.dev'&&['GET','HEAD'].includes(request.method))
    return Response.redirect(origin+'/',302)
   return blocked(403)
  }
  const bark=barkPaths.has(url.pathname)
  if(!bark&&!publicPaths.has(url.pathname)&&!/^\/assets\/(?:index|engine)-[\w-]+\.(?:js|css)$/.test(url.pathname))return blocked(404)
  if(!['GET','HEAD'].includes(request.method)){
   if(!bark||!['POST','PATCH','DELETE'].includes(request.method))return blocked(405)
   if(request.headers.get('Origin')!==origin)return blocked(403)
  }
  if(url.search&&url.pathname.startsWith('/api/'))return blocked(400)
  const headers=new Headers()
  if(bark)for(const key of ['Content-Type','Origin','CF-Connecting-IP','Cookie']){
   if(request.headers.has(key))headers.set(key,request.headers.get(key))
  }
  // Never copy arbitrary paths, query parameters or authorization headers to the bound worker.
  return env.WEB.fetch(origin+url.pathname,{method:request.method,headers,body:request.body,redirect:'manual'})
 }
}
