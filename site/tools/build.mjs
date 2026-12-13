import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs'
import {extname} from 'node:path'
import {build} from 'esbuild'
const assets=Object.create(null)
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.txt':'text/plain; charset=utf-8'}
mkdirSync('build',{recursive:true})
mkdirSync('build/pages',{recursive:true})
writeFileSync('build/pages/_worker.js',readFileSync('server/entry.mjs'))
assets['/static/pulse.png']={mime:'image/png',encoded:true,body:readFileSync('../src/static/pulse.png','base64')}
const contents=p=>readFileSync(p,'utf8')
writeFileSync('dist/licenses.txt',[
 'Orbit Echo / 星轨\n\nBuilt on Nova Echo & Codex Echo · https://github.com/Chester-chs/Orbit-Echo',
 contents('public/echo-license.txt'),'Liquid Glass UI · https://github.com/bilalgursen/liquid-glass',
 contents('public/glass-license.txt'),'Lobe Icons · https://github.com/lobehub/lobe-icons',
 contents('public/lobe-license.txt'),'Vue · https://github.com/vuejs/core',contents('node_modules/vue/LICENSE'),
 'SortableJS · https://github.com/SortableJS/Sortable',contents('node_modules/sortablejs/LICENSE'),
 'Lucide · https://github.com/lucide-icons/lucide',contents('node_modules/@lucide/vue/LICENSE')
].join('\n\n'))
for(const path of readdirSync('dist',{recursive:true,withFileTypes:true})){
 if(!path.isFile())continue
 const ext=extname(path.name),mime=types[ext]
 if(!mime)throw Error('Unknown file extension: '+ext)
 const name=(path.parentPath+'/'+path.name).replace(/\\/g,'/').replace(/^dist/,'')
 if(!/^\/(?:index\.html|(?:nova|aurora|aurora-night)\.svg|horizon\.webp|(?:lobe-license|echo-license|glass-license|licenses)\.txt|assets\/(?:index|engine)-[\w-]+\.(?:css|js))$/.test(name))throw Error('Unapproved asset: '+name)
 const encoded=ext==='.webp'
 assets[name]={mime,encoded,body:readFileSync('dist'+name,encoded?'base64':'utf8')}
}
writeFileSync('build/assets.mjs','export const assets='+JSON.stringify(assets))
await build({entryPoints:['server/worker.mjs'],format:'esm',bundle:true,target:'es2022',platform:'browser',external:['cloudflare:workers'],outfile:'build/worker.js',minify:true,legalComments:'inline'})
console.log('Public build:',Object.keys(assets).length,'assets')
