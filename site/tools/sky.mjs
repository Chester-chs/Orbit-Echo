// Original, deterministically rendered star chart / planetary horizon for Nova Echo.
import { createCanvas } from '@napi-rs/canvas'
import { writeFileSync } from 'node:fs'
const w=1920,h=900,canvas=createCanvas(w,h),ctx=canvas.getContext('2d')
let n=140921
const rand=()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296)
const lattice=Float32Array.from({length:512*512},()=>rand()-.5)
const val=(x,y)=>lattice[(x&511)+((y&511)<<9)]
function noise(x,y) {
  const i=Math.floor(x),j=Math.floor(y)
  let a=x-i,b=y-j
  a=a*a*(3-2*a); b=b*b*(3-2*b)
  return ((1-a)*val(i,j)+a*val(i+1,j))*(1-b)+((1-a)*val(i,j+1)+a*val(i+1,j+1))*b
}
function clouds(x,y,f=6) {
  let v=0,a=.58
  for(let i=0;i<f;i++){v+=a*noise(x,y);a*=.58;const z=x*1.67+y*1.23;y=-1.23*x+1.67*y+30;x=z}
  return v
}
const img=ctx.createImageData(w,h),pixels=img.data
const radius=1110,cx=1905,cy=1360
const starX=1475,starY=cy-Math.sqrt(radius*radius-(cx-starX)**2)-4
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 const j=(x+w*y)*4,dx=x-cx,dy=y-cy
 const len=Math.hypot(dx,dy),s=len-radius,d=Math.hypot(starX-x,starY-y)
 const light=Math.exp(-d/480),flare=Math.exp(-d/120),amber=Math.exp(-d/44)
 const grain=(rand()-.5)*5, neb=clouds(x/360,(y+.36*x)/145,5)
 const haze=Math.exp(-Math.abs(y+.51*x-835)/185)*(.25+neb)
 let r,g,b
 if(s>=0){
  const air=Math.exp(-s/100),rim=Math.exp(-s/12),sunset=Math.exp(-s/255)
  const starlight=light*(1+neb*.4)
  r=9+10*x/w+24*haze+17*starlight+air*9+rim*38
  g=18+14*x/w+35*haze+starlight*41+sunset*12+air*48+rim*68
  b=48+32*x/w+94*haze+starlight*121+sunset*85+air*60+rim*62
 }else{
  const elev=Math.sqrt(-s)*3.5,theta=Math.atan2(dx,-dy)
  const u=theta*24+18,v=elev/6
  const q=clouds(u*.45,v*.55,4)
  const p=clouds(u+q*2,v+q*3,7)
  const f=clouds(u*2+p*3,v*3+q*3,5)
  const cloud=Math.max(0,.26+p+.13*f)*(.85+f*.75+rand()*.27)
  const air=Math.exp(s/48),edge=Math.exp(s/4),ill=Math.exp(s/200)*(light+.17)
  const surface=ill*(.2+1.85*cloud)*Math.exp(s/350)
  const night=Math.max(0,f+q-.28)*Math.pow(rand(),8)*Math.exp(s/450)
  r=7+surface*53+air*22+edge*160+night*250
  g=14+surface*100+air*74+edge*164+night*305
  b=39+surface*218+air*164+edge*224+night*465
 }
 const grad=Math.min(1,.14+1.06*x/w)
 pixels[j]=r+grain+flare*62+amber*159
 pixels[j+1]=g*grad+11*(1-grad)+grain+flare*83+amber*124
 pixels[j+2]=b*grad+39*(1-grad)+grain+flare*86+amber*70;pixels[j+3]=255
}
ctx.putImageData(img,0,0)
const pi=Math.PI
function orb(x,y,r,c,falloff){
 const g=ctx.createRadialGradient(x,y,0,x,y,r)
 g.addColorStop(0,c);g.addColorStop(.27,falloff);g.addColorStop(1,'rgba(30,86,255,0)')
 ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2)
}
ctx.globalCompositeOperation='lighter'
function star(x,y,r,alpha){
 ctx.globalAlpha=alpha
 if(r>1.5)orb(x,y,r*6,'#8fbdff','rgba(67,113,240,.3)')
 ctx.beginPath();ctx.fillStyle='#f0f7ff';ctx.arc(x,y,r,0,pi*2);ctx.fill()
 if(r>2.25){
  ctx.beginPath()
  for(let i=0;i<4;i++){ctx.moveTo(x,y);ctx.lineTo(x+r*6*Math.cos(i*pi/2),y+r*6*Math.sin(i*pi/2))}
  ctx.lineWidth=.6;ctx.strokeStyle='rgba(240,246,255,.78)';ctx.stroke()
 }
}
for(let i=0;i<4500;i++){
 const x=rand()*w,y=rand()*h
 if(Math.hypot(x-cx,y-cy)<radius+9)continue
 star(x,y,.27+Math.pow(rand(),5)*1.3,(.1+rand()*.75)*(x/w))
}
for(let i=0;i<3600;i++){
 const x=rand()*w,y=835-.51*x+(rand()+rand()+rand()-1.5)*135
 if(Math.hypot(x-cx,y-cy)>radius+12) star(x,y,rand()*.98,.34*x/w)
}
for(const [x,y,r] of [[963,190,2.6],[1796,112,3.4],[705,352,1.6],[1252,84,2.1],[1147,395,1.8],[1361,223,3],[450,219,1.95],[772,81,1.65]])star(x,y,r,.85)
function trail(x,y,rx,ry,rotation,op,t,col){
 ctx.save();ctx.translate(x,y);ctx.rotate(rotation)
 ctx.globalAlpha=op;ctx.lineWidth=1.4;ctx.strokeStyle=col
 ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,0,pi*2);ctx.stroke()
 if(t){
  const px=Math.cos(t)*rx,py=Math.sin(t)*ry
  ctx.globalAlpha=.86;orb(px,py,26,'#adccff','rgba(26,65,255,.7)');star(px,py,4,1)
 }
 ctx.restore()
}
trail(1629,470,744,153,-.48,.4,1.89,'#89abff')
trail(1640,468,780,165,-.49,.25,0,'#668ad3')
trail(1670,460,960,240,-.49,.23,3.73,'#6c9aff')
trail(1660,518,798,349,-.92,.24,3.63,'#a2beff')
ctx.globalAlpha=1
orb(starX,starY,91,'#ffffff','rgba(158,187,255,.9)')
ctx.translate(starX,starY)
for(const [rot,len,ht] of [[-.396,340,4],[0,155,3],[pi/2,85,2],[0,432,1.2]]){
 ctx.save();ctx.rotate(rot);ctx.scale(len,ht)
 const g=ctx.createRadialGradient(0,0,0,0,0,1)
 g.addColorStop(0,'rgba(255,255,255,.98)');g.addColorStop(1,'rgba(125,181,255,0)')
 ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore()
}
writeFileSync('public/horizon.webp',canvas.toBuffer('image/webp',92))
