<script setup>
import {ref,computed} from 'vue'
import {ArrowUpRight} from '@lucide/vue'
import {icons} from '../ui.js'
import {snapshot,studies,compareRows} from './models.mjs'
const props=defineProps({zh:Boolean})
const active=ref(0), cheap=ref(false)
const study=computed(()=>studies[active.value])
const rows=computed(()=>compareRows(study.value,cheap.value))
const pick=pair=>pair[props.zh?0:1]
</script>
<template>
 <div class="compare">
  <div class="choices-bar" role="group" :aria-label="zh?'测评任务':'Benchmark task'">
   <button v-for="(item,i) in studies" :key="item.name" type="button" :aria-pressed="active===i" @click="active=i">{{pick(item.label)}}</button>
   <span>{{zh?'数据快照':'Snapshot'}} · <time :datetime="snapshot">{{snapshot}}</time></span>
  </div>
  <div aria-live="polite">
   <a class="source" :href="study.url" target="_blank" rel="noopener noreferrer">{{study.arc?'ARC Prize':'Vals AI'}} · {{study.name}} <ArrowUpRight :size="16"/></a>
   <p>{{pick(study.detail)}}</p>
  </div>
  <div class="grid labels">
   <span>{{zh?'模型':'Model'}}</span>
   <button type="button" :aria-pressed="study.arc||!cheap" @click="cheap=false">{{zh?'得分':'Score'}} {{study.arc||!cheap?'↓':''}}</button>
   <span v-if="study.arc">{{zh?'推理档位':'Effort'}}</span>
   <button v-else type="button" :aria-pressed="cheap" @click="cheap=true">{{zh?'每题成本':'Cost/test'}} {{cheap?'↑':''}}</button>
  </div>
  <div v-for="row in rows" :key="row.id" class="grid result">
   <div class="model"><img alt="" :class="row.id" :src="icons[row.id]"/>
    <a v-if="study.arc" :href="'https://arcprize.org/results/'+row.arc" target="_blank" rel="noopener noreferrer">{{row.name}} <ArrowUpRight :size="13"/></a>
    <span v-else>{{row.name}}</span>
   </div>
   <div class="score"><i aria-hidden="true"><b :style="{width:row.score+'%'}"></b></i>{{row.score.toFixed(study.arc?1:2)}}%</div>
   <span>{{study.arc?row.value:'$'+row.value.toFixed(2)}}</span>
  </div>
  <p class="note">{{study.arc?(zh?'Gemini 的高档测试未完成。各档位的推理预算不同。':'Gemini’s High run was incomplete. Reasoning budgets vary by setting.'):(zh?'成本为测评时每题的美元费用。推理档位不同，小幅分差可能来自测量误差。':'Costs are USD per test during evaluation. Reasoning settings vary and small gaps may reflect measurement noise.')}}</p>
  <a class="more-info" :href="study.arc?'https://arcprize.org/faqs':'https://www.vals.ai/research/claude-opus-sonnet-5-6-evaluation'" rel="noopener noreferrer" target="_blank">{{study.arc?(zh?'ARC Prize 测评方法':'ARC Prize methodology'):(zh?'Vals AI 研究 · 推理档位怎样影响成本和得分':'Vals AI research · Reasoning effort, cost and scores')}}<ArrowUpRight :size="14"/></a>
 </div>
</template>
<style scoped>
.compare{container-type:inline-size;overflow-wrap:anywhere;font-size:14px;line-height:1.55}
.choices-bar,.model,.score{display:flex;align-items:center;gap:10px}
.choices-bar{flex-wrap:wrap;gap:5px}
.choices-bar button{font-size:13px;min-height:36px;padding:0 14px;border-radius:22px}
.choices-bar button:hover,.choices-bar button[aria-pressed=true]{background:color-mix(in srgb,var(--blue) 11%,transparent);color:var(--blue)}
.choices-bar span{margin-left:auto;font-size:12px;color:var(--soft)}
.compare a{justify-content:flex-start;width:fit-content;gap:4px}
.compare a:hover{text-decoration:underline}
.source,.more-info{color:var(--blue);font-weight:600;margin:19px 0 6px}
p,.labels{color:var(--soft);font-size:13px}
.grid{display:grid;align-items:center;grid-template-columns:minmax(230px,1fr) minmax(0,2fr) 105px;gap:18px;font-variant-numeric:tabular-nums}
.labels{margin:13px 0 3px}
.labels button{justify-self:end;min-height:34px}
.labels button[aria-pressed=true]{color:var(--blue)}
.grid>span:last-child{text-align:right}
.result{border-top:1px solid var(--line);padding:16px 0}
.model,.score{font-weight:620}
.model img{width:23px;height:23px}
:global(html[data-theme=dark] .compare img.openai){filter:invert(1)}
.score{justify-content:flex-end}
.score i{display:block;height:7px;border-radius:8px;flex:1;background:var(--line)}
.score b{display:block;height:100%;border-radius:inherit;background:var(--blue)}
.note{margin-top:9px}
.more-info{font-size:13px;margin-top:8px}
@container(max-width:590px){
 .grid{grid-template-columns:minmax(0,1fr) 60px 73px;gap:6px;font-size:12px}
 .score i{display:none}
 .model{gap:6px;flex-wrap:wrap}
 .model img{width:17px;height:17px}
 .model :is(span,a){flex:1;min-width:65px}
 .choices-bar span{width:100%;margin-top:6px}
 .choices-bar button{padding:0 9px}
}
@container(max-width:365px){
 .choices-bar button{flex:1 1 42%}
}
@container(max-width:300px){
 .model img{display:none}
}
</style>
