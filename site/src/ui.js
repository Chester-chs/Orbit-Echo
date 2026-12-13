import {ref,computed} from 'vue'
import openai from '@lobehub/icons-static-svg/icons/openai.svg'
import claude from '@lobehub/icons-static-svg/icons/claude-color.svg'
import deepseek from '@lobehub/icons-static-svg/icons/deepseek-color.svg'
import gemini from '@lobehub/icons-static-svg/icons/gemini-color.svg'
import deepmind from '@lobehub/icons-static-svg/icons/deepmind-color.svg'
import msr from '@lobehub/icons-static-svg/icons/microsoft-color.svg'
import research from './research.svg'

export const icons={openai,claude,deepseek,gemini,deepmind,msr,nasa:research,mit:research}
export const brands={openai:'OpenAI',claude:'Claude',deepseek:'DeepSeek',gemini:'Gemini',deepmind:'Google DeepMind',msr:'Microsoft Research',nasa:'NASA',mit:'MIT'}
export const groups=['openai','claude','deepseek','gemini']
export const productTopics=['model','feature','access','project']
export const topics=[...productTopics,'science']
export const zones={'Europe/London':['伦敦','London'],'Asia/Shanghai':['北京','Beijing'],UTC:['UTC','UTC'],'America/Los_Angeles':['洛杉矶','Los Angeles'],'America/New_York':['纽约','New York']}
export function getPref(key,fallback){
 try{return JSON.parse(localStorage.getItem('nova:'+key))??fallback}catch{return fallback}
}
export function savePref(key,value){
 try{localStorage.setItem('nova:'+key,JSON.stringify(value));return true}catch{return false}
}
export const lang=ref(getPref('locale','zh')==='en'?'en':'zh')
export const t=(zh,en)=>lang.value==='zh'?zh:en
export const category=computed(()=>Object.fromEntries(topics.map((k,i)=>[k,t(['新模型','重大功能','价格与停服','开源项目','AI 科研突破'][i],['Model','Feature','Pricing & retirements','Open source','AI discoveries'][i])])))
export const zone=ref(Object.hasOwn(zones,getPref('zone',''))?getPref('zone',''):'Europe/London')
export const zonename=computed(()=>zones[zone.value][lang.value==='zh'?0:1])
export function shortDate(iso,year=false){
 const [y,m,d]=iso.split('-')
 return t((year?y+' 年 ':'')+Number(m)+' 月 '+Number(d)+' 日',new Date(iso+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:year?'numeric':undefined,timeZone:'UTC'}))
}
export function monthLabel(iso){
 return t(iso.slice(0,4)+' 年 '+Number(iso.slice(5,7))+' 月',new Date(iso+'-01T00:00:00Z').toLocaleDateString('en-US',{year:'numeric',month:'long',timeZone:'UTC'}))
}
export function clock(time){
 return new Date(time).toLocaleTimeString('en-GB',{timeZone:zone.value,hourCycle:'h23',hour:'2-digit',minute:'2-digit'})
}
