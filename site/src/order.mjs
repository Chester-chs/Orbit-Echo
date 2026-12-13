// Normalize a per-browser preference, dropping stale names and appending new providers.
export function normalizeOrder(saved,defaults){
 const valid=Array.isArray(saved)?saved.filter(id=>defaults.includes(id)):[]
 return [...new Set([...valid,...defaults])]
}
export function moveProvider(list,id,to){
 const index=list.indexOf(id)
 if(index<0||!Number.isInteger(to)||to<0||to>=list.length||index===to)return list
 const next=list.slice()
 next.splice(index,1);next.splice(to,0,id)
 return next
}
