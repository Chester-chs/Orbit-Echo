<script setup>
import {onMounted,ref} from 'vue'
import {Bell,Check,ChevronDown,CircleCheck,LoaderCircle,LockKeyhole,RefreshCw,Send,Smartphone} from '@lucide/vue'
import {formatTime} from '../../src/lib/domain.mjs'
import {createVisitorBarkClient} from '../../src/lib/visitor-bark-client.mjs'
import {barkAddress} from './bark-address.mjs'
import {recentReceipts} from './codex/alert-status.mjs'
import {lang,t,zone,zonename} from './ui.js'

const storage={
 getItem:key=>localStorage.getItem(key),
 setItem:(key,value)=>localStorage.setItem(key,value),
 removeItem:key=>localStorage.removeItem(key)
}
const client=createVisitorBarkClient({storage})
const address=ref(''), bound=ref(false), pending=ref('load'), retry=ref(false)
const note=ref(''),error=ref(''),confirming=ref(false),nextTest=ref(null)
const historyOpen=ref(false),receipts=ref([]),refreshFailed=ref(false)
const stamp=iso=>formatTime(iso,lang.value,zone.value)
const prefs=ref({resetAlerts:true,leadMinutes:10,codexCards:false,claudeCards:false,language:lang.value})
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
 if(action!=='refresh')confirming.value=false
 refreshFailed.value=false
 try{
  if(action==='load'&&!client.hasSession())return
  if(location.origin!=='https://orbit-echo.pages.dev')throw {code:'local'}
  let data
  if(action==='load'||action==='refresh')data=await client.load()
  else if(action==='bind'){
   const device=barkAddress(address.value)
   if(!device)throw {code:'invalid_device'}
   address.value=''
   data=await client.bind(device,prefs.value,crypto.randomUUID())
   note.value=t('已绑定，只提醒之后的新动态。','Connected for future notifications.')
  }else if(action==='save'){
   data=await client.save(prefs.value,version)
   note.value=t('提醒设置已保存。','Alert settings saved.')
  }else if(action==='delete'){
   data=await client.unsubscribe()
   note.value=t('已退订重置与发卡提醒。','Unsubscribed from reset and card alerts.')
  }else if(action==='test'){
   await client.test(crypto.randomUUID())
   nextTest.value=Date.now()+600000
   note.value=t('测试已排队，可刷新推送记录查看进度。','Test queued. Refresh recent notifications to check its status.')
   return
  }
  // A history refresh must preserve both the draft and its original edit version.
  if(action==='refresh'){
   if(data?.bound===false||!client.hasSession())throw {code:'session_expired'}
   if(!data?.bound||!Array.isArray(data.receipts))throw {code:'unavailable'}
   receipts.value=recentReceipts(data.receipts)
   return
  }
  receipts.value=recentReceipts(data?.receipts)
  retry.value=false
  bound.value=!!data?.bound
  if(!bound.value)historyOpen.value=false
  if(data?.settings)prefs.value={...prefs.value,resetAlerts:data.settings.resetAlerts,language:data.settings.language,...data.options}
  version=data?.version
  nextTest.value=Date.parse(data?.testAvailableAt)||null
 }catch(e){
  const expired=e.code==='session_expired'||(bound.value&&!client.hasSession())
  if(expired){bound.value=false;historyOpen.value=false;receipts.value=[]}
  if(action==='refresh'&&!expired){refreshFailed.value=true;return}
  retry.value=!expired&&(action==='load'||e.code==='preferences_changed')
  error.value=t(...(Object.hasOwn(errors,e.code)?errors[e.code]:errors.unavailable))
 }finally{pending.value=''}
}
onMounted(()=>request('load'))
</script>
<template>
 <p v-if="!bound&&pending!=='load'" class="intro">{{t('换浏览器后原订阅仍有效。用同一地址重新绑定即可管理。','Your alerts continue in a new browser. Reconnect with the same address to manage them.')}}</p>
 <div v-if="pending==='load'" class="loading"><LoaderCircle class="spin" :size="18"/>{{t('检查订阅…','Checking…')}}</div>
 <form v-else-if="!retry" @submit.prevent="request(bound?'save':'bind')">
  <fieldset :disabled="!!pending">
   <div class="bound" v-if="bound"><CircleCheck :size="18"/>{{t('当前浏览器已关联设备','Device connected in this browser')}}</div>
   <template v-else>
    <label class="field-label" for="codex-bark">{{t('Bark 推送地址','Bark push address')}}</label>
    <div class="address"><Smartphone :size="18"/><input id="codex-bark" v-model="address" type="password" required maxlength="512" autocomplete="new-password" autocapitalize="none" spellcheck="false" placeholder="https://api.day.app/••••••••" @keydown.enter.prevent></div>
    <p class="assist">{{t('绑定后将保存以下设置，管理权限转到当前浏览器。','Connecting saves these settings and transfers control to this browser.')}}</p>
   </template>
   <div class="field-label">{{t('提醒类型','Alert types')}}</div>
   <div class="choices cats">
    <label :class="{picked:prefs.resetAlerts}"><input type="checkbox" v-model="prefs.resetAlerts"><i><Check v-if="prefs.resetAlerts" :size="13"/></i>{{t('Codex 重置动态','Codex resets')}}</label>
    <label v-for="k in ['codexCards','claudeCards']" :key="k" :class="{picked:prefs[k]}"><input :id="k" type="checkbox" v-model="prefs[k]"><i><Check v-if="prefs[k]" :size="13"/></i>{{k==='codexCards'?t('Codex 重置卡','Codex cards'):t('Claude 重置卡','Claude cards')}}</label>
   </div>
   <div v-if="prefs.resetAlerts" class="langrow"><label for="lead-time">{{t('重置前提醒','Before a reset')}}</label>
    <select id="lead-time" v-model.number="prefs.leadMinutes"><option v-for="n in [0,10,15,30,60]" :key="n" :value="n">{{n?n+t(' 分钟',' min'):t('关闭','Off')}}</option></select>
   </div>
   <p v-if="prefs.resetAlerts" class="assist">{{t('计划公布和确认完成时分别提醒。','Plan and completion alerts are separate.')}}{{prefs.leadMinutes?t('临近提醒会与短预告合并。Tibo 临时给出剩余时间时会立即提醒，每轮一次。提前完成或取消时跳过。',' Late announcements double as reminders. If Tibo replies with the minutes left, you get one reminder right away. No reminder after a reset or cancellation.'):''}}</p>
   <p v-if="prefs.codexCards||prefs.claudeCards" class="assist">{{t('发卡提醒仅转达公告，到账请查账号。','Card alerts cover public offers. Check your account for credits.')}}</p>
   <div class="langrow"><label for="codex-language">{{t('推送语言','Alert language')}}</label><select id="codex-language" v-model="prefs.language"><option value="zh">简体中文</option><option value="en">English</option></select></div>
   <p class="assist" v-if="!prefs.resetAlerts&&!prefs.codexCards&&!prefs.claudeCards">{{bound?t('保存后暂停重置与发卡提醒。','Saving pauses reset and card alerts.'):t('请至少选择一种提醒。','Choose at least one alert type.')}}</p>
   <p class="assist small"><LockKeyhole :size="14"/>{{t('设备密钥加密保存。退订不影响 AI 动态。','Device keys are encrypted. Unsubscribing won’t affect AI alerts.')}}</p>
   <div class="submit-row">
    <button class="primary" type="submit" :disabled="!bound&&(!address.trim()||(!prefs.resetAlerts&&!prefs.codexCards&&!prefs.claudeCards))"><Bell :size="16"/>{{bound?t('保存设置','Save settings'):t('绑定并保存','Connect and save')}}</button>
    <button v-if="bound" class="secondary" type="button" @click="request('test')"><Send :size="15"/>{{t('测试通知','Send test')}}</button>
   </div>
   <p class="assist" v-if="bound&&!client.isPersistent()">{{t('浏览器阻止了本地存储，关闭窗口后需要重新绑定才能管理。','Storage is blocked. Reconnect next time to manage settings.')}}</p>
   <p class="assist" v-if="bound&&nextTest>Date.now()">{{t('下次测试','Next test')}} · {{zonename}} {{stamp(new Date(nextTest).toISOString())}}</p>
  </fieldset>
 </form>
 <p v-if="error||note" role="status" :class="['outcome',{error}]">{{error||note}}</p>
 <button v-if="retry" class="secondary" @click="request('load')">{{t('重新加载','Reload')}}</button>
 <template v-else-if="bound&&pending!=='load'">
   <section class="receipts">
    <div class="receipts-head">
     <button type="button" :aria-expanded="historyOpen" aria-controls="codex-receipts" @click="historyOpen=!historyOpen">
      {{t('最近推送记录','Recent notifications')}}<ChevronDown :size="15" aria-hidden="true"/>
     </button>
     <button v-if="historyOpen" class="refresh" type="button" :aria-disabled="!!pending" @click="request('refresh')">
      <RefreshCw :size="14" :class="{spin:pending==='refresh'}" aria-hidden="true"/>{{t('刷新','Refresh')}}
     </button>
    </div>
    <div v-show="historyOpen" id="codex-receipts" aria-live="polite" :aria-busy="pending==='refresh'">
     <p v-if="refreshFailed" class="error">{{t('刷新失败，请稍后重试。','Could not refresh. Try again later.')}}</p>
     <template v-if="receipts.length">
      <ol>
       <li v-for="(row,i) in receipts" :key="i">
        <span>{{t(...row.kind)}}</span>
        <span :class="row.state">{{t(...row.label)}}</span>
        <time v-if="row.updatedAt" :datetime="row.updatedAt">{{stamp(row.updatedAt)}}</time>
       </li>
      </ol>
      <p class="assist">{{t('以上为'+zonename+'时间。Bark 仅确认接受请求，是否收到请查看手机。','Times in '+zonename+'. Bark confirms acceptance. Check your phone for delivery.')}}</p>
     </template>
     <p v-else-if="!refreshFailed" class="assist">{{t('暂无推送记录。','No recent notifications.')}}</p>
    </div>
   </section>
   <fieldset class="unsub" :disabled="!!pending">
    <button v-if="!confirming" type="button" @click="confirming=true">{{t('退订重置与发卡提醒','Unsubscribe from reset and card alerts')}}</button>
    <template v-else><button type="button" @click="confirming=false">{{t('取消','Cancel')}}</button><button type="button" class="danger" @click="request('delete')">{{t('确认退订并删除地址','Confirm and remove address')}}</button></template>
   </fieldset>
 </template>
</template>
<style scoped>
.bound{margin-top:16px}
.receipts{border-top:1px solid var(--line);margin-top:14px;font-size:13px}
.receipts-head{display:flex;align-items:center;justify-content:space-between;gap:6px}
.receipts-head button{min-height:40px;font-weight:600;gap:5px}
.receipts-head [aria-expanded=true] svg{transform:rotate(180deg)}
.receipts-head .refresh,.receipts .sent{color:var(--blue)}
.refresh[aria-disabled=true]{cursor:default;opacity:.6}
.receipts ol{padding:0;margin:0;list-style:none}
.receipts li{display:grid;grid-template-columns:1fr auto;align-items:center;gap:6px;padding:8px 0;border-top:1px solid var(--line)}
.receipts li span:nth-child(2){justify-self:end;font-weight:550}
.receipts li time{font-size:12px;margin:0;color:var(--soft);font-variant-numeric:tabular-nums}
.receipts .failed{color:#bb3448}
html[data-theme=dark] .receipts .failed{color:#ff99a8}
.receipts p{font-size:12px;margin-top:2px;line-height:1.55}
@media(min-width:545px){
 .receipts li{grid-template-columns:1fr 1fr auto}
 .receipts li span:nth-child(2){justify-self:start}
}
@media(max-width:544px){
 .receipts li time{grid-column:1/-1}
 .submit-row button{padding-inline:6px;font-size:13px;gap:5px}
 .unsub button{white-space:normal}
 .langrow,.submit-row,.field-label,.small,.unsub{margin-top:12px}
}
</style>
