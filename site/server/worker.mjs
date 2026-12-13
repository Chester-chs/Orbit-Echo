import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers'
import {assets} from '../build/assets.mjs'
import {init,publish,pulse,readFeed} from './feed.mjs'
import {barkRequest,flushBark} from './bark.mjs'
import {respond} from './router.mjs'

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
 async fetch(request,env){
  // Do not pass a browser Request into the service. Only the two fixed public GETs
  // built in codexData can call this adapter. No admin, subscription or write path.
  return respond(request,assets,()=>hub(env),(url,options)=>{
   if(!['https://pulse-radar-api.chqua75.workers.dev/api/feed','https://pulse-radar-api.chqua75.workers.dev/api/forecasts'].includes(url)||options.method!=='GET')
    throw new Error('Unsupported public data request')
   return env.CODEX_PUBLIC.fetch(url,{method:'GET',headers:{Accept:'application/json'},redirect:'manual',signal:options.signal})
  })
 }
}
