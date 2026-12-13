import {defineConfig} from 'vite'
import vue from '@vitejs/plugin-vue'
import {fileURLToPath} from 'node:url'
import {codexData} from './server/codex.mjs'
const resolve=path=>fileURLToPath(new URL(path,import.meta.url))
export default defineConfig({
 plugins:[vue(),{name:'codex-public-data',configureServer(server){
   server.middlewares.use(async(req,res,next)=>{
     if(!['/api/codex/feed','/api/codex/forecasts'].includes(req.url)||req.method!=='GET')return next()
     try{
       const data=await codexData(req.url)
       res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(data))
     }catch{res.writeHead(503);res.end()}
   })
 }}],
 server:{fs:{allow:[resolve('./'),resolve('../src/lib/')] }},
 build:{assetsInlineLimit:5000,target:'es2022',sourcemap:false}
})
