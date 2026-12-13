<script setup>
import {onMounted,ref,computed} from 'vue'
import {Check, Smartphone, Bell, Send, LockKeyhole, ArrowUpRight, LoaderCircle, CircleCheck} from '@lucide/vue'
import {t,lang,category,icons,groups,brands,productTopics} from './ui.js'

const emit=defineEmits(['bound'])
const address=ref(''),bound=ref(false),pending=ref('load'),failed=ref(false)
// Adding a publisher must not silently opt anyone in. Bound sessions load their exact saved choices.
const fav=ref({orgs:['openai','claude','deepseek'],categories:[...productTopics],lang:lang.value})
const cooldown=ref(null),confirming=ref(false),note=ref(''),error=ref('')
const warnings={
 invalid_device:['地址无效，请复制 Bark 里的默认设备地址。','Check the address copied from Bark.'],
 invalid_input:['请检查设备地址和选项。','Check your address and settings.'],
 invalid_preferences:['至少选一家厂商和一项类型。','Select at least one provider and one category.'],
 session_expired:['管理会话已失效，请重新绑定设备。','Session expired. Bind your device again.'],
 test_cooldown:['两次测试需要间隔 10 分钟。','Wait 10 minutes between tests.'],
 daily_limit:['已达到当日发送上限，请明天再试。','Daily limit reached. Please try again tomorrow.'],
 rate_limited:['操作过于频繁，请稍后再试。','Too many attempts. Please try again later.'],
 capacity_reached:['当前设备名额已满。','All subscription slots are currently taken.'],
 origin_denied:['请从星轨官网重试。','Please retry from the Orbit Echo website.'],
 provider_unavailable:['暂时无法确认 Bark 响应，请稍后再试。','Could not confirm a response from Bark. Try again later.'],
 offline:['暂时无法连接订阅服务。','The subscription service is unavailable.'],
 local:['本地预览不接收设备地址，请使用线上站点。','Use the live site to register. Local preview does not accept addresses.']
}
const preferencesValid=computed(()=>fav.value.categories.length&&(fav.value.orgs.length||fav.value.categories.every(k=>k==='science')))
async function request(action){
 note.value='';error.value='';pending.value=action
 if(action==='bind'&&!/^(?:https:\/\/api\.day\.app\/)?[a-zA-Z0-9_-]{8,200}(?:[/?#].*)?$/i.test(address.value.trim())){
   error.value=t(...warnings.invalid_device);pending.value='';return
 }
 const method={load:'GET',save:'PATCH',bind:'POST',test:'POST',delete:'DELETE'}[action]
 const payload=action==='save'?{prefs:fav.value}:action==='bind'?{prefs:fav.value,address:address.value.trim()}:{}
 try{
  const endpoint='/api/bark'+({test:'/test',bind:'/bind'}[action]||'')
  const res=await fetch(endpoint,{method,headers:{'Content-Type':'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(16000),body:method==='GET'?undefined:JSON.stringify(payload)})
  const data=await res.json()
  if(data.local)throw Error('local')
  if(!res.ok||data.error)throw Error(data.error||'offline')
  failed.value=false
  if(action==='test'){
   cooldown.value=Date.now()+600000
   note.value=t('Bark 已接受测试通知，请查看手机。','Bark accepted the test. Check your phone.')
  }else{
   bound.value=!!data.bound;emit('bound',bound.value)
   if(data.prefs)fav.value=data.prefs
   cooldown.value=Date.parse(data.testAvailableAt)||null
   if(action==='bind')note.value=t('已绑定，只推送之后的新动态。','Connected. Only future releases will be sent.')
   if(action==='save')note.value=t('提醒偏好已保存。','Preferences saved.')
   if(action==='delete')note.value=t('已退订并删除设备地址。','Unsubscribed. Your address has been removed.')
  }
 }catch(e){
  if(e.message==='session_expired'){bound.value=false;emit('bound',false)}
  if(action==='load')failed.value=true
  error.value=t(...(Object.hasOwn(warnings,e.message)?warnings[e.message]:warnings.offline))
 }finally{pending.value='';confirming.value=false;if(action==='bind')address.value=''}
}
onMounted(()=>request('load'))
</script>
<template>
 <p class="intro">{{t('选择关心的动态。网页和电脑关闭后，iPhone 也能收到通知。','Choose what reaches your iPhone, even with your computer turned off.')}}</p>
 <div v-if="pending==='load'" class="loading"><LoaderCircle class="spin" :size="18"/> {{t('检查订阅…','Checking…')}}</div>
 <form v-else-if="!failed" @submit.prevent="request(bound?'save':'bind')">
  <fieldset :disabled="!!pending">
   <div v-if="bound" class="bound"><CircleCheck :size="18"/>{{t('此浏览器已关联一台设备','A device is connected to this browser')}}</div>
   <template v-else>
    <label class="field-label" for="bark">{{t('Bark 推送地址','Bark push address')}}</label>
    <div class="address"><Smartphone :size="18"/><input type="password" required id="bark" maxlength="512" autocomplete="new-password" autocapitalize="none" spellcheck="false" placeholder="https://api.day.app/••••••••" v-model="address"></div>
    <div class="assist"><span>{{t('粘贴自己的地址。重新绑定会替换原浏览器的管理权限。','Use your own address. Rebinding moves management to this browser.')}}</span><a target="_blank" rel="noreferrer noopener" href="https://github.com/Finb/Bark">{{t('获取 Bark','Get Bark')}}<ArrowUpRight :size="12"/></a></div>
   </template>
   <div class="field-label">{{t('关注的厂商','Providers')}}</div>
   <div class="choices orgs"><label v-for="org in groups" :key="org" :class="{picked:fav.orgs.includes(org)}"><input type="checkbox" :value="org" v-model="fav.orgs"><img :class="org" :src="icons[org]" alt="">{{brands[org]}}<Check v-if="fav.orgs.includes(org)" :size="14"/></label></div>
   <div class="field-label">{{t('提醒类型','Categories')}}</div>
   <div class="choices cats"><label v-for="k in productTopics" :key="k" :class="{picked:fav.categories.includes(k)}"><input type="checkbox" :value="k" v-model="fav.categories"><i><Check :size="13"/></i>{{category[k]}}</label>
    <label class="science-choice" :class="{picked:fav.categories.includes('science')}"><input type="checkbox" value="science" v-model="fav.categories"><i><Check :size="13"/></i>{{category.science}}<small>{{t('跨机构独立订阅','All research sources')}}</small></label>
   </div>
   <div class="langrow"><label for="language">{{t('推送语言','Notification language')}}</label><select v-model="fav.lang" id="language"><option value="zh">简体中文</option><option value="en">English</option></select></div>
   <p class="assist" v-if="!preferencesValid">{{t(...warnings.invalid_preferences)}}</p>
   <p class="assist small"><LockKeyhole :size="14"/>{{t('仅保存加密后的设备密钥，退订即删除。每台设备每天最多尝试发送 20 次，测试间隔 10 分钟。','Device keys are encrypted and removed on unsubscribe. Up to 20 attempts per UTC day. Tests are limited to one per 10 minutes.')}}</p>
   <div class="submit-row">
    <button type="submit" class="primary" :disabled="!preferencesValid||(!bound&&!address.trim())"><LoaderCircle class="spin" v-if="pending==='save'||pending==='bind'" :size="16"/><Bell v-else :size="16"/>{{bound?t('保存设置','Save settings'):t('绑定并保存','Connect and save')}}</button>
    <button v-if="bound" type="button" class="secondary" @click="request('test')"><Send :size="15"/>{{t('测试通知','Send test')}}</button>
   </div>
   <p class="assist" v-if="bound&&cooldown&&cooldown>Date.now()">{{t('下次测试可用时间（本地）','Next test (local time)')}} {{new Date(cooldown).toLocaleTimeString()}}</p>
   <div v-if="bound" class="unsub">
    <button type="button" v-if="!confirming" @click="confirming=true">{{t('退订并删除地址','Unsubscribe and remove address')}}</button>
    <template v-else><button type="button" @click="confirming=false">{{t('取消','Cancel')}}</button><button class="danger" type="button" @click="request('delete')">{{t('确认删除并退订','Confirm unsubscribe')}}</button></template>
   </div>
  </fieldset>
 </form>
 <p v-if="error||note" role="status" :class="['outcome',{error}]">{{error||note}}</p>
 <button v-if="failed" class="secondary" @click="request('load')">{{t('重试','Retry')}}</button>
</template>
