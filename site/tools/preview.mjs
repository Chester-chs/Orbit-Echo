import {createServer} from 'node:http'
import {assets} from '../build/assets.mjs'
import {respond} from '../server/router.mjs'
import {archive} from '../src/archive.mjs'
const preview={feed:()=>({items:archive,local:true}),fetch:()=>Response.json({bound:false,local:true})}
export const previewServer=createServer(async(req,res)=>{
 const request=new Request('http://127.0.0.1:'+previewServer.address().port+req.url,{method:req.method,headers:req.headers})
 const r=await respond(request,assets,()=>preview)
 res.writeHead(r.status,Object.fromEntries(r.headers))
 res.end(Buffer.from(await r.arrayBuffer()))
}).listen(Number(process.env.NOVA_PREVIEW_PORT||4177),'127.0.0.1',()=>console.log('http://127.0.0.1:'+previewServer.address().port))
