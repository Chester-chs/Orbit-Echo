import assert from 'node:assert/strict'
import test from 'node:test'
import {recentReceipts} from '../src/codex/alert-status.mjs'

const updatedAt = '2026-12-01T11:30:00.000Z'
const receipt = (state,kind='test') => ({kind,state,updatedAt})

test('only current alert kinds are shown, in server order, with at most five rows', () => {
  const rows = ['forecast','reminder','card','unknown','reset','alert','test','test'].map(kind => receipt('pending',kind))
  rows.unshift(receipt('baseline'))
  assert.deepEqual(recentReceipts(rows).map(row => row.kind[0]), ['临近提醒','发卡公告','重置公告','重置动态','测试通知'])
  assert.deepEqual(recentReceipts([receipt('sent','forecast')]), [])
})

test('Bark acceptance is distinct from the queue, retries, errors and uncertain results', () => {
  const rows = ['pending','sending','retry','sent','unknown','failed','cancelled'].map(state => recentReceipts([receipt(state)])[0])
  assert.deepEqual(rows.map(row => row.label[0]), ['已排队','发送中','等待重试','Bark 已接受','结果未知','发送失败','已取消'])
  assert.deepEqual(rows.map(row => row.label[1]), ['Queued','Sending','Waiting to retry','Accepted by Bark','Outcome unknown','Failed','Cancelled'])
  for (const code of ['transport_uncertain','response_uncertain']) {
    assert.equal(recentReceipts([{...receipt('failed'),code}])[0].state,'unknown')
  }
  assert.equal(recentReceipts([{...receipt('failed'),code:'provider_403'}])[0].state,'failed')
})

test('malformed or unexpected data cannot introduce raw text or a success state', () => {
  assert.deepEqual(recentReceipts(null),[])
  assert.deepEqual(recentReceipts([null,{},receipt('sent','constructor')]),[])
  const [row] = recentReceipts([{...receipt('toString'),code:'synthetic-raw-value',extra:'unused'}])
  assert.deepEqual(row,{kind:['测试通知','Test notification'],state:'unknown',label:['结果未知','Outcome unknown'],updatedAt})
  assert.equal(recentReceipts([{...receipt('unknown'),updatedAt:'invalid'}])[0].updatedAt,null)
})
