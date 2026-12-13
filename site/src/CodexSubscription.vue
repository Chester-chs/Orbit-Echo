<script setup>
import {onMounted,ref} from 'vue'
import {Bell,Check,CircleCheck,LoaderCircle,LockKeyhole,Send,Smartphone} from '@lucide/vue'
import {createVisitorBarkClient} from '../../src/lib/visitor-bark-client.mjs'
import {barkAddress} from './bark-address.mjs'
import {lang,t} from './ui.js'

const storage={
 getItem:key=>localStorage.getItem(key),
 setItem:(key,value)=>localStorage.setItem(key,value),
 removeItem:key=>localStorage.removeItem(key)
}
const client=createVisitorBarkClient({storage})
const address=ref(''), bound=ref(false), pending=ref('load'), retry=ref(false)
const note=ref(''),error=ref(''),confirming=ref(false),nextTest=ref(null)
const prefs=ref({resetAlerts:true,forecastAlerts:true,threshold:60,language:lang.value})
let version
const errors={
 invalid_device:['请检查 Bark 的设备地址。','Check your Bark device address.'],
 session_expired:['当前浏览器的管理凭证已失效。请重新绑定以管理提醒。','Reconnect to manage alerts in this browser.'],
 preferences_changed:['设置已在其他页面变更，请重新加载。','Settings changed in another tab. Reload to continue.'],
 rate_limited:['操作过于频繁，请稍后重试。','Too many attempts. Try again later.'],
 capacity_reached:['订阅名额已满。','All subscription slots are taken.'],
 test_cooldown:['两次测试需间隔 10 分钟。','Wait ten minutes between tests.'],
 daily_limit:['已达到当日发送上限。','Daily delivery limit reached.'],
 local:['预览页不接收设备信息，请到星轨官网操作。','Use the live site to manage alerts.'],
 unavailable:['暂时无法连接提醒服务，请稍后重试。','The alert service is unavailable. Please retry later.']
}
async function request(action){
 if(pending.value&&action!=='load')return
 pending.value=action
 error.value=note.value=''
 confirming.value=false
 try{
  if(action==='load'&&!client.hasSession())return
  if(location.origin!=='https://orbit.chqua75.workers.dev')throw {code:'local'}
  let data
  if(action==='load')data=await client.load()
  else if(action==='bind'){
   const device=barkAddress(address.value)
   if(!device)throw {code:'invalid_device'}
   address.value=''
   data=await client.bind(device,prefs.value,crypto.randomUUID())
   note.value=t('已绑定，只提醒之后的新动态。','Connected for future notifications.')
  }else if(action==='save'){
   data=await client.save(prefs.value,version)
   note.value=t('已保存重置提醒设置。','Reset alert settings saved.')
  }else if(action==='delete'){
   data=await client.unsubscribe()
   note.value=t('已退订 Codex 提醒。','Unsubscribed from Codex alerts.')
  }else if(action==='test'){
   await client.test(crypto.randomUUID())
   nextTest.value=Date.now()+600000
   note.value=t('测试已排队，请稍后查看手机。','Test queued. Check your phone shortly.')
   return
  }
  retry.value=false
  bound.value=!!data?.bound
  if(data?.settings)prefs.value=data.settings
  version=data?.version
  nextTest.value=Date.parse(data?.testAvailableAt)||null
 }catch(e){
  const expired=e.code==='session_expired'||(bound.value&&!client.hasSession())
  if(expired)bound.value=false
  retry.value=!expired&&(action==='load'||e.code==='preferences_changed')
  error.value=t(...(Object.hasOwn(errors,e.code)?errors[e.code]:errors.unavailable))
 }finally{pending.value=''}
}
onMounted(()=>request('load'))
</script>
<template>
 <p class="intro">{{t('已有订阅会继续推送。换浏览器后，想修改设置时再重新绑定。','Existing alerts continue. Reconnect only to manage them in a new browser.')}}</p>
 <div v-if="pending==='load'" class="loading"><LoaderCircle class="spin" :size="18"/>{{t('检查订阅…','Checking…')}}</div>
 <form v-else-if="!retry" @submit.prevent="request(bound?'save':'bind')">
  <fieldset :disabled="!!pending">
   <div class="bound" v-if="bound"><CircleCheck :size="18"/>{{t('当前浏览器已关联设备','Device connected in this browser')}}</div>
   <template v-else>
    <label class="field-label" for="codex-bark">{{t('Bark 推送地址','Bark push address')}}</label>
    <div class="address"><Smartphone :size="18"/><input id="codex-bark" v-model="address" type="password" required maxlength="512" autocomplete="new-password" autocapitalize="none" spellcheck="false" placeholder="https://api.day.app/••••••••" @keydown.enter.prevent></div>
    <p class="assist">{{t('绑定并保存后，所选设置将生效，管理权限会转到当前浏览器。','Connecting applies these settings and transfers management to this browser.')}}</p>
   </template>
   <div class="field-label">{{t('提醒类型','Alert types')}}</div>
   <div class="choices cats">
    <label :class="{picked:prefs.resetAlerts}"><input type="checkbox" v-model="prefs.resetAlerts"><i><Check v-if="prefs.resetAlerts" :size="13"/></i>{{t('重置动态','Reset news')}}</label>
    <label :class="{picked:prefs.forecastAlerts}"><input type="checkbox" v-model="prefs.forecastAlerts"><i><Check v-if="prefs.forecastAlerts" :size="13"/></i>{{t('概率预测','Forecasts')}}</label>
   </div>
   <div class="langrow" v-if="prefs.forecastAlerts"><label for="codex-threshold">{{t('预测概率达到','Alert threshold')}}</label>
    <select id="codex-threshold" v-model.number="prefs.threshold"><option v-for="n in 11" :key="n" :value="35+n*5">{{35+n*5}}%</option></select>
   </div>
   <div class="langrow"><label for="codex-language">{{t('推送语言','Alert language')}}</label><select id="codex-language" v-model="prefs.language"><option value="zh">简体中文</option><option value="en">English</option></select></div>
   <p class="assist" v-if="!prefs.resetAlerts&&!prefs.forecastAlerts">{{bound?t('保存后暂停 Codex 提醒。','Saving will pause Codex alerts.'):t('请至少选择一种提醒。','Choose at least one alert type.')}}</p>
   <p class="assist small"><LockKeyhole :size="14"/>{{t('设备密钥加密保存。退订仅删除 Codex 提醒，不影响 AI 动态。','Device keys are encrypted. Unsubscribing here only removes Codex alerts.')}}</p>
   <div class="submit-row">
    <button class="primary" type="submit" :disabled="!bound&&(!address.trim()||(!prefs.resetAlerts&&!prefs.forecastAlerts))"><Bell :size="16"/>{{bound?t('保存设置','Save settings'):t('绑定并保存','Connect and save')}}</button>
    <button v-if="bound" class="secondary" type="button" @click="request('test')"><Send :size="15"/>{{t('测试通知','Send test')}}</button>
   </div>
   <p class="assist" v-if="bound&&!client.isPersistent()">{{t('浏览器阻止了本地存储，关闭窗口后需要重新绑定才能管理。','Storage is blocked. Reconnect next time to manage settings.')}}</p>
   <p class="assist" v-if="bound&&nextTest>Date.now()">{{t('下次可测试时间','Next test available')}} {{new Date(nextTest).toLocaleTimeString()}}</p>
   <div class="unsub" v-if="bound">
    <button v-if="!confirming" type="button" @click="confirming=true">{{t('退订 Codex 提醒','Unsubscribe from Codex alerts')}}</button>
    <template v-else><button type="button" @click="confirming=false">{{t('取消','Cancel')}}</button><button type="button" class="danger" @click="request('delete')">{{t('确认退订并删除地址','Confirm and remove address')}}</button></template>
   </div>
  </fieldset>
 </form>
 <p v-if="error||note" role="status" :class="['outcome',{error}]">{{error||note}}</p>
 <button v-if="retry" class="secondary" @click="request('load')">{{t('重新加载','Reload')}}</button>
</template>
