import {ref, nextTick,onMounted,onBeforeUnmount} from 'vue'
import Sortable from 'sortablejs/modular/sortable.core.esm.js'
import {normalizeOrder, moveProvider} from './order.mjs'
import {getPref,savePref,groups,t} from './ui.js'

const key='provider-order'
export function useOrder(notify){
 const order=ref(normalizeOrder(getPref(key,null),groups))
 const sorting=ref(false),strip=ref(null)
 let stripSort,dragged=false,settle
 const revision=ref(0)
 function save(next){
   order.value=normalizeOrder(next,groups)
   if(!savePref(key,order.value))notify(t('当前浏览器未允许保存，仅本次有效','Storage unavailable. Saved for this session only.'))
 }
 function shift(id,delta){
   const index=order.value.indexOf(id)
   const next=moveProvider(order.value,id,index+delta)
   if(next===order.value)return
   save(next)
   nextTick(()=>strip.value?.querySelector('[data-provider="'+id+'"]')?.focus({preventScroll:true}))
 }
 function preventDragClick(event){
   if(dragged&&event.detail>0){event.preventDefault();event.stopImmediatePropagation()}
 }
 function cancelBlockedClick(){dragged=false}
 function mount(root){
   const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
   return Sortable.create(root,{
    draggable:'[data-provider]',direction:'horizontal',
    forceFallback:true,fallbackOnBody:true,delay:280,delayOnTouchOnly:true,
    touchStartThreshold:6,fallbackTolerance:5,animation:reduced.matches?0:155,
    chosenClass:'order-chosen',ghostClass:'order-slot',fallbackClass:'order-copy',
    onStart(){sorting.value=true;dragged=true},
    onEnd({item,oldIndex,newIndex,originalEvent}){
      // Give Vue its original DOM before committing the new keyed order.
      const id=item.dataset.provider
      if(oldIndex!==newIndex){
        item.remove()
        root.insertBefore(item,root.children[oldIndex]||null)
        if(!/cancel/.test(originalEvent?.type||'')){
          const next=moveProvider(order.value,id,newIndex)
          if(next!==order.value)save(next)
        }
      }
      sorting.value=false
      // Wait for Sortable's sibling transforms to settle before re-measuring the lens.
      clearTimeout(settle)
      settle=setTimeout(()=>{revision.value++;dragged=false},reduced.matches?30:185)
    }
   })
 }
 onMounted(()=>{
   stripSort=mount(strip.value)
   strip.value.addEventListener('click',preventDragClick,true)
   strip.value.addEventListener('pointerdown',cancelBlockedClick,true)
 })
 onBeforeUnmount(()=>{
   clearTimeout(settle)
   strip.value?.removeEventListener('click',preventDragClick,true)
   strip.value?.removeEventListener('pointerdown',cancelBlockedClick,true)
   stripSort?.destroy()
 })
 return {order,strip,sorting,revision,shift}
}
