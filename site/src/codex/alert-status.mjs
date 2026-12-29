const kinds = {
  test:['测试通知','Test notification'],
  reset:['重置公告','Reset announcement'],
  alert:['重置动态','Reset update'],
  reminder:['临近提醒','Advance reminder'],
  card:['发卡公告','Card announcement']
}
const states = {
  pending:['已排队','Queued'],
  sending:['发送中','Sending'],
  retry:['等待重试','Waiting to retry'],
  sent:['Bark 已接受','Accepted by Bark'],
  unknown:['结果未知','Outcome unknown'],
  failed:['发送失败','Failed'],
  cancelled:['已取消','Cancelled']
}

// Only project known labels and timestamps. The API orders receipts newest first.
export function recentReceipts(rows) {
  if (!Array.isArray(rows)) return []
  return rows.filter(row => typeof row?.kind === 'string' && Object.hasOwn(kinds,row.kind)
    && row.state !== 'baseline').slice(0,5).map(row => {
    let state = typeof row.state === 'string' && Object.hasOwn(states,row.state) ? row.state : 'unknown'
    // Exhausting retries after a timeout still gives no definitive provider result.
    if (state === 'failed' && ['transport_uncertain','response_uncertain'].includes(row.code)) state = 'unknown'
    const at = typeof row.updatedAt === 'string' ? Date.parse(row.updatedAt) : NaN
    return {kind:kinds[row.kind], state, label:states[state], updatedAt:Number.isFinite(at) ? new Date(at).toISOString() : null}
  })
}
