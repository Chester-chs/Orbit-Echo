<script setup>
import {computed,ref} from 'vue'
import {BookOpen, ChartNoAxesColumn, Activity, GitFork,ArrowUpRight,Star,ChevronLeft,ChevronRight,ChevronDown} from '@lucide/vue'
import {t,lang,zone,brands,zonename,clock,shortDate} from '../ui.js'
import {dayKey} from '../calendar.mjs'
import {editions,openEdition} from './briefs.mjs'
import ModelCompare from './ModelCompare.vue'
import Share from '../Share.vue'
const props=defineProps(['items','now','services','projects'])
defineEmits(['detail'])
const tab=ref(-1)
const tabs=computed(()=>[[BookOpen,t('每日简报','Daily brief')],[ChartNoAxesColumn,t('模型对比','Models')],[Activity,t('服务状态','Status')],[GitFork,t('GitHub 热门','GitHub')]])
const labels=computed(()=>({operational:t('正常','Operational'),degraded:t('性能下降','Degraded'),partial:t('部分故障','Partial outage'),major:t('重大故障','Major outage'),maintenance:t('维护中','Maintenance'),unknown:t('暂不可用','Unknown')}))
const today=computed(()=>dayKey(props.now,zone.value))
const issuesList=computed(()=>editions(props.items,today.value))
const picked=ref('')
const brief=computed(()=>openEdition(issuesList.value,picked.value,today.value))
// Following the latest edition keeps it current when new entries arrive.
function openDay(date){picked.value=date===issuesList.value[0]?.date?'':date}
const briefState=computed(()=>!brief.value.date?t('暂无收录','No entries yet'):
 brief.value.today?t('今日简报','Today’s edition'):
 brief.value.latest?t('今天暂无收录，以下为最近一期','No entries today. Showing the latest edition.'):t('往期简报','Past edition'))
const intro=x=>x.intro?.[lang.value]||x.description
const states=computed(()=>props.services?.items?.map(s=>({...s,status:props.now-Date.parse(props.services.asOf)>900000?'unknown':s.status}))||[])
const issues=computed(()=>states.value.some(s=>!['operational','unknown'].includes(s.status)))
</script>
<template>
 <section class="oe-explore stream card">
  <div class="oe-tools">
   <button v-for="([icon,title],i) in tabs" :key="i" :aria-expanded="tab===i" @click="tab=tab===i?-1:i"><component :is="icon" :size="17"/>{{title}}<i v-if="i===2&&issues"></i></button>
  </div>
  <div class="oe-content" v-if="tab>=0">
   <template v-if="tab===0">
    <div class="oe-issue">
     <div class="oe-pager">
      <button class="oe-step" :disabled="!brief.older" :aria-label="t('上一期','Previous edition')" :title="t('上一期','Previous edition')" @click="openDay(brief.older)"><ChevronLeft :size="18"/></button>
      <label class="oe-date"><select :value="brief.date" :aria-label="t('选择简报日期','Choose an edition')" @change="openDay($event.target.value)">
       <option v-for="e in issuesList" :key="e.date" :value="e.date">{{shortDate(e.date,true)}} · {{t(e.items.length+' 条',e.items.length+(e.items.length===1?' entry':' entries'))}}</option>
      </select><ChevronDown :size="14"/></label>
      <button class="oe-step" :disabled="!brief.newer" :aria-label="t('下一期','Next edition')" :title="t('下一期','Next edition')" @click="openDay(brief.newer)"><ChevronRight :size="18"/></button>
     </div>
     <p class="oe-state" role="status">{{briefState}}</p>
     <button v-if="!brief.latest" class="oe-latest" @click="openDay('')">{{t('返回最新一期','Back to latest')}}</button>
     <Share v-if="brief.items.length" :title="t('星轨每日简报','Orbit Echo daily brief')" :label="shortDate(brief.date,true)" :text="brief.items.map(x=>x.title[lang]).join('\n')" url="https://orbit-echo.pages.dev/"/>
    </div>
    <button class="oe-line oe-brief" v-for="x in brief.items" :key="x.id" @click="$emit('detail',x)">
     <b>{{brands[x.org]}}</b><span><strong>{{x.title[lang]}}</strong><small>{{x.summary[lang]}}</small></span><ArrowUpRight :size="15"/>
    </button>
   </template>
   <ModelCompare v-else-if="tab===1" :zh="lang==='zh'"/>
   <template v-else-if="tab===2">
    <div class="oe-meta">{{t('官方状态页','Official status pages')}} · {{services?.asOf?clock(services.asOf)+' '+zonename:t('暂无数据','Unavailable')}}</div>
    <a v-for="x in states" :key="x.id" class="oe-line" :href="x.url" rel="noopener noreferrer" target="_blank"><span><strong>{{x.name}}</strong><small>{{x.scope[lang]}}</small></span><em :class="x.status">{{labels[x.status]}}</em><ArrowUpRight :size="15"/></a>
   </template>
   <template v-else>
    <div v-if="projects" class="oe-meta">{{t('近 30 天新建的 AI 主题仓库 · 按总星数排序','New AI repositories in 30 days · total stars')}} · {{projects.snapshot?t('备用快照','Saved snapshot'):t('更新于','Updated')}} {{projects.asOf.slice(0,10)}}</div>
    <p v-else>{{t('项目数据暂不可用','Projects unavailable')}}</p>
    <a v-for="x in projects?.items" :key="x.name" class="oe-line" :href="x.url" rel="noopener noreferrer" target="_blank"><span><strong>{{x.name}}</strong><small>{{[x.language||'GitHub',intro(x)].filter(Boolean).join(' · ')}}</small></span><b><Star :size="13"/> {{x.stars.toLocaleString()}}</b><ArrowUpRight :size="15"/></a>
   </template>
  </div>
 </section>
</template>
<style scoped>
.oe-explore{margin-top:18px;padding:6px;overflow:visible}
.oe-tools{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
.oe-tools button{display:flex;align-items:center;justify-content:center;gap:9px;border-radius:14px;font-weight:550;font-size:14px;min-height:45px}
.oe-tools button svg,.oe-line b,.oe-line>svg{color:var(--blue)}.oe-tools i{background:#ed8156;width:7px;height:7px;border-radius:50%}
.oe-tools button[aria-expanded=true],.oe-tools button:hover,.oe-line:hover{background:#598af218;color:var(--blue)}
.oe-content{padding:18px 20px 12px}.oe-line,.oe-meta{display:flex;align-items:center;justify-content:space-between;gap:14px;width:100%;text-align:left}
.oe-line{padding:14px 6px;border-top:1px solid var(--line);font-size:14px;white-space:normal}
.oe-line span{flex:1;min-width:0;overflow-wrap:anywhere}.oe-line small,.oe-meta{display:block;color:var(--soft);line-height:1.55;font-size:13px}.oe-meta{margin-bottom:10px}.oe-line small{margin-top:4px}.oe-line b{display:flex;align-items:center;gap:5px;font-size:12px;min-width:64px}.oe-line em{font-size:13px;font-style:normal;color:#c7682d}.oe-line .operational{color:#118461}.oe-line .unknown{color:var(--soft)}
:global(html[data-theme=dark] .oe-line .operational){color:#75e7c1}
:global(html[data-theme=dark] .oe-line em:not(.operational,.unknown)){color:#ffb27c}
@media(max-width:680px){.oe-tools button{font-size:12px;gap:4px;flex-direction:column;min-height:55px}.oe-content{padding:12px 6px}.oe-line{gap:7px}.oe-line b{min-width:0}.oe-line small,.oe-meta{font-size:12px}.oe-line>svg{display:none}}
.oe-issue{display:flex;align-items:center;gap:6px 14px;flex-wrap:wrap;margin-bottom:12px}
.oe-pager{display:flex;align-items:center;gap:2px;border-radius:30px;box-shadow:inset 0 0 0 1px var(--line);padding:2px}
.oe-step{display:grid;place-items:center;width:36px;height:36px;border-radius:50%;color:var(--blue)}.oe-step:hover:not(:disabled){background:#598af21f}
.oe-date{position:relative;display:flex;align-items:center;font-size:14px;font-weight:600}
.oe-date select{appearance:none;height:36px;padding:0 24px 0 8px;border-radius:10px;font-variant-numeric:tabular-nums;cursor:pointer}
.oe-date select:focus-visible{outline:2px solid var(--blue)}.oe-date option{background:var(--bg);color:var(--ink,#172849)}.oe-date svg{position:absolute;right:6px;pointer-events:none;color:var(--soft)}
.oe-state{color:var(--soft);font-size:13px;margin-right:auto}.oe-latest{color:var(--blue);font-size:13px;font-weight:550;min-height:36px;padding:0 8px;border-radius:10px}.oe-latest:hover{background:#598af218}
.oe-brief small{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
@media(max-width:680px){.oe-issue{gap:4px 6px}.oe-pager{flex:1 0 100%;justify-content:space-between}.oe-date{font-size:14px}.oe-step{width:40px;height:40px}.oe-state{font-size:12px;flex:1;min-width:0}.oe-brief{align-items:flex-start}.oe-line.oe-brief b{min-width:58px;padding-top:2px}}
@media(max-width:680px){
 .oe-pager{min-width:0}
 .oe-step{flex:none}
 .oe-date{min-width:0}
 .oe-date select{min-width:0;width:100%}
}
@media(max-width:350px){
 .oe-date select{font-size:13px;padding-inline:3px 19px}
 .oe-date svg{right:2px}
}
</style>
