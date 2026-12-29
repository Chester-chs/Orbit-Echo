import {test} from 'node:test'
import assert from 'node:assert/strict'
import {compareRows,studies,models} from '../src/explore/models.mjs'

test('four matched models, sourced scores and numeric costs',()=>{
 for(const study of studies){
  assert.match(study.url,/^https:\/\/(www\.vals\.ai|arcprize\.org)\//)
  assert.deepEqual(new Set(Object.keys(study.scores)),new Set(models.map(m=>m.id)))
  const rows=compareRows(study)
  assert.ok(rows.every(({score})=>score>=0&&score<=100))
  assert.ok(rows.every((r,i)=>!i||rows[i-1].score>=r.score))
  const sorted=compareRows(study,true)
  if(study.arc) assert.deepEqual(sorted,rows)
  else assert.ok(sorted.every((r,i)=>r.value>0&&(!i||sorted[i-1].value<=r.value)))
 }
})
