import test from 'node:test'
import assert from 'node:assert/strict'
import {publicSummary} from '../server/public-cache.mjs'
function memory(){
 const rows=new Map()
 return {match:async key=>rows.get(key.url)?.clone(),put:async(key,res)=>{rows.set(key.url,res)}}
}
test('a saved fallback never replaces a live project list',async()=>{
 const cache=memory(),live={snapshot:false,items:[1]},saved={snapshot:true,items:[2]},hour=3600000
 assert.deepEqual(await publicSummary('projects',async()=>saved,3600,null,cache,0),saved)
 assert.deepEqual(await publicSummary('projects',async()=>live,3600,null,cache,2*hour),live)
 assert.deepEqual(await publicSummary('projects',async()=>saved,3600,null,cache,4*hour),live)
 // The kept value waits for the next period instead of retrying on every visit.
 assert.deepEqual(await publicSummary('projects',async()=>{throw Error('no call')},3600,null,cache,4*hour+1000),live)
})
