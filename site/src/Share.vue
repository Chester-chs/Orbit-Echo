<script setup>
import {ref,shallowRef,onBeforeUnmount,nextTick,watch} from 'vue'
import {Share2,Check,Download,Copy,X,LoaderCircle,ImageDown,Link2} from '@lucide/vue'
import {lang,t,zone,zonename} from './ui.js'
import {paintShareCard,shareData} from './share-card.mjs'

const props=defineProps({title:String,text:String,url:String,section:String,label:String,subtitle:String,instant:Number,windowEnd:Number})
const popup=ref(null), canvas=ref(null), manual=ref(null)
const current=shallowRef(null),file=shallowRef(null),preview=ref('')
const copied=ref(false),canShareFile=ref(false),failed=ref(false),fallback=ref(''),message=ref('')
const canShare=typeof navigator.share==='function'
let generation=0, timer
function close(){
  generation++
  popup.value?.close()
  current.value=null
  file.value=null
  preview.value=''
  clearTimeout(timer)
}
onBeforeUnmount(close)
// Close a now-invalid snapshot immediately when the announced target or
// underlying evidence changes. A new click rebuilds it in the selected zone.
watch(()=>[props.instant,props.windowEnd,props.text,props.url,props.label,lang.value,zone.value],()=>{ if(current.value)close() })
async function open(){
  const run=++generation
  copied.value=failed.value=canShareFile.value=false
  fallback.value=message.value=''
  const card=shareData({...props,zoneName:zonename.value},lang.value,zone.value)
  current.value=card
  await nextTick()
  if(!popup.value || generation!==run)return
  popup.value.showModal()
  try{
    const blob=await paintShareCard(canvas.value,card)
    if(run!==generation)return
    preview.value=canvas.value.toDataURL('image/png')
    const png=new File([blob],'Orbit-Echo-'+card.kind+'-'+card.stamp.slice(0,10)+'.png',{type:'image/png'})
    file.value=png
    canShareFile.value=!!(canShare && navigator.canShare?.({files:[png]}))
  }catch{
    if(generation===run)failed.value=!preview.value
  }
}
async function share(){
  const card=current.value
  const payload=canShareFile.value ? {files:[file.value],title:card.title} : {title:card.title,text:card.caption,url:card.url}
  try{await navigator.share(payload)}
  catch(e){
    if(e.name!=='AbortError' && current.value===card){
      canShareFile.value=false
      message.value=t('系统分享不可用，可以保存图片或复制文字。','Save the image or copy the text instead.')
    }
  }
}
async function copy(){
  const card=current.value, content=card.caption+'\n'+card.url
  try{
    await navigator.clipboard.writeText(content)
    if(current.value!==card)return
    copied.value=true
    clearTimeout(timer)
    timer=setTimeout(()=>copied.value=false,2200)
  }catch{
    if(current.value!==card)return
    fallback.value=content
    await nextTick()
    manual.value?.select()
  }
}
</script>
<template>
 <button type="button" class="orbit-share" @click.stop="open" aria-haspopup="dialog"><Share2 :size="15"/>{{t('分享','Share')}}</button>
 <Teleport to="body">
  <dialog v-if="current" ref="popup" class="dialog share-sheet" :aria-label="t('分享卡片','Share card')" @cancel.prevent="close" @click.self="close">
   <div class="share-body">
    <div class="share-head">
     <h2>{{t('分享卡片','Share card')}}</h2>
     <button class="close" type="button" :aria-label="t('关闭','Close')" autofocus @click="close"><X :size="18"/></button>
    </div>
    <div class="share-preview">
     <canvas ref="canvas" hidden></canvas>
     <img v-if="preview" :src="preview" :alt="current.caption">
     <p v-else-if="failed">{{current.caption}}</p>
     <div v-else role="status"><LoaderCircle class="spin" :size="20"/> {{t('生成图片中…','Preparing image…')}}</div>
    </div>
    <div class="share-actions">
     <button v-if="canShare" type="button" class="primary" @click="share" :disabled="!preview&&!failed">
      <component :is="canShareFile?Share2:Link2" :size="17"/>{{canShareFile?t('分享图片','Share image'):t('分享链接','Share link')}}
     </button>
     <a v-if="preview" :class="canShare?'secondary':'primary'" :href="preview" :download="file?.name||'Orbit-Echo.png'">
      <component :is="canShare?ImageDown:Download" :size="17"/>{{t('保存图片','Save PNG')}}
     </a>
     <button type="button" class="secondary" @click="copy" aria-live="polite"><component :is="copied?Check:Copy" :size="16"/>{{copied?t('已复制','Copied'):t('复制文字','Copy text')}}</button>
    </div>
    <p v-if="message||failed" role="status">{{message||t('暂时无法生成图片，仍可分享文字。','Image unavailable. Text sharing is still available.')}}</p>
    <textarea v-if="fallback" ref="manual" :aria-label="t('复制分享文字','Copy to share')" :value="fallback" readonly @focus="$event.target.select()"></textarea>
   </div>
  </dialog>
 </Teleport>
</template>
<style scoped>
.orbit-share{display:inline-flex;align-items:center;gap:6px;color:var(--blue);font-size:13px;min-height:36px;padding:0 8px;border-radius:10px}
.orbit-share:hover{background:#638aff18}
.share-sheet{width:min(465px,94vw);max-height:94dvh;padding:0;overflow:auto}
.share-body{padding:18px 20px 21px}
.share-head,.share-actions,.share-preview{display:flex;align-items:center;justify-content:center;gap:10px}
.share-head{justify-content:space-between;margin:0 0 12px 3px}
.share-head h2{font-size:19px}.share-head button{border-radius:100%;background:#89a6cf26;width:36px;height:36px}
.share-preview{min-height:144px}
.share-preview img{display:block;max-width:100%;width:min(100%,60dvh);height:auto;border-radius:19px;box-shadow:0 13px 30px -16px #0a1f5d73;-webkit-touch-callout:default}
.share-actions{margin-top:18px;flex-wrap:wrap;gap:7px}
.share-actions :is(button,a){height:42px;padding:0 11px;font-size:13px;gap:6px;flex:1;white-space:nowrap}
.share-body p,textarea{display:block;max-width:100%;overflow-wrap:anywhere;font-size:14px;line-height:1.55;color:var(--copy,#40506d);margin-top:10px}
textarea{width:100%;min-height:110px;resize:vertical;background:var(--bg);border:1px solid var(--line);padding:8px;border-radius:12px}
@media(max-width:440px){.share-body{padding:12px 13px 17px}.share-actions .primary{flex-basis:100%}.share-actions{margin-top:13px}.share-preview img{border-radius:14px}}
</style>
