<template><span ref="layer" :class="['glass-optic','optic-'+kind]" aria-hidden="true"></span></template>

<script>
// A page uses one shared GPU renderer. Only the two public artworks are sampled.
const pictures = new Map()
let contextLost = false
function imageFor(url) {
 if(!pictures.has(url)){
  const image = new Image()
  image.src = url
  pictures.set(url, image.decode().then(()=>image))
 }
 return pictures.get(url)
}
</script>

<script setup>
import {ref,onMounted,onBeforeUnmount,watch,nextTick} from 'vue'
import {dark} from '../appearance.js'

// Vue lifecycle adapter for bilalgursen/liquid-glass, adapted from Codex Echo's
// GlassLens. Upstream engine.ts is copied verbatim (MIT, public/glass-license.txt).
const props=defineProps({kind:{type:String,required:true},revision:{type:String,default:''}})
const layer=ref(null)
let stop,redraw,disposed=false,loading=false
const ui=window.matchMedia('(forced-colors: active), (prefers-reduced-transparency: reduce)')
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
async function start(){
 if(disposed||loading||stop||contextLost||ui.matches||!window.ResizeObserver||!window.IntersectionObserver)return
 loading=true
 try{
  const onPlanet=['sky','clear'].includes(props.kind)
  const [lib,image,night]=await Promise.all([import('./engine.ts'), imageFor(onPlanet?'/horizon.webp':'/aurora.svg'), onPlanet?null:imageFor('/aurora-night.svg')])
  if(!layer.value||disposed||contextLost||ui.matches)return
  const engine=lib.getGlassEngine()
  if(engine)stop=mount(layer.value,engine,lib,image,onPlanet,night)
 }catch{/* The styled DOM stays usable without WebGL or a decoded backdrop. */}
 finally{loading=false}
}
function accessibility(){
 if(ui.matches){stop?.();stop=undefined}
 else start()
}
onMounted(()=>{ui.addEventListener('change',accessibility);start()})
onBeforeUnmount(()=>{disposed=true;ui.removeEventListener('change',accessibility);stop?.()})
watch([()=>props.revision,dark],()=>nextTick(()=>redraw?.()))

function mount(el,engine,{stepSpring,SPRINGS},image,onPlanet,night) {
 const host=el.parentElement
 const kind=props.kind
 const track=kind==='selection'
 const button=kind==='clear'||kind==='blue'
 const sky=kind==='sky'
 const art=onPlanet?host.closest('.spot').querySelector('.planet'):document.querySelector('.aurora')
 const canvas=document.createElement('canvas')
 const ctx=canvas.getContext('2d')
 if(!art||!ctx)return
 el.appendChild(canvas)
 const hovered={x:0,v:0},slide={x:0,v:0},span={x:0,v:0}
 let target=0,tx=0,tw=0,ready=false,frame,textureKey='',detached=false
 const targetButton=()=>host.querySelector('button[aria-pressed="true"],button[aria-current="page"]')
 function measure(){
  const rect=el.getBoundingClientRect()
  if(rect.width===0||rect.height===0){frame=null;return}
  const bg=art.getBoundingClientRect()
  const width=rect.width,height=rect.height
  const radius=Math.min(height/2,width/2,parseFloat(getComputedStyle(host).borderTopLeftRadius)||height/2)
  frame={width,height,radius,x:bg.left-rect.left,y:bg.top-rect.top,w:bg.width,h:bg.height}
  if(track){
   const selected=targetButton()
   if(!selected){frame=null;return}
   const box=selected.getBoundingClientRect()
   tx=box.left-rect.left+box.width/2;tw=box.width
   if(!ready||reduced.matches){slide.x=tx;span.x=tw;slide.v=span.v=0}
   ready=true
  }
 }
 function paint(back){
  const {width:w,height:h,x,y,w:bw,h:bh}=frame
  const key=[w,h,x,y,bw,bh,back.canvas.width,back.canvas.height,props.revision,dark.value].join('/')
  if(textureKey===key)return false
  textureKey=key
  if(onPlanet){
   const scale=Math.max(bw/image.width,bh/image.height)
   const offset=matchMedia('(max-width:545px)').matches ? .59 : matchMedia('(max-width:780px)').matches ? .66 : .5
   back.drawImage(image,x+(bw-scale*image.width)*offset,y+(bh-scale*image.height)/2,image.width*scale,image.height*scale)
   if(!sky){
    // The control samples exactly its own part of the orbital image.
    back.fillStyle='rgba(188,214,255,.13)';back.fillRect(0,0,w,h)
   }
  }else{
   back.drawImage(dark.value?night:image,x,y,bw,bh)
   if(kind==='blue'||track){
    const grad=back.createLinearGradient(0,0,w*.33,h*1.2)
    const colors=kind==='blue'?['#588fff','#1d5bfa','#2947df']:dark.value?['#3d67a6ed','#294978ed','#244581ec']:['#ebf7ffba','#a4c5ffad','#e0ecffb3']
    colors.forEach((c,i)=>grad.addColorStop(i/2,c))
    back.fillStyle=grad;back.fillRect(0,0,w,h)
   }
  }
 }
 function invalidate(){
  if(detached)return
  measure()
  view.repaint=true;view.dirty=true;engine.wake()
 }
 function enter(){if(!reduced.matches){target=1;view.dirty=true;engine.wake()}}
 function leave(){target=0;view.dirty=true;engine.wake()}
 const view={
  canvas,ctx,dirty:true,visible:false,button,pressArea:host,
  step(dt,noMotion){
   if(!view.visible||noMotion||reduced.matches){
    slide.x=tx;span.x=tw;hovered.x=slide.v=span.v=hovered.v=0
    return false
   }
   const light=stepSpring(hovered,target,SPRINGS.press,dt)
   if(!track)return light
   const travel=stepSpring(slide,tx,SPRINGS.slide,dt)
   const resize=stepSpring(span,tw,SPRINGS.slide,dt)
   return travel||resize||light
  },
  lens(refresh){
   if(refresh||!frame)measure()
   if(!frame||!view.visible)return null
   const {width,height,radius}=frame
   const rect=el.getBoundingClientRect()
   const motion=track?Math.min(1,Math.abs(slide.v)/800):0
   const unit=Math.min(height/120,1)
   const cx=track?slide.x:width/2,cy=height/2
   const hx=track?Math.min(cx,width-cx,span.x/2*(1+motion*.15)):width/2
   const hy=track?height/2-2-motion*1.4:height/2
   const depth=sky?21:kind==='ice'?16:Math.min(12,hy*.65)
   const dim=dark.value&&!onPlanet&&kind!=='blue'
   const tint=dim?[.06,.11,.22]:kind==='ice'?[.98,.995,1]:kind==='blue'?[.12,.3,1]:track?[.84,.9,1]:[.11,.23,.5]
   return {
    left:0,top:0,width,height,cx,cy,hx,hy,unit,radius:Math.min(hy,radius),bodyX:0,
    shadow:0,shadowSoftness:0,shadowOffset:0,
    bevel:sky?19:kind==='ice'?17:32,strength:(dim ? .55 : sky ? .9 : .82)+hovered.x*.16,color:tint,surface:tint,
    edgeClear:0,border:[.97,.99,1],borderWidth:.85,borderAlpha:dim ? .22 : sky ? .33 : kind==='clear' ? .56 : .76,
    refraction:{
     paint,refract:0,magnify:0,dispersion:0,blurCenter:0,blurEdge:0,
     frost:kind==='ice' ? .48 : track ? .18 : 0,
     bezel:{depth,bend:depth*(sky?1.66:1.38)*(1+.25*hovered.x),split:sky ? .14 : .08,zoom:button?1.055+.04*hovered.x:1,shine:dim ? .24 : sky ? .85 : .76}
    },
    tune:{rim:1.09,reflection:.85,inner:sky ? .82 : .53,caustic:.65,saturation:1.08},
    cursorLight:!!target&&!reduced.matches,pointerLight:!reduced.matches,
    screenX:rect.left+cx,screenY:rect.top+cy
   }
  },
  drawn(){if(frame&&view.visible)el.classList.add('lit')},
  lost(){contextLost=true;el.classList.remove('lit');stop?.()}
 }
 const visibility=new IntersectionObserver(([e])=>{
   view.visible=e.isIntersecting
   if(view.visible)invalidate()
 })
 const size=new ResizeObserver(invalidate)
 size.observe(el);size.observe(art)
 if(track)host.querySelectorAll('button').forEach(b=>size.observe(b))
 visibility.observe(el)
 host.addEventListener('pointerenter',enter);host.addEventListener('pointerleave',leave);host.addEventListener('pointercancel',leave)
 reduced.addEventListener('change',invalidate)
 redraw=invalidate
 measure()
 engine.add(view)
 return ()=>{
  if(detached)return
  detached=true;redraw=undefined
  visibility.disconnect();size.disconnect()
  host.removeEventListener('pointerenter',enter);host.removeEventListener('pointerleave',leave);host.removeEventListener('pointercancel',leave)
  reduced.removeEventListener('change',invalidate)
  engine.remove(view);el.classList.remove('lit');canvas.remove()
 }
}
</script>
