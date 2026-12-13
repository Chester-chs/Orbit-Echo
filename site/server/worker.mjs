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
 async fetch(request,env){return respond(request,assets,()=>hub(env))}
}
