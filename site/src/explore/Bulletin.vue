<script setup>
import {computed} from 'vue'
import {ArrowUpRight,ChevronDown,Ticket} from '@lucide/vue'
import {icons,t,zone,zonename} from '../ui.js'
import {formatTime} from '../../../src/lib/domain.mjs'
import Share from '../Share.vue'
const props=defineProps({now:Number,cards:Array,codex:Boolean})
const emit=defineEmits(['subscribe'])
const source='https://support.claude.com/en/articles/19096155-holiday-2026-usage-promotion'
const active=computed(()=>props.now>=Date.parse('2026-12-21T19:00Z')&&props.now<Date.parse('2027-01-04T00:00Z'))
const stamp=value=>formatTime(new Date(value).toISOString(),'en',zone.value)+' · '+zonename.value
const title=computed(()=>t('Claude 节日用量翻倍','Claude holiday usage doubled'))
const end=computed(()=>stamp('2027-01-04T00:00:00Z'))
const fresh=computed(()=>props.cards?.filter(c=>props.now-c.seenAt<7*86400000&&!(props.now>=(c.expiresAt??Infinity)))||[])
</script>
<template>
 <details class="oe-bulletin" v-if="active||fresh.length||codex">
  <summary>
   <img v-if="active&&!codex" :src="icons.claude" alt=""/><Ticket v-else :size="19"/>
   <b>{{codex?t('重置卡','Reset cards'):t('重要消息','Important')}}</b>
   <strong>{{codex?(cards?.length?t('查看发放公告','View offers'):t('发放记录与订阅','Offers and alerts')):active?title:t('新重置卡公告','New reset offer')}}</strong>
   <span v-if="active&&!codex">{{t('截至 ','Until ')}}{{end}}</span><ChevronDown class="chev" :size="16"/>
  </summary>
  <div class="bulletin-body">
   <template v-if="active&&!codex">
    <p>{{t('符合条件的 Pro、Max、Ultra、Team 和按席位计费的 Enterprise 套餐，五小时与每周额度按一半消耗，覆盖 Claude 和 Claude Code。API、额外用量和积分不参与。','Eligible Pro, Max, Ultra, Team and seat-based Enterprise plans use half the usual five-hour and weekly allowance in Claude and Claude Code. API and usage credits are excluded.')}}</p>
    <p>{{t('账号或组织需在 ','Account or organization must have been created before ')}}{{stamp('2026-12-21T18:00Z')}}{{t(' 前创建。活动已自动生效，部分套餐和组织除外。另赠的单次重置卡已于 ',' (exclusions apply). The separate one-time reset expired at ')}}{{stamp('2026-12-25T07:59Z')}}{{t(' 到期。','.')}}</p>
    <a :href="source" target="_blank" rel="noopener noreferrer">{{t('Claude 官方说明','Claude Help Center')}} <ArrowUpRight :size="14"/></a>
    <Share :title="title" :text="t('符合条件的套餐在活动期间按一半消耗用量。活动截止 ','Eligible plans count usage at half the usual rate. Ends ')+end" :url="source" :label="t('重要消息','Important update')" :subtitle="t('具体资格以 Claude 官方说明为准。','Check Claude’s official terms for eligibility.')"/>
   </template>
   <template v-else-if="codex">
    <p>{{t('重置卡需自行使用。下方仅列公开公告，资格、是否到账和可用期限请在个人用量页确认。','Reset cards require redemption. Check your own usage page for eligibility, balance and expiry.')}}</p>
    <a href="https://help.openai.com/en/articles/20001498-how-resets-work-in-codex" target="_blank" rel="noopener noreferrer">Codex <ArrowUpRight :size="14"/></a>
    <a href="https://support.claude.com/en/articles/17007452-what-is-a-limit-reset" target="_blank" rel="noopener noreferrer">Claude <ArrowUpRight :size="14"/></a>
   </template>
   <div v-for="item in (codex?cards:fresh)" :key="item.url" class="grant">
    <a :href="item.url" target="_blank" rel="noopener noreferrer">{{item.provider}} · {{t('发卡公告','Reset offer')}} <ArrowUpRight :size="14"/></a><span>{{item.provider==='Claude'?t('收录于 ','Indexed '):''}}{{stamp(item.seenAt)}}</span>
   </div>
   <div v-if="codex" class="grant"><a :href="source" target="_blank" rel="noopener noreferrer">{{t('Claude 节日重置卡','Claude holiday reset')}} <ArrowUpRight :size="14"/></a><span>{{t('已过期','Expired')}} · {{stamp('2026-12-25T07:59Z')}}</span></div>
   <button v-if="codex" @click="emit('subscribe')">{{t('设置发卡通知','Set card alerts')}} →</button>
  </div>
 </details>
</template>
<style scoped>
.oe-bulletin{font-size:14px;line-height:1.55;margin:0 0 16px;background:linear-gradient(115deg,#ffc48826,#f4b9aa17 60%,#6995ff0a);border:1px solid #c9764047;border-radius:17px;overflow:hidden}
summary{list-style:none;display:flex;align-items:center;gap:12px;padding:13px 20px;cursor:pointer}
summary::-webkit-details-marker{display:none}summary img{width:21px;height:21px}summary b{font-size:12px;font-weight:650}summary strong{font-weight:620;border-left:1px solid #a2949159;padding-left:14px}summary span,.grant span{font-size:12px;color:var(--soft);margin-left:auto}
.chev{margin-left: auto}summary span+.chev{margin-left:0}
details[open] .chev{transform:rotate(180deg)}
.bulletin-body{padding:0 20px 16px;font-size:13px;line-height:1.75}
.bulletin-body p{margin-bottom:8px;max-width:90ch}.bulletin-body a,.bulletin-body button{display:inline-flex;color:var(--blue);align-items:center;gap:5px;min-height:34px;margin-right:16px}
.grant{display:flex;align-items:center;gap:4px;flex-wrap:wrap;border-top:1px solid var(--line);padding-block:5px}
@media(max-width:650px){summary{display:grid;grid-template-columns:20px 1fr 16px;gap:2px 10px;padding:11px 14px}summary b{display:none}summary strong{border:none;padding:0;font-size:13px}summary span{grid-area:2/2/3/4;margin:0;font-size:11px}.chev{grid-area:1/3}.bulletin-body{padding:0 14px 12px}.grant span{width:100%;margin:0}}
</style>
