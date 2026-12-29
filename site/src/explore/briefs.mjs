// Editions follow the release date already stored with each public entry.
// Empty days have no edition, so navigation always lands on real content.
export function editions(items,today){
 const days=new Map()
 for(const item of items){
  if(!/^\d{4}-\d\d-\d\d$/.test(item?.date)||item.date>today)continue
  if(!days.has(item.date))days.set(item.date,[])
  days.get(item.date).push(item)
 }
 return [...days].sort((a,b)=>b[0].localeCompare(a[0])).map(([date,items])=>({date,items}))
}
// `picked` is empty while the reader follows the latest edition. A picked day can
// disappear after a time-zone change, then the nearest earlier edition is used.
export function openEdition(list,picked,today){
 let index=picked?list.findIndex(e=>e.date<=picked):0
 if(index<0)index=list.length-1
 const current=list[index]
 return {index,date:current?.date||'',items:current?.items||[],latest:index<=0,today:!!current&&current.date===today,
  newer:list[index-1]?.date||'',older:list[index+1]?.date||''}
}
