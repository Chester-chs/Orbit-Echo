// Adapted from Codex-Echo/src/lib/calendar.mjs (MIT, see /echo-license.txt).
export function dayKey(value,zone='UTC'){
 const date=new Date(value)
 if(!Number.isFinite(date.getTime()))return null
 const fields=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date)
 const {year,month,day}=Object.fromEntries(fields.map(p=>[p.type,p.value]))
 return [year,month,day].join('-')
}
export function moveMonth(month,delta){
 const [y,m]=month.split('-').map(Number)
 return new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7)
}
export function calendar(month,rows){
 const [year,m]=month.split('-').map(Number)
 const first=(new Date(Date.UTC(year,m-1,1)).getUTCDay()+6)%7
 const length=new Date(Date.UTC(year,m,0)).getUTCDate()
 return Array.from({length:Math.max(35, Math.ceil((first+length)/7)*7)},(_,index)=>{
   const d=new Date(Date.UTC(year,m-1,1+index-first)),key=d.toISOString().slice(0,10)
   const items=rows.filter(r=>r.date===key)
   return {key,day:d.getUTCDate(),outside:!key.startsWith(month),items,marks:[...new Set(items.map(e=>e.category==='science'?'science':e.org))]}
 })
}
