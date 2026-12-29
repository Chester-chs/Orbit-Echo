<script setup>
import {computed, ref, watch} from 'vue'
import {ArrowUpRight, ChartColumn, ChevronDown, ChevronLeft, ChevronRight, Grid3x3, History} from '@lucide/vue'
import {clock, lang, monthLabel, shortDate, t, zone, zonename} from '../ui.js'
import {monthGrid, moveMonth} from '../../../src/lib/calendar.mjs'
import {formatTime} from '../../../src/lib/domain.mjs'
import {displayText} from '../../../src/lib/localized-content.mjs'
import {historyStats} from './history.mjs'
import './history.css'

const props = defineProps({feed:{type:Object, required:true}, groups:{type:Array,required:true}, mode:String})
const emit = defineEmits(['post'])
const tab = ref('timeline')
const tabs = computed(() => [
  ['timeline', History, t('重置时间轴','Reset timeline'), t('时间轴','Timeline')],
  ['patterns', ChartColumn, t('历史规律分析','Historical patterns'), t('历史规律','Patterns')],
  ['heatmap', Grid3x3, t('重置时间热力图','Reset heatmap'), t('热力图','Heatmap')]
])
function switchTab(event) {
  const index = tabs.value.findIndex(([id]) => id === tab.value)
  const target = {ArrowRight:(index+1)%3, ArrowLeft:(index+2)%3, Home:0, End:2}[event.key]
  if (target == null) return
  event.preventDefault()
  tab.value = tabs.value[target][0]
  event.currentTarget.children[target].focus()
}

const groups = computed(() => props.groups)
const labels = computed(() => ({
  automatic:t('全局重置','Global reset'), banked:t('重置卡','Reset credit'),
  mixed:t('全局与重置卡','Global + credit'), unknown:t('类型待定','Unspecified'),
  plan:t('计划发布','Plan posted'), confirmed:t('确认完成','Confirmed'), observed:t('来源实测','Observed'),
  actual:t('实际重置','Reset time'), announcement:t('公告发布','Post published'), cancelled:t('计划变更','Plan changed')
}))
const stamp = at => formatTime(new Date(at).toISOString(), lang.value, zone.value)
const excerpt = row => displayText(row, lang.value).replace(/https?:\/\/\S+/g,'').trim() || t('查看公告','View post')
const count = n => t(n + ' 条记录', n + (n === 1 ? ' record' : ' records'))
function targetTime(plan) {
  const {scheduledAt, targetKind} = plan.directive
  const prefix = targetKind === 'deadline' ? t('计划最晚','Planned by') : targetKind === 'estimate' ? t('计划约','Around') : t('计划时间','Scheduled for')
  return prefix + ' ' + formatTime(scheduledAt, lang.value, zone.value)
}
function preview(group) {
  if (group.plan) return targetTime(group.plan) + (group.latest.kind === 'plan' ? ' · ' + t('暂无完成记录','No completion recorded') : '')
  if (group.latest.kind === 'observed') return 'codex-reset.com'
  if (group.latest.record) return excerpt(group.latest.record)
  return 'Tibo · X'
}
const scope = ref('all'), limit = ref(5), expanded = ref('')
const filtered = computed(() => groups.value.filter(g => scope.value === 'all' || [scope.value,'mixed'].includes(g.scope)))
watch(scope, () => { limit.value = 5; expanded.value = '' })
function openRow(group) {
  if (group.entries.length === 1 && group.latest.record) emit('post',group.latest.record)
  else expanded.value = expanded.value === group.id ? '' : group.id
}

const basis = ref('')
const stats = computed(() => historyStats(groups.value, zone.value, basis.value))
const chartTitle = computed(() => ({
  actual:t('全局重置 · 实际重置时间','Global resets · Effective times'),
  observed:t('全局重置 · 来源实测','Global resets · Source observations'),
  announcement:t('全局重置公告 · 发布时间','Global reset posts · Publication times')
})[stats.value.basis])
const days = computed(() => Object.keys(stats.value.byDay))
const weekdays = computed(() => t(['周一','周二','周三','周四','周五','周六','周日'],['Mon','Tue','Wed','Thu','Fri','Sat','Sun']))
const hours = ['00','03','06','09','12','15','18','21','24']
const charts = computed(() => [
  {title:t('按星期分布','By weekday'), labels:weekdays.value, values:stats.value.weekdays},
  {title:t('按时段分布 · 每 3 小时','By hour · 3-hour bins'), labels:hours.slice(0,-1),
    values:hours.slice(0,-1).map((_,i) => stats.value.bins.reduce((n,row) => n + row[i].length,0))}
])
function duration(ms) {
  if (ms == null) return '—'
  if (ms < 60000) return t('不足 1 分钟','< 1 min')
  if (ms < 3600000) return Math.round(ms/60000) + t(' 分钟',' min')
  if (ms < 86400000) return Number((ms/3600000).toFixed(1)) + t(' 小时',' h')
  const d = Number((ms/86400000).toFixed(1))
  return d + t(' 天',d === 1 ? ' day' : ' days')
}

const heat = ref('hours'), selected = ref(''), viewedMonth = ref('')
const firstMonth = computed(() => days.value[0]?.slice(0,7))
const lastMonth = computed(() => days.value.at(-1)?.slice(0,7))
const month = computed(() => viewedMonth.value || lastMonth.value)
watch([heat, zone, () => stats.value.basis], () => { selected.value = ''; viewedMonth.value = '' })
function changeMonth(by) {
  viewedMonth.value = moveMonth(month.value, by)
  selected.value = ''
}
const calendar = computed(() => monthGrid(month.value, stats.value).cells)
const cells = computed(() => heat.value === 'hours'
  ? stats.value.bins.flatMap((row,d) => row.map((records,i) => ({
    key:d+'-'+i, records, title:weekdays.value[d]+' · '+hours[i]+':00–'+hours[i+1]+':00'
  })))
  : calendar.value.filter(Boolean).map(day => ({...day, title:shortDate(day.key,true)})))
const peak = computed(() => Math.max(0, ...cells.value.map(c => c.records.length)))
const intensity = n => n ? Math.ceil(n / peak.value * 4) : 0
const current = computed(() => cells.value.find(c => c.key === selected.value) ||
  (heat.value === 'hours' ? cells.value.find(c => c.records.length === peak.value)
    : cells.value.findLast(c => c.records.length)) || cells.value[0])
</script>

<template>
  <section class="cx-history stream card" :aria-label="t('重置历史','Reset history')">
    <div class="rh-head">
      <div role="tablist" :aria-label="t('重置历史','Reset history')" @keydown="switchTab">
        <button v-for="[id,icon,title,short] in tabs" :key="id" :id="'rh-tab-'+id"
          role="tab" :aria-selected="tab===id" :aria-label="title" :tabindex="tab===id?0:-1"
          aria-controls="rh-content" @click="tab=id">
          <component :is="icon" :size="16"/><span>{{title}}</span><span>{{short}}</span>
        </button>
      </div>
      <div v-if="groups.length" class="rh-options">
        <span>{{zonename}}</span>
        <select v-if="tab==='timeline'" v-model="scope" :aria-label="t('重置类型','Reset type')">
          <option value="all">{{t('全部类型','All types')}}</option>
          <option value="automatic">{{labels.automatic}}</option>
          <option value="banked">{{labels.banked}}</option>
        </select>
        <select v-else-if="stats.actualCount || stats.observedCount" :value="stats.basis" :aria-label="t('统计时间','Time basis')" @change="basis=$event.target.value">
          <option v-if="stats.observedCount" value="observed">{{t('来源实测','Source observations')}} ({{stats.observedCount}})</option>
          <option value="announcement">{{t('公告发布时间','Publication time')}}</option>
          <option v-if="stats.actualCount" value="actual">{{t('实际重置时间','Effective time')}} ({{stats.actualCount}})</option>
        </select>
      </div>
    </div>
    <div id="rh-content" role="tabpanel" tabindex="0" :aria-labelledby="'rh-tab-'+tab">
      <p v-if="!groups.length" class="rh-empty" role="status">
        {{mode==='loading'?t('正在载入历史记录','Loading history'):mode==='unavailable'?t('暂时无法获取历史记录','History unavailable'):t('暂无重置记录','No reset records')}}
      </p>
      <template v-else-if="tab==='timeline'">
        <ol class="rh-list">
          <li v-for="group in filtered.slice(0,limit)" :key="group.id" :data-scope="group.scope">
            <button class="rh-item" :aria-expanded="group.entries.length>1||!group.latest.record ? expanded===group.id : undefined" @click="openRow(group)">
              <time>{{stamp(group.latest.at)}}</time>
              <span class="rh-type">{{labels[group.scope]}}</span>
              <strong>{{labels[group.latest.kind]}}</strong>
              <span class="rh-summary"><b>{{labels[group.latest.kind]}} · </b>{{preview(group)}}</span>
              <span class="rh-open" v-if="group.entries.length>1||!group.latest.record">
                <span v-if="group.entries.length>1">{{count(group.entries.length)}}</span>
                <ChevronDown :size="16"/>
              </span>
              <ArrowUpRight v-else :size="16"/>
            </button>
            <div v-if="expanded===group.id" class="rh-events">
              <div v-for="(entry,i) in group.entries" :key="i">
                <time>{{stamp(entry.at)}}</time>
                <span>{{labels[entry.kind]}}{{entry.kind==='plan'?' · '+targetTime(entry):''}}</span>
                <button v-if="entry.record && !entry.url" @click="emit('post',entry.record)">{{t('查看公告','View post')}}<ArrowUpRight :size="14"/></button>
                <a v-else :href="entry.url" target="_blank" rel="noopener noreferrer">{{t('查看来源','Source')}}<ArrowUpRight :size="14"/></a>
              </div>
            </div>
          </li>
        </ol>
        <p v-if="!filtered.length" class="rh-empty">{{t('此类型暂无记录','No records of this type')}}</p>
        <button v-else-if="filtered.length>limit" class="rh-more" @click="limit+=10">{{t('查看更多记录','Show more records')}}<ChevronDown :size="15"/></button>
      </template>
      <p v-else-if="!stats.samples.length" class="rh-empty">{{t('暂无可统计的全局重置记录','No global reset records to analyse')}}</p>
      <div v-else class="rh-data">
        <div class="rh-caption">
          <div>
            <strong>{{chartTitle}}</strong>
            <span>{{count(stats.samples.length)}} · {{days[0]}} – {{days.at(-1)}}</span>
          </div>
          <div v-if="tab==='heatmap'" class="rh-switch">
            <button :aria-pressed="heat==='hours'" @click="heat='hours'">{{t('时段','Hours')}}</button>
            <button :aria-pressed="heat==='dates'" @click="heat='dates'">{{t('日历','Calendar')}}</button>
          </div>
        </div>
        <div v-if="tab==='patterns'" class="rh-analysis">
          <div class="rh-gap">
            <h3>{{t('间隔中位数','Median interval')}}</h3>
            <strong>{{duration(stats.median)}}</strong>
            <p v-if="stats.intervals.length">{{t('最短 ','Min ')}}{{duration(stats.intervals[0])}} · {{t('最长 ','Max ')}}{{duration(stats.intervals.at(-1))}}</p>
            <p>{{stats.intervals.length ? t('共 '+stats.intervals.length+' 个间隔', 'Intervals measured · '+stats.intervals.length) : t('样本不足，无法计算间隔','Too few records to calculate intervals')}}</p>
          </div>
          <div v-for="chart in charts" :key="chart.title" class="rh-chart">
            <h3>{{chart.title}}</h3>
            <ol>
              <li v-for="(n,i) in chart.values" :key="i">
                <b>{{n}}</b><i :style="{height:n/Math.max(...chart.values)*66+'px'}"></i><span>{{chart.labels[i]}}</span>
              </li>
            </ol>
          </div>
        </div>
        <div v-else class="rh-heat">
          <div>
            <div v-if="heat==='hours'" class="rh-matrix">
              <span></span><span v-for="h in hours.slice(0,-1)" :key="h">{{h}}</span>
              <template v-for="(cell,i) in cells" :key="cell.key">
                <span v-if="i%8===0">{{weekdays[i/8]}}</span>
                <button :data-level="intensity(cell.records.length)" :aria-pressed="cell.key===current.key"
                  :title="cell.title+' · '+count(cell.records.length)" :aria-label="cell.title+' · '+count(cell.records.length)"
                  @click="selected=cell.key">{{cell.records.length || ''}}</button>
              </template>
            </div>
            <template v-else>
              <div class="rh-month">
                <button :disabled="month<=firstMonth" :aria-label="t('上个月','Previous month')" @click="changeMonth(-1)"><ChevronLeft :size="16"/></button>
                <strong>{{monthLabel(month)}}</strong>
                <button :disabled="month>=lastMonth" :aria-label="t('下个月','Next month')" @click="changeMonth(1)"><ChevronRight :size="16"/></button>
              </div>
              <div class="rh-matrix rh-calendar">
                <span v-for="d in weekdays" :key="d">{{d}}</span>
                <template v-for="(day,i) in calendar" :key="day?.key || i">
                  <button v-if="day" :data-level="intensity(day.records.length)" :aria-pressed="day.key===current.key"
                    :title="day.key+' · '+count(day.records.length)" :aria-label="day.key+' · '+count(day.records.length)"
                    @click="selected=day.key">{{day.day}}</button>
                  <span v-else></span>
                </template>
              </div>
            </template>
            <div class="rh-scale">
              <span>{{heat==='hours'?t('每格 3 小时','3 hours per cell'):t('每日记录','Records per day')}}</span>
              <template v-if="peak">0 <i v-for="n in 5" :key="n" :data-level="n-1"></i> {{peak}}</template>
              <span v-else>{{t('当月暂无记录','No records this month')}}</span>
            </div>
          </div>
          <div class="rh-selection">
            <h3 aria-live="polite">{{current.title}} <small>{{count(current.records.length)}}</small></h3>
            <div>
              <div v-for="row in [...current.records].reverse()" :key="row.id" class="rh-sample">
                <button v-if="row.record" @click="emit('post',row.record)">
                  <time>{{heat==='dates'?clock(row.at):stamp(row.at)}}</time>
                  <span>{{excerpt(row.record)}}</span><ArrowUpRight :size="15"/>
                </button>
                <a v-if="row.kind==='observed'" :href="row.url" target="_blank" rel="noopener noreferrer"
                  :title="'codex-reset.com · '+row.id" :aria-label="t('查看实测来源','View observation source')+' · '+stamp(row.at)">
                  {{t('来源','Source')}}<ArrowUpRight :size="13"/>
                </a>
              </div>
              <p v-if="!current.records.length">{{t('未收录相关记录','No records in this period')}}</p>
            </div>
          </div>
        </div>
        <p class="rh-note">
          <template v-if="stats.basis==='observed'">
            {{t('每轮取 codex-reset.com 首次观测到全局重置的时间。个人额度到账时间可能不同。','Each sample marks the first time codex-reset.com observed a global reset. Your quota may update at a different time.')}}
            {{t('仅统计有实测记录的轮次，期间可能有遗漏。','Gaps may include resets without observations.')}}
            <span v-if="feed.observationsCached">{{t('当前显示此前缓存的观测记录。','Showing previously cached observations.')}}</span>
          </template>
          <template v-else>
            <span v-if="!stats.actualCount">{{t('尚未收录确切的生效时间。','No effective times are available.')}}</span>
            <span v-else-if="stats.basis==='announcement' && stats.actualCount===1">{{t('仅一条记录注明了生效时间。','Only one record includes an effective time.')}}</span>
            {{stats.basis==='actual' ? t('仅统计有明确生效时间的全局重置。','Only global resets with a recorded effective time are included.')
              : t('每组取首条全局重置公告的发布时间，实际重置时间可能不同。','Each group uses its first global reset post. The reset itself may occur at a different time.')}}
            {{t('不含单独的计划和重置卡。','Plans without a reset post and credit-only grants are excluded.')}}
          </template>
        </p>
      </div>
    </div>
  </section>
</template>
