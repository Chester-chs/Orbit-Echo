import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers'
import {assets} from '../build/assets.mjs'
import {init,publish,pulse,readFeed} from './feed.mjs'
import {barkRequest,flushBark} from './bark.mjs'
import {respond} from './router.mjs'
import {getServices,getProjects} from './explore.mjs'
import {getObservations} from './observations.mjs'
import {publicSummary} from './public-cache.mjs'

const hub=env=>env.HUB.get(env.HUB.idFromName('nova-v1'))
export class ReleaseHub extends DurableObject {
 constructor(ctx,env){super(ctx,env);init(ctx.storage)}
 fetch(request){return barkRequest(request,this.ctx.storage,this.env)}
 feed(){return readFeed(this.ctx.storage)}
 publish(input){return publish(this.ctx.storage,input)}
 heartbeat(partial){return pulse(this.ctx.storage,partial)}
 alarm(){return flushBark(this.ctx.storage,this.env)}
}

// No public HTTP route for ingestion. Only the private scheduled collector is bound to this named service.
export class Ingest extends WorkerEntrypoint {
 async publish(input){return await hub(this.env).publish(input)}
 async heartbeat(partial){return await hub(this.env).heartbeat(partial===true)}
}
export default {
 async fetch(request,env,ctx){
  // Do not pass a browser Request into the service. Only the two fixed public GETs
  // built in codexData can call this adapter. No admin, subscription or write path.
  const service=()=>hub(env)
  const shared=(key,fn,ttl)=>publicSummary(key,fn,ttl,ctx).catch(()=>null)
  const browse=()=>({feed:async()=>{
   const [feed,services,projects]=await Promise.all([service().feed(),shared('services',getServices,240),shared('projects',getProjects,3600)])
   return {...feed,services,projects}
  }})
  return respond(request,assets,new URL(request.url).pathname==='/api/feed'?browse:service,(url,options)=>{
   if(!['https://pulse-radar-api.chqua75.workers.dev/api/feed','https://pulse-radar-api.chqua75.workers.dev/api/forecasts'].includes(url)||options.method!=='GET')
    throw new Error('Unsupported public data request')
   return env.CODEX_PUBLIC.fetch(url,{method:'GET',headers:{Accept:'application/json'},redirect:'manual',signal:options.signal})
  },()=>shared('observations-v2',getObservations,60))
 }
}
