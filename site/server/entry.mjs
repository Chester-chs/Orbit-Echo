// One public hostname. The original worker retains the feed, alarm and encrypted subscriptions.
const origin='https://orbit-echo.pages.dev'
const publicPaths=new Set(['/','/index.html','/nova.svg','/aurora.svg','/aurora-night.svg','/horizon.webp',
 '/static/pulse.png','/licenses.txt','/echo-license.txt','/glass-license.txt','/lobe-license.txt',
 '/api/feed','/api/codex/feed','/api/codex/forecasts'])
const barkPaths=new Set(['/api/bark','/api/bark/bind','/api/bark/test'])
const codexAlerts='/api/bark/subscription'
const blocked=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}})

function manageCodex(request,env,path){
 const {method}=request
 if(path===codexAlerts?!['GET','POST','PATCH','DELETE'].includes(method):method!=='POST')return blocked(405)
 const from=request.headers.get('Origin')
 if(from!==origin&&(from||method!=='GET'))return blocked(403)
 const headers=new Headers({Origin:origin})
 for(const name of ['Authorization','Content-Type','CF-Connecting-IP']){
  if(request.headers.has(name))headers.set(name,request.headers.get(name))
 }
 // The service binding selects the destination. Never forward AI cookies or redirect a request.
 return env.CODEX.fetch(origin+path,{method,headers,body:request.body,redirect:'manual'})
}

export default {
 fetch(request,env){
  const url=new URL(request.url)
  if(url.origin!==origin){
   if(url.origin==='http://orbit-echo.pages.dev'&&['GET','HEAD'].includes(request.method))
    return Response.redirect(origin+'/',302)
   return blocked(403)
  }
  if(url.search&&url.pathname.startsWith('/api/'))return blocked(400)
  if(url.pathname===codexAlerts||url.pathname===codexAlerts+'/test')return manageCodex(request,env,url.pathname)
  const bark=barkPaths.has(url.pathname)
  if(!bark&&!publicPaths.has(url.pathname)&&!/^\/assets\/(?:index|engine)-[\w-]+\.(?:js|css)$/.test(url.pathname))return blocked(404)
  if(!['GET','HEAD'].includes(request.method)){
   if(!bark||!['POST','PATCH','DELETE'].includes(request.method))return blocked(405)
   if(request.headers.get('Origin')!==origin)return blocked(403)
  }
  const headers=new Headers()
  if(bark)for(const key of ['Content-Type','Origin','CF-Connecting-IP','Cookie']){
   if(request.headers.has(key))headers.set(key,request.headers.get(key))
  }
  // Never copy arbitrary paths, query parameters or authorization headers to the bound worker.
  return env.WEB.fetch(origin+url.pathname,{method:request.method,headers,body:request.body,redirect:'manual'})
 }
}
