// Read only public English support announcements. Never follow user input or redirects.
const help='https://support.claude.com/en/';
const catalog='benefits:claude:v1';
const grant=/\b(?:get|gets|receive|receives|include[s]?|grant(?:ed|ing)?|giving|given|have|adds?|giving you)\b[^.!?]{0,95}?\b(?:one|1|a|an|extra|free|additional|bonus|complimentary|two|2)\s+(?:(?:extra|free|additional|bonus|complimentary|one.time|weekly|usage|limit|five.hour|fable)\s+){0,4}resets?\b/i;
const day=86400000;
// Official offers use English dates, before or after an optional clock time.
const months='jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const clockText='(?:at\\s+)?(\\d{1,2})(?::(\\d\\d))?(?::(\\d\\d))?\\s*(am|pm)?(?:\\s*(PT|PST|PDT|Pacific(?:\\s+time)?|ET|EST|EDT|Eastern(?:\\s+time)?|CT|CST|CDT|Central(?:\\s+time)?|MT|MST|MDT|Mountain(?:\\s+time)?|BST|CEST|CET|GMT|UTC|Z)\\b)?';
const dateText='(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?,?\\s+)?(?:(20\\d\\d)-(\\d\\d)-(\\d\\d)|('+months+')\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(20\\d\\d))?|(\\d{1,2})(?:st|nd|rd|th)?\\s+('+months+')\\b\\.?(?:,?\\s+(20\\d\\d))?)';
const moment=new RegExp('^\\s*(?:(?:on|at|by|the|end of(?: the)?(?: day)?)\\s+)*(?:'+clockText+'\\s*,?\\s*(?:on\\s+)?)?'+dateText+'(?:\\s*,?\\s*(?:by\\s+)?'+clockText+')?','i');
const hasDate=new RegExp('\\b(?:'+months+')\\.?\\s+\\d|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:'+months+')\\b|\\b20\\d\\d-\\d\\d|\\b\\d{1,2}/\\d{1,2}\\b','i');
const monthIndex=name=>['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(name.slice(0,3).toLowerCase());
const zoneHours={PST:8,PDT:7,MST:7,MDT:6,CST:6,CDT:5,EST:5,EDT:4,BST:-1,CET:-1,CEST:-2};
function offsetHours(name,date){
 const zone=(name||'').toUpperCase();
 if(zoneHours[zone])return zoneHours[zone];
 const place=/^(?:PT|PACIFIC)/.test(zone)?'America/Los_Angeles':/^(?:ET|EASTERN)/.test(zone)?'America/New_York':/^(?:CT|CENTRAL)/.test(zone)?'America/Chicago':/^(?:MT|MOUNTAIN)/.test(zone)?'America/Denver':null;
 return place?12-Number(new Intl.DateTimeFormat('en-GB',{timeZone:place,hour:'2-digit',hourCycle:'h23'}).format(date+12*3600000)):0;
}
// Reads one end point. A date without a year is the one closest to now.
function readMoment(text,now,exclusive){
 const m=text.match(moment);if(!m)return null;
 // A bare number before the month is only a time when it has minutes or am/pm.
 const early=m[1]&&(m[2]||m[4]),late=m[15]&&(m[16]||m[18]);
 if(m[1]&&!early)return null;
 const month=m[6]?Number(m[7])-1:monthIndex(m[9]||m[13]),date=Number(m[8]||m[10]||m[12]);
 const make=year=>{const t=Date.UTC(year,month,date);return new Date(t).getUTCDate()===date&&new Date(t).getUTCMonth()===month?t:NaN;};
 let start;const year=Number(m[6]||m[11]||m[14]);
 if(year)start=make(year);
 else{const y=new Date(now).getUTCFullYear();start=[y-1,y,y+1].map(make).filter(Number.isFinite).sort((a,b)=>Math.abs(a-now)-Math.abs(b-now))[0];}
 if(!Number.isFinite(start))return null;
 const [hh,mm,ss,half,zone]=early?m.slice(1,6):late?m.slice(15,20):[];
 const length=late?m[0].length:m[0].slice(0,m[0].length-(m[15]?m[0].length-m[0].lastIndexOf(m[15]):0)).length;
 if(hh===undefined)return {at:start+(exclusive?0:day),length};
 const hour=half?Number(hh)%12+(/pm/i.test(half)?12:0):Number(hh);
 return {at:start+(hour*3600+Number(mm||0)*60+Number(ss||0))*1000+offsetHours(zone,start)*3600000,length};
}
// The claim window and the lifetime of a granted reset are separate; the first to close ends the offer.
// Returns null without an end date, and -Infinity when an end date is stated but cannot be read.
function expiry(text,now) {
 const windows=[],lifetimes=[];let unread=false;
 // "Midnight on December 26" is read as the start of that day, the earlier of its two meanings.
 const clean=text.replace(/\b(?:12(?::00)?\s*)?midnight\b/gi,'12:00 am').replace(/\b(?:12(?::00)?\s*)?noon\b/gi,'12:00 pm').replace(/\b([ap])\.\s?m\b\.?/gi,'$1m').replace(/\b(P|E)\.T\b\.?/g,'$1T').replace(/\b(jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.(?=\s+\d)/gi,'$1');
 for(const sentence of clean.split(/(?<=[.!?])\s+(?=[A-Z])/)){
  // "Runs December 20-26, 2026" has no word before its last day.
  const span=/\b(?:runs?|running|valid|available|offer|promotion)\b/i.test(sentence)&&sentence.match(new RegExp('\\b('+months+')\\s+\\d{1,2}\\s?[-–—]\\s?(\\d{1,2})\\b(?:,?\\s+(20\\d\\d))?','i'));
  if(span){const last=readMoment(span[1]+' '+span[2]+(span[3]?', '+span[3]:''),now);if(last)windows.push(last.at);else unread=true;}
  for(const m of sentence.matchAll(/\b(expir(?:es?|ing|ation date is)|end(?:s|ing)?|deadline(?: is)?|last day(?: is)?)\b(?!\s+of\b)|\b(valid|available|open|runs?|running|claim(?:ed)?|redeem(?:ed)?|use(?:d)?|offer|promotion|from|between)\b[^.!?]{0,90}?\s(until|through|till|thru|to|by|before|and|[-–—])(?=\s)/gi)){
   const rest=sentence.slice(m.index+m[0].length),near=rest.slice(0,45);
   // "to use", "by plan" and similar wording carry no date.
   let point=readMoment(rest,now,/^before$/i.test(m[3]||''));
   if(!point){
    if(m[1]?hasDate.test(near):hasDate.test(near.slice(0,30))&&!/^\s*(?:accounts?|users?|plans?)\b/i.test(near))unread=true;
    continue;
   }
   for(;;){
    const link=rest.slice(point.length).match(/^\s*(?:through|until|till|thru|to|[-–—])\s*/i);
    if(!link)break;
    const from=point.length+link[0].length;
    // "December 20-26, 2026" repeats only the day number.
    const tail=rest.slice(from),short=tail.match(/^(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?::|am|pm))(?:,?\s+(20\d\d))?/i),month=rest.match(new RegExp('\\b('+months+')\\b','i'))?.[1];
    const next=readMoment(tail,now)||(short&&month?readMoment(month+' '+short[1]+(short[2]?', '+short[2]:''),now):null);
    if(!next){unread=true;break;}
    point={at:next.at,length:from+Math.min(next.length,tail.length)};
   }
   (/^(?:expir|valid)|\bused?\b/i.test(m[0])?lifetimes:windows).push(point.at);
  }
 }
 const ends=[windows,lifetimes].filter(d=>d.length).map(d=>Math.max(...d));
 return unread?-Infinity:ends.length?Math.min(...ends):null;
}
function claudeOffer(html,now) {
 const article=html.match(/<article\b[^<>]*>([\s\S]*?)<\/article>/i)?.[1]||'';
 const text=article.replace(/<[^<>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/\s+/g,' ');
 if(/\b(?:offers?|promotions?|giveaways?|resets?) (?:has |have |is |are |already |now )*(?:ended|expired|over|closed|no longer (?:available|active|running|valid|offered))\b/i.test(text))return null;
 const granted=(text.match(/[^.!?]+[.!?]?/g)||[]).some(s=>grant.test(s)&&!/[?]|\b(?:no|won.t|not|don.t|can.t|expired|ended|automatic(?:ally)?|previously|might|(?:if you|may) (?:get|receive))\b/i.test(s));
 if(!granted)return null;
 const expiresAt=expiry(text,now);
 return expiresAt!==null&&expiresAt<=now?null:{expiresAt};
}
export const claudeGrant=(html,now=Date.now())=>!!claudeOffer(html,now);
function liveOffer(e,now){
 const sourceAt=e.sourceAt??e.seenAt;
 return Number.isFinite(sourceAt)&&Number.isFinite(e.seenAt)&&sourceAt<=e.seenAt&&e.seenAt<=now&&now-e.seenAt<day&&now-sourceAt<7*day&&(e.expiresAt==null||now<e.expiresAt);
}
async function read(url,fetcher){
 const res=await fetcher(url,{headers:{Accept:'text/html','Accept-Language':'en'},redirect:'manual',signal:AbortSignal.timeout(6000)});
 if(!res.ok||!res.body||!res.headers.get('content-type')?.includes('text/html'))throw Error('Unavailable');
 const reader=res.body.getReader(),decoder=new TextDecoder();let html='',n=0;
 for(;;){
  const {value,done}=await reader.read();if(done)break;
  if((n+=value.byteLength)>650000){await reader.cancel();throw Error('Oversize');}
  html+=decoder.decode(value,{stream:true});
 }
 return html+decoder.decode();
}
export async function syncClaude(env,now,fetcher=fetch){
 const db=env.NOTIFY_DB;
 if(!db)return;
 const html=await read(help+'collections/18031876-usage-and-limits',fetcher);
 const slugs=[...new Set([...html.matchAll(/\/en\/articles\/(\d{6,12}-[a-z0-9-]{3,145})(?=["'?#\\])/g)].map(m=>m[1]))];
 if(slugs.length<3)throw Error('Collection unavailable');
 const prev=JSON.parse((await db.prepare('SELECT value FROM bark_meta WHERE name=?').bind(catalog).first())?.value||'null');
 const seen=new Set(prev?.seen||[]),items=(prev?.items||[]).filter(e=>liveOffer(e,now));
 // Articles that failed before wait behind the others, so they cannot use up every slot.
 const failed={...prev?.failed},retry=id=>{failed[id]=Math.min((failed[id]||0)+1,99);};
 // Seed without replay. Only newly listed promotion pages with explicit grants qualify.
 for(const slug of slugs.filter(x=>!seen.has(x.split('-')[0])&&/(promotion|offers?|bonus|resets?|holiday|giveaway|gift)/.test(x)).sort((a,b)=>(failed[a.split('-')[0]]||0)-(failed[b.split('-')[0]]||0)).slice(0,4)){
  const id=slug.split('-')[0];
  if(seen.has(id))continue;
  if(prev && !['19096155','17506494','17007452'].includes(id)){
   // One unavailable article must not hold back the others. It is retried next time.
   let page;try{page=await read(help+'articles/'+slug,fetcher);}catch{retry(id);continue;}
   const sourceAt=Date.parse(page.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1]??page.match(/"lastUpdatedDate"\s*:\s*"([^"]+)"/)?.[1]);
   // Without a usable date an old offer could pass as new, so it is read again later.
   if(!(sourceAt<=now)){retry(id);continue;}
   const offer=claudeOffer(page,now);
   if(offer&&now-sourceAt<7*day)items.unshift({id,url:help+'articles/'+slug,sourceAt,seenAt:now,...offer});
  }
  seen.add(id);delete failed[id];
 }
 for(const id of Object.keys(failed))if(!slugs.some(x=>x.startsWith(id+'-')))delete failed[id];
 if(!prev)for(const slug of slugs)seen.add(slug.split('-')[0]);
 await db.prepare("INSERT INTO bark_meta(name,value) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value WHERE value!=excluded.value").bind(catalog,JSON.stringify({seen:[...seen].slice(-500),items:items.slice(0,12),...(Object.keys(failed).length?{failed}:{})})).run();
}
// Both discovery paths and the final permission check must agree. A mixed
// announcement is one event, eligible through either of its two subscriptions.
export function noticeScope(e){
 const types=Array.isArray(e.resetTypes)?e.resetTypes:[],text=typeof e.original==='string'?e.original:'';
 if(types.includes('automatic')&&types.includes('banked'))return 'mixed';
 // A denied second benefit must not expand the audience of the first one.
 const positive=text.replace(/\b(?:not|no|without|neither|isn['’]t|don['’]t|aren['’]t|won['’]t) (?:(?:do|doing|have|having|get|getting|plan|planning|be|include|including) )?(?:a |an |the |any |another )?(?:global|automatic|banked) resets?\b|(?:不是|没有|不含)(?:全局重置|重置[券卡])/gi,'');
 const banked=/\bbanked resets?\b|\breset credits?\b|重置[券卡]/i.test(positive);
 // "We reset usage limits" is a direct reset, unlike a sentence about what a card can do.
 const limits='(?:(?:all|the|your|everyone[\'’]s|codex|usage|rate|weekly|5h|(?:5|five)[- ]hours?)\\s+){0,4}(?:limits|quotas?)';
 const direct=new RegExp('\\b(?:we|i)(?:[\'’](?:ve|re|ll|m)| have| are| am| will)?(?: also| just| now| all| again)* reset(?:t?ing)? '+limits+'\\b|(?:^|[.!\\n]\\s*|\\b(?:did|doing|shipped|shipping|pushed) a )(?:full|complete) reset of '+limits+'\\b|\\b(?:usage|rate|codex) limits (?:have been|were|are being|will be) reset\\b|\\b(?:usage|rate)[- ]limits? resets? (?:and|plus|&) (?:a |one |1 )?banked\\b|\\bbanked resets? (?:and|plus|&) (?:a |one |another )?(?:full )?(?:usage|rate)[- ]limits? reset\\b','i').test(positive);
 const global=direct||/\b(?:global|automatic) (?:(?:and|plus|&|\+) banked )?(?:usage )?resets?\b|全局重置/i.test(positive);
 if(global&&banked)return 'mixed';
 if(global&&positive!==text)return 'automatic';
 return banked||e.scope==='banked'||e.resetType==='banked'||types.includes('banked')?'banked':'automatic';
}
export const isCard=e=>(e.noticeScope??noticeScope(e))==='banked';
export const cardFlags="(SELECT value FROM bark_meta WHERE name='card-prefs:'||s.device_hash)";
export const cardName='card-prefs:';
export const cardOptIn=(type,at)=>"CAST(json_extract("+cardFlags+",'$."+type+"') AS INTEGER) BETWEEN 1 AND "+at;
export function codexOptIn(alias){
 const scope=`json_extract(${alias}.value,'$.event.noticeScope')`;
 const optedIn=`((${scope}!='banked' AND s.reset_alerts=1) OR (${scope}!='automatic' AND ${cardOptIn('codexCards',`json_extract(${alias}.value,'$.posted')`)}))`;
 // Old workers used alert:tweet:<id>:commitment for the same grant.
 return `${optedIn} AND (${scope}='automatic' OR json_extract(${alias}.value,'$.event.scheduledAt') IS NOT NULL OR NOT EXISTS(
  SELECT 1 FROM bark_events old WHERE old.recipient=s.device_hash AND old.event_key='alert:tweet:'||json_extract(${alias}.value,'$.event.id')||':commitment'
 ))`;
}
export function options(p,old,now){
 const value={};
 for(const k of ['codexCards','claudeCards']){
  if(p[k]===true||p[k]===undefined&&old[k])value[k]=old[k]||now;
 }
 if(p.leadMinutes!==undefined||old.leadMinutes!==undefined)value.leadMinutes=p.leadMinutes??old.leadMinutes;
 return value;
}
export function preferenceStatement(db,id,hash,p,now,version){
 // A failed optimistic write must never change card preferences.
 return db.prepare("INSERT INTO bark_meta(name,value) SELECT ?,? WHERE changes()>0 AND EXISTS(SELECT 1 FROM bark_subscriptions WHERE device_hash=? AND token_hash=? AND revision=? AND updated=?) ON CONFLICT(name) DO UPDATE SET value=excluded.value")
  .bind(cardName+id,JSON.stringify(p),id,hash,version,now);
}
export function parseOptions(raw){try{return JSON.parse(raw||'{}')||{}}catch{return {}}}
export function allowed(row,time){
 const e=row.event,opts=parseOptions(row.cardOptions);
 if(row.kind==='card')return liveOffer(e,time)&&opts.claudeCards>0&&opts.claudeCards<=(e.sourceAt??e.seenAt);
 const scope=e.noticeScope??noticeScope(e);
 return scope!=='banked'&&!!row.reset_alerts||scope!=='automatic'&&opts.codexCards>0&&opts.codexCards<=Date.parse(e.postedAt||e.sourceAt);
}
// Countdown posts round to whole minutes, so nearby targets describe the same reset.
export const sameTarget=(a,b)=>`ABS(julianday(${a})-julianday(${b}))*86400000<300000`;
export async function scheduleExtras(db,state,plan,now){
 const cards=state.claudeCards?.filter(e=>liveOffer(e,now))||[];
 if(cards.length)await db.prepare("INSERT OR IGNORE INTO bark_events(recipient,event_key,kind,payload,state,available,created,updated) SELECT s.device_hash,'claude-card:'||json_extract(p.value,'$.id'),'card',p.value,'pending',?,?,? FROM bark_subscriptions s JOIN json_each(?) p WHERE "+cardOptIn('claudeCards',"COALESCE(json_extract(p.value,'$.sourceAt'),json_extract(p.value,'$.seenAt'))"))
  .bind(now,now,now,JSON.stringify(cards)).run();
 if(!plan||plan.phase!=='scheduled'||isCard(plan.record))return;
 const target=Date.parse(plan.scheduledAt);
 if(target<=now||target-now>3600000)return;
 const data={id:plan.record.id,scheduledAt:plan.scheduledAt,before:plan.before,approximate:plan.approximate};
 // A plan delivered inside the selected window already acts as its own reminder.
 await db.prepare("INSERT OR IGNORE INTO bark_events(recipient,event_key,kind,payload,state,available,created,updated) "+
 "SELECT s.device_hash,?,'reminder',?,'pending',?,?,? FROM bark_subscriptions s "+
 "WHERE s.reset_alerts=1 AND (? - ?) BETWEEN 1 AND 60000*COALESCE(json_extract("+cardFlags+",'$.leadMinutes'),10) "+
 "AND NOT EXISTS(SELECT 1 FROM bark_events r WHERE r.recipient=s.device_hash AND r.kind='reminder' AND r.state IN ('sent','sending','unknown') AND "+sameTarget("json_extract(r.payload,'$.scheduledAt')",'?')+") "+
 "AND NOT EXISTS(SELECT 1 FROM bark_events e WHERE e.recipient=s.device_hash AND e.kind IN ('reset','alert') AND "+sameTarget("json_extract(e.payload,'$.scheduledAt')",'?')+" "+
 "AND COALESCE(json_extract(e.payload,'$.noticeScope'),json_extract(e.payload,'$.scope'),json_extract(e.payload,'$.resetType'),'')!='banked' "+
 "AND (e.state IN ('pending','sending','retry','unknown') OR (e.state='sent' AND e.updated>=? - 60000*COALESCE(json_extract("+cardFlags+",'$.leadMinutes'),10)-60000)))")
 .bind('reminder:'+plan.scheduledAt,JSON.stringify(data),now,now,now,target,now,plan.scheduledAt,plan.scheduledAt,target).run();
}
export function due(row,plan,now){
 const remaining=Date.parse(row.event.scheduledAt)-now;
 return !!row.reset_alerts&&plan?.phase==='scheduled'&&plan.scheduledAt===row.event.scheduledAt&&plan.record.id===row.event.id&&remaining>0&&remaining<=(parseOptions(row.cardOptions).leadMinutes??10)*60000;
}
