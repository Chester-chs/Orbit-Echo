import {ref,computed,watch} from 'vue'
import {getPref,savePref} from './ui.js'
const system=window.matchMedia('(prefers-color-scheme: dark)')
const preferred=ref(system.matches)
export const themes=['system','light','dark']
const initial=getPref('theme','system')
export const theme=ref(themes.includes(initial)?initial:'system')
export const dark=computed(()=>theme.value==='system'?preferred.value:theme.value==='dark')
system.addEventListener('change',e=>{preferred.value=e.matches})
watch(theme,value=>savePref('theme',value))
watch(dark,night=>{
 document.documentElement.dataset.theme=night?'dark':'light'
 document.querySelector('meta[name=theme-color]')?.setAttribute('content',night?'#090f20':'#f3f7ff')
},{immediate:true})
