import test from 'node:test'
import assert from 'node:assert/strict'
import {editions,openEdition} from '../src/explore/briefs.mjs'
const item=(date,id)=>({date,id})
const items=[item('2026-12-30','future'),item('2026-12-21','c'),item('2026-12-25','a'),item('2026-12-25','b'),item('bad','x'),item('2026-12-18','d')]
test('editions skip empty and future days and keep every entry of a day',()=>{
 const list=editions(items,'2026-12-29')
 assert.deepEqual(list.map(e=>[e.date,e.items.length]),[['2026-12-25',2],['2026-12-21',1],['2026-12-18',1]])
})
test('the latest edition is followed and labelled when today is empty',()=>{
 const list=editions(items,'2026-12-29'),e=openEdition(list,'','2026-12-29')
 assert.equal(e.date,'2026-12-25');assert.equal(e.latest,true);assert.equal(e.today,false)
 assert.equal(e.newer,'');assert.equal(e.older,'2026-12-21')
 assert.equal(openEdition(editions(items,'2026-12-30'),'','2026-12-30').today,true)
})
test('previous and next stop at both ends',()=>{
 const list=editions(items,'2026-12-29')
 const middle=openEdition(list,'2026-12-21','2026-12-29')
 assert.deepEqual([middle.newer,middle.older,middle.latest],['2026-12-25','2026-12-18',false])
 assert.equal(openEdition(list,'2026-12-18','2026-12-29').older,'')
 // A date without an edition opens the nearest earlier one, or the oldest.
 assert.equal(openEdition(list,'2026-12-23','2026-12-29').date,'2026-12-21')
 assert.equal(openEdition(list,'2026-01-01','2026-12-29').date,'2026-12-18')
 assert.deepEqual(openEdition([],'','2026-12-29').items,[])
})
