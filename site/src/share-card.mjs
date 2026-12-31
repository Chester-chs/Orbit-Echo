import {home, codex} from './share-qr.mjs'
import {clockParts} from './codex/codex-data.mjs'

const locale = {zh:'zh-CN',en:'en-GB'}
const origin = 'https://orbit-echo.pages.dev/'
const art = new Map()
const typeface = '"Segoe UI", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif'

function clean(value,max=500){
  return String(value??'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ')
    .replace(/https?:\/\/\S+/gi,'').replace(/\s+/g,' ').trim().slice(0,max)
}
export function shareData(props,lang,zone,now=Date.now()){
  const zh=lang==='zh',reset=props.section==='codex'
  const stamp=clockParts(now,zone)
  const local=stamp.date+' · '+stamp.time
  let url=origin+(reset?'#codex':'')
  try{
    const u=new URL(props.url)
    if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&
      !/(^|\.)day\.app$/i.test(u.hostname))url=u.href
  }catch{ /* Share the public website if a record link is missing. */ }
  const title=clean(props.title,160)
  // Line breaks separate list items, such as the headlines in a daily brief.
  const items=String(props.text??'').split(/\n+/).map(line=>clean(line)).filter(Boolean)
  const text=items.join(items.length>1&&items.length<=8&&!reset?' / ':' ').slice(0,500)
  const event=Number.isFinite(props.instant)?props.instant:null
  const windowEnd=reset && event!==null && Number.isFinite(props.windowEnd) && props.windowEnd>event ? props.windowEnd : null
  const rows=event!==null?[
    ['America/Los_Angeles',zh?'洛杉矶':'Los Angeles'],['America/New_York',zh?'纽约':'New York'],
    ['Europe/London',zh?'伦敦':'London'],['Asia/Shanghai',zh?'北京':'Beijing']
  ].map(([id,name])=>{
    const value=clockParts(event,id)
    const end=windowEnd!==null?clockParts(windowEnd,id):null
    return {name,id,time:value.time,date:value.date,...(end?{endTime:end.time,endDate:end.date}:{})}
  }):[]
  return {zh,lang,zone,title,text,items:reset?[]:items.slice(0,8),url,reset,rows,stamp:local,zoneName:clean(props.zoneName,40)||zone,
    label:clean(props.label,76),subtitle:clean(props.subtitle,120),source:new URL(url).hostname,
    caption:[title,text].filter(Boolean).join(' · '),instant:event,windowEnd,
    kind:reset?'codex':'news',generated:now}
}

const noStart=/^[，。、；：！？）》」』】〕〉”’…·,.;:!?)\]}%]/u
const noEnd=/[（《「『【〔〈“‘([{]$/u
// Prefer word boundaries for English and whole graphemes for CJK and emoji.
export function linesFor(value,language,width,maxLines,measure){
  const text=clean(value)
  if(!text)return []
  const lang=locale[language]||locale.en
  const granularity='word'
  const tokens=typeof Intl.Segmenter==='function'?
    [...new Intl.Segmenter(lang,{granularity}).segment(text)].map(p=>p.segment):Array.from(text)
  const lines=[]
  const graphemes=typeof Intl.Segmenter==='function'?new Intl.Segmenter(lang,{granularity:'grapheme'}):null
  const split=value=>graphemes?[...graphemes.segment(value)].map(p=>p.segment):Array.from(value)
  let line=''
  const add=part=>{
    const next=line+part
    if(line && measure(next)>width){
      let head=line.trimEnd(),tail=part.trimStart()
      // Closing marks stay with the text before them and opening marks with the text after.
      const carry=()=>{
        const latin=head.match(/[\p{Script=Latin}\d][\p{Script=Latin}\d.,'’%$+-]*$/u)?.[0]
        const piece=latin&&latin.length<head.length?latin:split(head).at(-1)
        head=head.slice(0,-piece.length);tail=piece+tail
      }
      for(let i=0;i<4&&noStart.test(tail)&&split(head.trimEnd()).length>2;i++){head=head.trimEnd();carry()}
      while(noEnd.test(head)&&split(head).length>1){const piece=split(head).at(-1);head=head.slice(0,-piece.length).trimEnd();tail=piece+tail}
      lines.push(head.trimEnd())
      line=tail
    }else line=next
  }
  for(const token of tokens){
    if(measure(token)>width){
      for(const part of graphemes?graphemes.segment(token):token)add(part.segment??part)
    }else add(token)
    if(lines.length>maxLines)break
  }
  if(line.trim())lines.push(line.trim())
  if(lines.length>maxLines){
    const last=maxLines-1
    let parts=split(lines[last])
    while(parts.length && measure(parts.join('')+'…')>width)parts.pop()
    lines[last]=parts.join('').replace(/[\s，。、；：,;:（(《「“]+$/u,'')+'…'
    lines.length=maxLines
  }
  return lines
}

function image(path){
  if(!art.has(path)){
    const asset=new Image()
    const task=new Promise(resolve=>{
      asset.onload=()=>resolve(asset)
      asset.onerror=()=>resolve(null)
      asset.src=path
    })
    art.set(path,task)
  }
  return art.get(path)
}

function round(c,x,y,w,h,r,fill,stroke){
  c.beginPath()
  if(c.roundRect)c.roundRect(x,y,w,h,r)
  else c.rect(x,y,w,h)
  c.fillStyle=fill;c.fill()
  if(stroke){c.strokeStyle=stroke;c.lineWidth=2;c.stroke()}
}

function qr(c,code,x,y){
  const scale=5
  const size=(code.length+8)*scale
  round(c,x,y,size,size,14,'#fff')
  c.fillStyle='#07172d'
  for(let i=0;i<code.length;i++)for(let j=0;j<code[i].length;j++){
    if(code[i][j]==='1')c.fillRect(x+(j+4)*scale,y+(i+4)*scale,scale,scale)
  }
}

// Draw only the supplied public fields and the same-origin Orbit artwork. No
// document capture, user input, third-party render service or remote fonts.
export async function paintShareCard(canvas,card){
  const [sky,logo]=await Promise.all([image('/horizon.webp'),image('/nova.svg')])
  const {zh,reset,rows}=card
  canvas.width=1080;canvas.height=1180
  let trim=0
  const c=canvas.getContext('2d',{alpha:false})
  if(!c)throw Error('Canvas unavailable')
  const font=(size,weight=500)=>{c.font=weight+' '+size+'px '+typeface}
  const type=(value,x,y,color='#fff')=>{c.fillStyle=color;c.fillText(value,x,y)}
  const wrap=(text,size,weight,width,n)=>{
    font(size,weight)
    return linesFor(text,card.lang,width,n,s=>c.measureText(s).width)
  }
  function layout(){
    // Use the largest size at which the whole title fits, then size the panel to its text.
    let size=65,title=wrap(card.title,size,700,944,2)
    while(title.at(-1)?.endsWith('…')&&!card.title.endsWith('…')&&size>43){size-=6;title=wrap(card.title,size,700,944,size>50?2:3)}
    const step=Math.round(size*1.25),top=248+Math.round(size*1.25)
    const boxTop=top+(title.length-1)*step+44
    const list=card.items.length>1
    let body=40,rowsOut,lineHeight,gap
    // Shrink the text only as far as needed to show every item.
    for(;body>=28;body-=2){
      lineHeight=Math.round(body*1.5);gap=list?Math.round(body*.5):0
      const each=list?card.items:[card.text]
      rowsOut=each.map(item=>wrap(item,body,500,list?826:860,list?2:12))
      const height=rowsOut.reduce((sum,row)=>sum+row.length*lineHeight+gap,0)
      if(height<=868-boxTop-122&&!rowsOut.some(row=>row.at(-1)?.endsWith('…')&&body>30))break
    }
    body=Math.max(body,28)
    const room=868-boxTop-122
    let used=0
    const placed=[]
    for(const row of rowsOut){
      if(used+row.length*lineHeight>room){
        const n=Math.floor((room-used)/lineHeight)
        if(n>0&&!list){const cut=row.slice(0,n);cut[n-1]=cut[n-1].replace(/[，。、；：,;:]?$/u,'…');placed.push(cut);used+=n*lineHeight}
        break
      }
      placed.push(row);used+=row.length*lineHeight+gap
    }
    const boxHeight=Math.min(868-boxTop,used-gap+128)
    // Keep a landscape-friendly minimum so the artwork still frames the text.
    const trim=Math.max(0,Math.min(220,868-boxTop-boxHeight))
    const y=boxTop+Math.round(Math.max(0,868-trim-boxTop-boxHeight)/2)
    return {title,size,top,step,list,body,lineHeight,gap,placed,y,boxHeight,trim}
  }
  // Measure first. A short card loses its empty rows, the time card keeps its size.
  const plan=rows.length?null:layout()
  if(plan){trim=plan.trim;canvas.height=1180-trim}
  const base=c.createLinearGradient(0,0,0,1180)
  base.addColorStop(0,'#0d2657');base.addColorStop(.6,'#091934');base.addColorStop(1,'#08132a')
  c.fillStyle=base;c.fillRect(0,0,1080,1180)
  if(sky){
    const h=760,w=h*sky.width/sky.height
    c.drawImage(sky,(1080-w)*.68,0,w,h)
    const fade=c.createLinearGradient(0,180,0,h)
    fade.addColorStop(0,'#03132a30');fade.addColorStop(.55,'#081a3c96');fade.addColorStop(1,'#091935')
    c.fillStyle=fade;c.fillRect(0,0,1080,h)
    const left=c.createLinearGradient(0,0,1070,0)
    left.addColorStop(0,'#040f29b0');left.addColorStop(1,'#04102b00')
    c.fillStyle=left;c.fillRect(0,0,1080,1180)
  }
  round(c,68,64,74,74,22,'#f0f9ff')
  if(logo)c.drawImage(logo,76,72,58,58)
  font(43,700);type('Orbit Echo',165,115)
  font(26,500);c.textAlign='right';type(zh?'星轨   /   '+(reset?'Codex 重置':'AI 动态'):(reset?'CODEX RESETS':'AI UPDATES'),1008,112,'#e2eeff')
  c.textAlign='left'
  font(32,600)
  type(card.label||(reset?'Codex':zh?'动态速览':'Release notes'),72,237,'#96ede2')
  if(rows.length){
    const here=clockParts(card.instant,card.zone)
    if(card.windowEnd!==null){
      const end=clockParts(card.windowEnd,card.zone)
      font(92,680);type(here.time+'  →  '+end.time,68,366)
      font(36,550);type(here.date+'  →  '+end.date+'  ·  '+card.zoneName,72,439,'#edf4ff')
    }else{
      font(124,680);type(here.time,64,379)
      font(39,550);type(here.date+'  ·  '+card.zoneName,72,444,'#edf4ff')
    }
    round(c,64,509,952,359,42,'#e1edff14','#d8e8ff3b')
    for(const [i,row] of rows.entries()){
      const y=581+81*i
      const active=row.id===card.zone
      const color=active?'#8cf8e0':'#edf4ff'
      font(36,active?670:500);type(row.name,108,y,color)
      c.textAlign='right'
      if(row.endTime){
        font(31,560);type(row.date.slice(5)+'  '+row.time+'    →    '+row.endDate.slice(5)+'  '+row.endTime,968,y,color)
      }else{
        font(31,500);type(row.date,748,y,active?color:'#c4d5eb')
        font(44,650);type(row.time,968,y,color)
      }
      c.textAlign='left'
      if(i<3){c.fillStyle='#c9ddff25';c.fillRect(107,y+29,862,2)}
    }
  }else{
    const {title,size,top,step,list,body,lineHeight,gap,placed,y,boxHeight}=plan
    font(size,700)
    title.forEach((line,i)=>type(line,68,top+i*step))
    round(c,64,y,952,boxHeight,42,'#091b37b8','#c9dfff4a')
    font(body,500)
    let cursor=y+34+Math.round(body*1.05)
    for(const row of placed){
      if(list){c.beginPath();c.arc(114,cursor-body*.34,6,0,Math.PI*2);c.fillStyle='#8cf8e0';c.fill()}
      row.forEach((line,i)=>type(line,list?142:108,cursor+i*lineHeight,'#f0f6ff'))
      cursor+=row.length*lineHeight+gap
    }
    font(27,550);type(card.source,109,y+boxHeight-32,'#91dcd7')
  }
  c.fillStyle='#bbd9ff3d';c.fillRect(70,918-trim,940,2)
  qr(c,reset?codex:home,830,957-trim)
  const note=wrap(card.subtitle||(reset?(zh?'以最新公开记录为准，个人额度请查看账号。':'Check your account for personal availability.'):(zh?'扫码查看星轨动态':'Scan for more updates')),28,500,720,2)
  note.forEach((line,i)=>type(line,72,988-trim+i*37,'#d1e3fc'))
  font(26,460);type((zh?'生成于 ':'As of ')+card.stamp+'  '+card.zoneName,72,1080-trim,'#a7bcd8')
  font(28,620);type('orbit-echo.pages.dev'+(reset?'/#codex':''),72,1130-trim,'#ecf6ff')
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG unavailable')),'image/png'))
}
