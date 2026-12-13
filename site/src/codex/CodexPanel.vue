<script setup>
import {computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch} from 'vue'
import {
  Activity, ArrowRight, ArrowUpRight, Bell, BellRing, CalendarDays, ChevronDown,
  ChevronLeft, ChevronRight, Clock3, ExternalLink, History, Monitor, RefreshCw, Search, X
} from '@lucide/vue'
import Surface from '../glass/Surface.vue'
import {icons, lang, zone, zones, zonename, t, shortDate, monthLabel, clock, savePref} from '../ui.js'
import {dayKey, monthGrid, moveMonth, resetOverview} from '../../../src/lib/calendar.mjs'
import {formatTime} from '../../../src/lib/domain.mjs'
import {latestResetInfo, resetTimeLabel} from '../../../src/lib/latest-reset.mjs'
import {getResetPlanState, formatPlanCountdown} from '../../../src/lib/reset-plan.mjs'
import {chineseText, displayText, localizedWindow} from '../../../src/lib/localized-content.mjs'
import {createWebMonitor, canUsePageNotifications} from '../../../src/lib/web-alerts.mjs'
import {overviewMessages} from '../../../src/lib/overview-i18n.js'
import {
  createCodexLoader, collectPosts, resetRecords, indexPosts, filterPosts, currentForecast,
  effectiveMode, loadForecastArchive, clockParts, wallInstants, fixedZones
} from './codex-data.mjs'
import './codex.css'

const props = defineProps({active: {type: Boolean, default: true},linkedRecord:String})
let initialRecord = props.linkedRecord
const emit = defineEmits(['subscribe'])
const c = key => overviewMessages[lang.value][key]
const stamp = value => formatTime(typeof value === 'number' ? new Date(value).toISOString() : value, lang.value, zone.value)
const labels = computed(() => ({
  automatic: t('全局重置','Global reset'), banked: t('重置券','Reset credit'),
  mixed: t('全局重置与重置券','Global + credit'), unknown: t('重置公告','Reset post'),
  scheduled: t('重置计划','Scheduled reset'), forecastSignal: t('预测线索','Forecast signal'),
  post: t('其他动态','Other post')
}))
const label = row => labels.value[row.resetTypes?.length > 1 ? 'mixed' : row.type] || labels.value.post
const tag = row => ({automatic:'project',banked:'access',scheduled:'model',forecastSignal:'feature'})[row.type]

let storage
try { storage = window.sessionStorage } catch {}
const load = createCodexLoader(fetch, storage)
const now = ref(Date.now())
const snapshot = shallowRef({mode:'loading',feed:{records:[]},checkedAt:null})
const loading = ref(false)
const feed = computed(() => snapshot.value.feed)
const mode = computed(() => effectiveMode(snapshot.value, now.value))
const stale = computed(() => ['cached','stale','unavailable'].includes(mode.value))
const status = computed(() => {
  if (loading.value) return t('正在刷新','Refreshing')
  const checked = feed.value.lastPolledAt || snapshot.value.checkedAt
  const state = {
    live:t('已同步','Synced'), cached:t('离线缓存','Cached'), stale:t('来源延迟','Delayed'),
    degraded:t('部分来源延迟','Partial'), unavailable:t('同步失败','Unavailable')
  }[mode.value] || t('正在载入','Loading')
  return checked ? state + ' · ' + clock(checked) : state
})
const posts = computed(() => collectPosts(feed.value))
const overview = computed(() => resetOverview(resetRecords(feed.value), zone.value))
const latest = computed(() => latestResetInfo(overview.value.records, posts.value, feed.value.resetConfirmation))
const latestTime = computed(() => latest.value && resetTimeLabel(latest.value.at, now.value, lang.value, zone.value))
const latestTitle = computed(() => {
  const basis = latest.value?.basis
  if (basis === 'announcement') return c('announcementTime')
  if (basis === 'confirmed') return t('最近重置确认','Last reset confirmed')
  if (basis === 'observed') return t('最近观测到的重置','Last reset observed')
  return c('latestReset')
})
const plan = computed(() => {
  if (!posts.value.some(row => row.type === 'scheduled')) return null
  const state = getResetPlanState(posts.value, now.value, feed.value.resetConfirmation)
  return state?.showCard ? state : null
})
const upcoming = computed(() => ['scheduled','awaiting'].includes(plan.value?.phase))
const planDay = computed(() => upcoming.value ? dayKey(plan.value.scheduledAt, zone.value) : null)
const phaseTitle = computed(() => ({
  scheduled:plan.value?.before ? t('距最晚重置时间','Time until deadline') : t('距计划重置时间','Time until planned reset'),
  awaiting:t('等待完成确认','Awaiting confirmation'), completed:t('重置已确认','Reset confirmed'),
  observed:t('已观测到重置','Reset observed'), cancelled:t('计划已变更','Plan changed')
})[plan.value?.phase])
const forecast = computed(() => currentForecast(snapshot.value, now.value))
const forecastText = row => lang.value === 'zh' ? chineseText(row.basis, row.basisZh) : row.basis
const archive = shallowRef([])
const archiveState = ref('')
async function showArchive() {
  openDialog('archive')
  if (archiveState.value === 'loading') return
  archiveState.value = 'loading'
  try {
    archive.value = await loadForecastArchive()
    archiveState.value = 'ready'
  } catch { archiveState.value = 'error' }
}

const today = computed(() => dayKey(now.value, zone.value))
const latestDay = computed(() => dayKey(overview.value.latest?.postedAt, zone.value))
const selected = ref('')
const month = ref(today.value.slice(0,7))
const calendar = computed(() => monthGrid(month.value, overview.value, today.value, plan.value, zone.value))
const dayRecords = computed(() => overview.value.byDay[selected.value] || [])
let calendarTouched = false
watch([latestDay, planDay, zone], () => {
  if (!calendarTouched) month.value = (planDay.value || latestDay.value || today.value).slice(0,7)
})
function selectMonth(target) {
  if (target >= '2000-01' && target <= '2100-12') {
    calendarTouched = true
    selected.value = ''
    month.value = target
  }
}
function inspectDay(date) {
  selectMonth(date.slice(0,7))
  selected.value = date
  openDialog('day')
}

const filters = computed(() => [
  ['all', t('全部推文','All posts')], ['reset', t('重置公告','Resets')],
  ['forecastSignal', t('预测线索','Signals')], ['post', t('其他动态','Other')]
])
const query = ref(''), filter = ref('all'), limit = ref(6)
const indexed = computed(() => indexPosts(posts.value, zone.value))
const filtered = computed(() => filterPosts(indexed.value, filter.value, query.value))
watch([filter, query], () => { limit.value = 6 })

const dialog = ref(null), modal = ref(''), detail = shallowRef(null)
const dialogTitle = computed(() => ({
  post:detail.value ? label(detail.value) : '', day:selected.value ? shortDate(selected.value,true) : '',
  time:t('时区换算','Time converter'), alerts:t('网页提醒','Page notifications'),
  archive:t('历史预测','Forecast history'), forecast:t('预测依据','Forecast details'),
  sources:t('数据来源','Data sources')
})[modal.value])
async function openDialog(name, row = null) {
  modal.value = name
  detail.value = row
  await nextTick()
  if (!props.active || !dialog.value) return
  if (!dialog.value.open) dialog.value.showModal()
  dialog.value.scrollTop = 0
  dialog.value.querySelector('.close')?.focus({preventScroll:true})
}
function closeDialog() {
  dialog.value?.close()
  modal.value = ''
  detail.value = null
}

// City time follows a live plan when available. Editing the converter freezes only its reference.
const cities = ['America/Los_Angeles','America/New_York','Europe/London','Asia/Shanghai']
const cityName = key => zones[key]?.[lang.value === 'zh' ? 0 : 1] || key
const reference = computed(() => upcoming.value ? Date.parse(plan.value.scheduledAt) : plan.value?.completedAt ?? Math.floor(now.value/60000)*60000)
const referenceName = computed(() => upcoming.value ? t('计划时间','Planned time') : plan.value?.completedAt ? t('完成记录','Completion') : t('当前时间','Current time'))
const sourceZone = ref('America/Los_Angeles'), dateInput = ref(''), timeInput = ref(''), fold = ref(0)
const matches = computed(() => wallInstants(dateInput.value, timeInput.value, sourceZone.value))
const conversion = computed(() => matches.value[fold.value])
function setTime(at, from = sourceZone.value) {
  sourceZone.value = from
  const parts = clockParts(at, from)
  dateInput.value = parts.date
  timeInput.value = parts.time
  fold.value = Math.max(0, matches.value.indexOf(Math.floor(at/60000)*60000))
}
function showTime() {
  const fixed = upcoming.value && plan.value.record.original.match(/\b(PST|PDT|UTC|GMT)\b/i)?.[1].toUpperCase()
  setTime(reference.value, fixed === 'GMT' ? 'UTC' : fixed || cities[0])
  openDialog('time')
}
function chooseCity(id) {
  zone.value = id
  savePref('zone', id)
}
const times = computed(() => cities.map(id => ({id,...clockParts(reference.value, id)})))
const conversions = computed(() => Number.isFinite(conversion.value)
  ? [...cities,'UTC'].map(id => ({id,...clockParts(conversion.value,id)})) : [])

const alerts = reactive({resetAlerts:true, forecastAlerts:false, threshold:60})
const armed = ref(false), desktop = ref(false), pending = ref(false), denied = ref(false)
const supported = canUsePageNotifications({
  secure:window.isSecureContext, notification:window.Notification, userAgent:navigator.userAgent,
  platform:navigator.platform, maxTouchPoints:navigator.maxTouchPoints
})
let monitor, refreshTimer, tick, toastTimer, disposed = false, lastAttempt = 0
const message = ref(''), notices = shallowRef([])
async function toggleAlerts() {
  if (armed.value) {
    armed.value = false
    return
  }
  if (!alerts.resetAlerts && !alerts.forecastAlerts) return
  pending.value = true
  denied.value = false
  try {
    if (desktop.value && supported) {
      const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
      if (permission !== 'granted') denied.value = true
    }
  } catch { denied.value = true }
  pending.value = false
  if (disposed) return
  monitor = createWebMonitor()
  monitor.check(feed.value, alerts, mode.value)
  armed.value = true
}
function notify() {
  for (const n of monitor.check(feed.value, alerts, mode.value)) {
    const title = n.kind === 'reset' ? t('Codex 重置公告','Codex reset post') : t('Codex 第三方预测','Codex forecast')
    const body = n.record ? displayText(n.record,lang.value).slice(0,140) : n.forecast.probability+'%'
    notices.value = [{...n,title,at:Date.now()},...notices.value].slice(0,10)
    message.value = title
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { message.value = '' }, 4000)
    if (desktop.value && supported && Notification.permission === 'granted') {
      try { new Notification(title, {body,tag:n.key,icon:'/nova.svg'}) } catch { denied.value = true }
    }
  }
}

async function refresh() {
  if (loading.value) return
  loading.value = true
  lastAttempt = Date.now()
  try {
    const result = await load()
    if (disposed) return
    now.value = Date.now()
    snapshot.value = result
    if(initialRecord){
      const row=posts.value.find(item=>String(item.id)===initialRecord)
      initialRecord=null
      if(row&&props.active&&!modal.value&&!document.querySelector('dialog[open]'))openDialog('post',row)
    }
    if (armed.value) notify()
  } finally { loading.value = false }
}
function resume() {
  now.value = Date.now()
  if ((armed.value || (props.active && !document.hidden)) && now.value-lastAttempt >= 60_000) refresh()
}
watch(() => props.active, active => {
  if (active) resume()
  else if (modal.value) closeDialog()
})
onMounted(() => {
  refresh()
  tick = setInterval(() => { if (props.active && !document.hidden) now.value = Date.now() }, 1000)
  refreshTimer = setInterval(resume, 60_000)
  document.addEventListener('visibilitychange', resume)
})
onUnmounted(() => {
  disposed = true
  clearInterval(tick)
  clearTimeout(toastTimer)
  clearInterval(refreshTimer)
  document.removeEventListener('visibilitychange', resume)
})
</script>

<template>
<div class="cx-panel">
  <div class="panels">
    <section class="spot" :aria-label="t('Codex 重置概览','Codex reset overview')">
      <div class="planet"><Surface kind="sky" /></div>
      <div class="hero-inner">
        <div class="hero-meta"><img :src="icons.openai" alt="">Codex<em></em>
          <span>{{ plan ? plan.phase==='scheduled' ? phaseTitle : t('重置计划','Reset plan') : latestTitle }}</span>
        </div>
        <template v-if="plan">
          <h1 v-if="plan.phase==='scheduled'" role="timer">{{formatPlanCountdown(plan.remainingMs)}}</h1>
          <h1 v-else class="long">{{phaseTitle}}</h1>
          <p v-if="upcoming">{{plan.before?t('最晚 ','By '):plan.approximate?t('约 ','Around '):''}}{{stamp(plan.scheduledAt)}} · {{zonename}}</p>
          <p v-else-if="plan.completedAt">{{stamp(plan.completedAt)}} · {{zonename}}</p>
          <p v-else>{{t('原计划已取消或推迟','The previous plan was cancelled or postponed.')}}</p>
          <p v-if="stale">{{t('来源更新延迟，请核对原文。','Updates delayed. Check the original post.')}}</p>
          <p v-else-if="latest && upcoming">{{latestTitle}} · {{stamp(latest.at)}}</p>
          <p v-else-if="plan.completedAt">{{t('个人额度请在账号中查看。','Check your account for your available usage.')}}</p>
          <div class="hero-more">
            <button class="read" @click="openDialog('post',plan.record)"><Surface kind="clear"/>{{c('planOriginal')}}<ArrowUpRight :size="16"/></button>
            <button v-if="plan.confirmation" @click="openDialog('post',plan.confirmation)">{{t('后续公告','Follow-up')}}<ArrowUpRight :size="15"/></button>
            <a v-else-if="plan.observation" :href="plan.observation.confirmationSource==='tibo_confirmed'?plan.observation.confirmationUrl:'https://codex-reset.com/'" target="_blank" rel="noopener noreferrer">{{t('确认来源','Source')}}<ArrowUpRight :size="15"/></a>
            <button v-else-if="latest?.record" @click="openDialog('post',latest.record)">{{t('最近公告','Last post')}}<ArrowUpRight :size="15"/></button>
          </div>
        </template>
        <template v-else-if="latest">
          <h1>{{latestTime.primary}}<small v-if="latestTime.year">{{latestTime.year}}</small></h1>
          <p>{{stamp(latest.at)}} · {{zonename}}<span v-if="latest.record"> · {{label(latest.record)}}</span></p>
          <p>{{c('resetBasis_'+latest.basis)}}</p>
          <div class="hero-more">
            <button v-if="latest.record" class="read" @click="openDialog('post',latest.record)"><Surface kind="clear"/>{{t('查看公告','View post')}}<ArrowUpRight :size="17"/></button>
            <a v-else class="read" :href="latest.sourceUrl" target="_blank" rel="noopener noreferrer"><Surface kind="clear"/>{{c('viewResetSource')}}<ArrowUpRight :size="17"/></a>
            <button @click="showTime"><Clock3 :size="16"/>{{t('时区换算','Time converter')}}</button>
          </div>
        </template>
        <template v-else>
          <h1 class="long">{{loading?t('正在同步公告','Loading posts'):stale?t('暂时无法同步','Updates unavailable'):c('noReset')}}</h1>
          <p>{{t('追踪公开重置公告。个人额度请在账号中查看。','Public reset announcements. Check your account for available usage.')}}</p>
          <div class="hero-more"><button class="read" :disabled="loading" @click="refresh"><Surface kind="clear"/><RefreshCw :size="16"/>{{c('refreshShort')}}</button></div>
        </template>
      </div>
    </section>
    <section class="calendar card" :aria-label="c('calendar')">
      <Surface kind="ice" :revision="month"/>
      <div class="calendar-head">
        <h2><CalendarDays :size="18"/>{{c('calendar')}}</h2>
        <div class="month-nav">
          <button class="square" :aria-label="c('previousMonth')" @click="selectMonth(moveMonth(month,-1))"><ChevronLeft :size="16"/></button>
          <button class="month" :title="c('currentMonth')" @click="selectMonth(today.slice(0,7))">{{monthLabel(month)}}</button>
          <button class="square" :aria-label="c('nextMonth')" @click="selectMonth(moveMonth(month,1))"><ChevronRight :size="16"/></button>
        </div>
      </div>
      <div class="dates" :class="{six:calendar.cells.length===42}">
        <span v-for="weekday in c('weekdays')" :key="weekday">{{weekday}}</span>
        <template v-for="(day,i) in calendar.cells" :key="day?.key||i">
          <button v-if="day" class="day" :class="{today:day.today,chosen:selected===day.key,marked:day.records.length||day.planned}"
            :aria-pressed="selected===day.key" :aria-current="day.today?'date':undefined"
            :aria-label="day.key+' · '+day.records.length+t(' 条公告',' posts')+(day.planned?' · '+c('plannedReset'):'')"
            @click="inspectDay(day.key)">
            <b>{{day.day}}</b><span class="dots"><i v-for="kind in day.types" :key="kind" :class="'cx-'+kind"></i><i v-if="day.planned" class="cx-planned"></i></span>
          </button>
          <span v-else></span>
        </template>
      </div>
      <div class="legend">
        <span><i class="cx-automatic"></i>{{c('automaticShort')}}</span>
        <span><i class="cx-banked"></i>{{c('bankedShort')}}</span>
        <span v-if="overview.unknown"><i class="cx-unknown"></i>{{c('unknownShort')}}</span>
        <span v-if="upcoming"><i class="cx-planned"></i>{{t('计划','Plan')}}</span>
        <button v-if="latestDay" @click="inspectDay(latestDay)">{{t('最近公告','Latest')}}<ArrowUpRight :size="13"/></button>
      </div>
    </section>
  </div>
  <section class="cx-overview">
    <div class="feed-head">
      <div class="heading">
        <h2>{{t('重置概览','Reset overview')}}</h2>
        <button class="status" :class="{slow:stale||mode==='degraded'}" :disabled="loading" :title="t('刷新公告','Refresh posts')" @click="refresh">
          <i></i>{{status}}<RefreshCw :size="13" :class="{spin:loading}"/>
        </button>
      </div>
      <div class="cx-tools">
        <button @click="openDialog('sources')">{{c('dataDetails')}}<ArrowUpRight :size="14"/></button>
        <button class="secondary" @click="openDialog('alerts')"><Monitor :size="16"/>{{armed?t('网页提醒已开启','Page alerts on'):t('网页提醒','Page alerts')}}</button>
      </div>
    </div>
    <div class="cx-grid stream card">
      <article>
        <div class="cx-title"><h3><CalendarDays :size="17"/>{{t('已收录公告','Reset posts')}}</h3>
          <button v-if="overview.first" @click="inspectDay(dayKey(overview.first.postedAt,zone))">{{t('自 ','Since ')}}{{stamp(overview.first.postedAt).slice(0,10)}}</button>
        </div>
        <div class="cx-stats">
          <div v-for="[id,title] in [['total',t('全部公告','Total')],['automatic',c('automaticShort')],['banked',c('bankedShort')],['recordedDays',t('记录天数','Days')]]" :key="id">
            <strong>{{snapshot.checkedAt?overview[id]:'—'}}</strong><span>{{title}}</span>
          </div>
        </div>
        <p>{{t('按公告发布日期统计，个人额度以账号为准。','Counted by publication date. Check your account for quota.')}}</p>
        <p v-if="overview.mixed">{{t(overview.mixed+' 条同时涉及两类重置。',overview.mixed+' posts cover both types.')}}</p>
      </article>
      <article>
        <div class="cx-title">
          <h3><Activity :size="17"/>{{t('第三方预测','Forecast')}}</h3>
          <button @click="showArchive"><History :size="14"/>{{t('历史预测','History')}}</button>
        </div>
        <template v-if="forecast">
          <button class="cx-estimate" @click="openDialog('forecast',forecast)"><strong>{{forecast.probability}}%</strong>{{c('forecastDetails')}}<ArrowUpRight :size="15"/></button>
          <p>{{forecast.kind==='source-watch'?localizedWindow(forecast.windowText,lang):stamp(forecast.windowStart)+' – '+stamp(forecast.windowEnd)}}</p>
          <p>{{c('forecastRecorded')}} {{stamp(forecast.publishedAt)}} · {{zonename}}</p>
        </template>
        <template v-else>
          <h3 class="cx-pending">{{loading&&!snapshot.checkedAt?t('正在同步','Loading'):stale?t('暂时无法核实预测','Forecast unavailable'):c('forecastUnavailable')}}</h3>
          <p>{{t('预测来自公开来源，仅供参考。','Third-party estimates are for reference only.')}}</p>
        </template>
      </article>
      <article>
        <div class="cx-title">
          <h3><Clock3 :size="17"/>{{referenceName}}</h3>
          <button @click="showTime">{{t('时区换算','Convert time')}}<ArrowUpRight :size="14"/></button>
        </div>
        <div class="cx-times">
          <button v-for="row in times" :key="row.id" :aria-pressed="row.id===zone" :title="row.date+' · '+row.label" @click="chooseCity(row.id)">
            <span>{{cityName(row.id)}}</span><b>{{row.time}}</b>
          </button>
        </div>
      </article>
    </div>
  </section>
  <section id="codex-posts">
    <div class="feed-head">
      <div class="heading"><h2>{{t('Tibo 推文','Tibo’s posts')}}</h2>
        <a class="cx-link" href="https://x.com/thsottiaux" target="_blank" rel="noopener noreferrer">@thsottiaux<ArrowUpRight :size="14"/></a>
      </div>
      <div class="controls">
        <label class="search"><Search :size="17"/><input v-model="query" type="text" :aria-label="t('搜索推文','Search posts')" :placeholder="t('搜索推文或日期…','Search posts or dates…')">
          <button v-if="query" @click="query=''" :aria-label="t('清除搜索','Clear search')"><X :size="15"/></button>
        </label>
      </div>
    </div>
    <div class="stream card">
      <div class="brands">
        <button v-for="[id,title] in filters" :key="id" :aria-pressed="filter===id" @click="filter=id">{{title}}</button>
        <span class="result-count">{{t('共 '+filtered.length+' 条',filtered.length+' posts')}}</span>
        <Surface kind="selection" :revision="filter+lang"/>
      </div>
      <article v-for="row in filtered.slice(0,limit)" :key="row.id" class="news-row">
        <div class="avatar" aria-hidden="true">T</div>
        <div class="info">
          <div class="name">
            <h3><button :aria-label="t('查看推文 ','View post ')+stamp(row.postedAt)" @click="openDialog('post',row)">Tibo</button></h3>
            <span class="tag" :class="tag(row)">{{label(row)}}</span>
            <time :datetime="row.postedAt">{{stamp(row.postedAt)}} · {{zonename}}</time>
          </div>
          <p>{{displayText(row,lang)}}</p>
        </div>
        <a class="ext" :href="row.url" :aria-label="t('在 X 查看原文 ','Open on X ')+stamp(row.postedAt)" target="_blank" rel="noopener noreferrer"><ArrowUpRight :size="19"/></a>
      </article>
      <div v-if="!filtered.length" class="empty">
        <h3>{{loading?t('正在载入','Loading'):mode==='unavailable'?t('暂时无法获取推文','Posts unavailable'):t('没有符合条件的推文','No matching posts')}}</h3>
        <button v-if="query||filter!=='all'" @click="query='';filter='all'">{{t('清除筛选','Clear filters')}}</button>
      </div>
      <button v-else-if="limit<filtered.length" class="more" @click="limit+=8">{{c('showMore')}}<ChevronDown :size="16"/></button>
    </div>
    <p class="cx-credit">
      {{t('按发布时间倒序展示已收录的公开推文，可能延迟或遗漏。数据来源包括','Collected public posts, newest first. Coverage may be delayed or incomplete. Sources include')}}
      <a href="https://codex-reset.com/" target="_blank" rel="noopener noreferrer">codex-reset.com<ArrowUpRight :size="13"/></a>
    </p>
  </section>
  <section class="banner">
    <span class="banner-icon"><BellRing :size="23"/></span>
    <div><h3>{{t('Codex 重置提醒','Codex reset alerts')}}</h3>
      <p>{{t('关闭网页和电脑后也能收到 Bark 通知。已有订阅继续生效。','Bark alerts continue when your computer is off. Existing subscriptions stay active.')}}</p>
    </div>
    <button @click="emit('subscribe')"><Bell :size="16"/>{{t('管理重置提醒','Manage reset alerts')}}</button>
  </section>
  <div v-if="message && !modal" role="status" class="toast">{{message}}</div>

  <dialog v-if="modal" ref="dialog" class="dialog" aria-labelledby="cx-dialog-title" @cancel.prevent="closeDialog" @click.self="closeDialog">
    <div class="dialog-content">
      <button class="close square" :aria-label="t('关闭','Close')" @click="closeDialog"><X :size="20"/></button>
      <h2 id="cx-dialog-title">{{dialogTitle}}</h2>
      <template v-if="modal==='post'">
        <time>{{detail.author}} · {{stamp(detail.postedAt)}} · {{zonename}}</time>
        <p v-if="detail.scheduledAt">{{c('plannedReset')}} · {{stamp(detail.scheduledAt)}}</p>
        <p v-if="detail.resetAt">{{c('resetBasis_actual')}} · {{stamp(detail.resetAt)}}</p>
        <p>{{displayText(detail,lang)}}</p>
        <p v-if="lang==='zh' && detail.original && !displayText(detail,lang).includes(detail.original)" lang="en" class="cx-original">{{detail.original}}</p>
        <p v-if="detail.classificationNote" class="credits">{{t(detail.classificationNoteZh||detail.classificationNote,detail.classificationNote)}}</p>
        <div class="detail-actions"><a class="primary" :href="detail.url" target="_blank" rel="noopener noreferrer">{{t('在 X 查看原文','Open on X')}}<ExternalLink :size="15"/></a></div>
      </template>
      <template v-else-if="modal==='day'">
        <p class="intro">{{c('calendarBasis')}} · {{zonename}} · {{dayRecords.length}}{{t(' 条公告',' posts')}}</p>
        <article v-if="planDay===selected" class="cx-entry">
          <h3>{{c('plannedReset')}} · {{stamp(plan.scheduledAt)}}</h3>
          <p>{{t('尚未确认完成，未计入公告统计。','Awaiting confirmation. Excluded from historical totals.')}}</p>
          <button class="cx-link" @click="openDialog('post',plan.record)">{{c('planOriginal')}}<ArrowRight :size="15"/></button>
        </article>
        <article v-for="row in dayRecords" :key="row.id" class="cx-entry">
          <h3>{{label(row)}} · {{clock(row.postedAt)}}</h3>
          <p>{{displayText(row,lang)}}</p>
          <button class="cx-link" @click="openDialog('post',row)">{{c('viewRecord')}}<ArrowRight :size="15"/></button>
        </article>
        <template v-if="!dayRecords.length && planDay!==selected"><h3>{{c('noDayRecords')}}</h3><p>{{c('noDayHint')}}</p></template>
      </template>
      <template v-else-if="modal==='forecast'">
        <p>{{detail.provider || t('第三方来源','Third-party source')}} · {{detail.probability}}%</p>
        <p>{{forecastText(detail)}}</p>
        <time>{{c('forecastRecorded')}} {{stamp(detail.publishedAt)}} · {{zonename}}</time>
        <time>{{c('forecastUntil')}} {{stamp(detail.validUntil)}} · {{zonename}}</time>
        <p v-if="detail.kind==='source-watch'" class="credits">{{c('windowAnchor')}}</p>
        <p class="credits">{{t('第三方预测仅供参考，实际安排以公开公告为准。','Third-party estimate. Check public announcements for confirmed plans.')}}</p>
        <div class="detail-actions">
          <a class="primary" :href="detail.sourceUrl" target="_blank" rel="noopener noreferrer">{{c('viewResetSource')}}<ExternalLink :size="15"/></a>
          <button class="secondary" @click="showArchive">{{t('历史预测','History')}}</button>
        </div>
      </template>
      <template v-else-if="modal==='archive'">
        <p class="intro">{{t('展示来源当时的估计。预测时间均按'+zonename+'时间显示。','Third-party estimates as recorded. Times in '+zonename+'.')}}</p>
        <p v-if="archiveState==='loading'" role="status">{{t('正在载入','Loading')}}</p>
        <div v-else-if="archiveState==='error'" class="detail-actions"><span>{{t('历史预测暂不可用','History unavailable')}}</span><button class="secondary" @click="showArchive">{{t('重试','Retry')}}</button></div>
        <p v-else-if="!archive.length">{{t('暂无历史预测','No saved forecasts')}}</p>
        <article v-else v-for="(row,index) in archive" :key="index" class="cx-entry">
          <h3>{{row.probability}}% · {{Date.parse(row.validUntil)<=now?t('已过期','Expired'):t('历史快照','Snapshot')}}</h3>
          <time>{{stamp(row.publishedAt)}} — {{stamp(row.validUntil)}}</time>
          <p>{{forecastText(row)}}</p>
          <a :href="row.sourceUrl" target="_blank" rel="noopener noreferrer" class="cx-link">{{c('viewResetSource')}}<ArrowUpRight :size="15"/></a>
        </article>
      </template>
      <template v-else-if="modal==='time'">
        <div class="cx-time-form" @input="fold=0">
          <label>{{t('原始时区','From')}}<select v-model="sourceZone">
            <option v-for="id in [...cities,'UTC']" :value="id" :key="id">{{cityName(id)}}</option>
            <option v-for="(offset,id) in fixedZones" :key="id" :value="id">{{id}} (UTC{{offset}})</option>
          </select></label>
          <label>{{t('日期','Date')}}<input v-model="dateInput" type="date"></label>
          <label>{{t('时间','Time')}}<input v-model="timeInput" type="time"></label>
        </div>
        <div class="cx-tools">
          <button @click="setTime(now)">{{t('现在','Now')}}</button>
          <button v-if="plan" @click="setTime(reference)">{{referenceName}}</button>
          <button @click="sourceZone='PST';timeInput='20:00';fold=0">20:00 PST</button>
          <button v-if="latest" @click="setTime(latest.at)">{{latestTitle}}</button>
        </div>
        <p v-if="!matches.length" role="status">{{t('请检查输入。切换夏令时时，部分本地时间不存在。','Check the input. The local clock may skip an hour when daylight saving starts.')}}</p>
        <div v-if="matches.length>1" class="cx-tools">{{t('该时间出现两次，请选择','This time occurs twice. Choose an offset')}}
          <button v-for="(at,i) in matches" :key="at" :aria-pressed="fold===i" @click="fold=i">{{clockParts(at,sourceZone).label}}</button>
        </div>
        <button v-for="row in conversions" :key="row.id" class="cx-row" :aria-pressed="row.id===zone" @click="chooseCity(row.id)">
          <span>{{cityName(row.id)}} <small>{{row.label}}</small></span><strong>{{shortDate(row.date)}} · {{row.time}}</strong>
        </button>
        <p v-if="matches.length" class="credits">{{t('选择城市可切换全站显示时区。','Choose a city to change the site’s display time zone.')}}</p>
      </template>
      <template v-else-if="modal==='alerts'">
        <p class="intro">{{t('只在此网页运行时检查新公告。切换到 AI 动态后仍会检查，关闭或刷新网页即停止。','Checks continue on the AI tab while this page is running. Closing or reloading the page stops alerts.')}}</p>
        <fieldset :disabled="armed||pending" class="cx-alerts">
          <label><input type="checkbox" v-model="alerts.resetAlerts">{{t('重置公告','Reset announcements')}}</label>
          <label><input type="checkbox" v-model="alerts.forecastAlerts">{{t('第三方预测达到','Forecast reaches')}} {{alerts.threshold}}%</label>
          <input v-if="alerts.forecastAlerts" type="range" :aria-label="t('预测提醒阈值','Forecast threshold')" min="40" max="90" step="5" v-model.number="alerts.threshold">
          <label v-if="supported"><input type="checkbox" v-model="desktop">{{t('同时发送桌面通知','Also send desktop notifications')}}</label>
        </fieldset>
        <div class="detail-actions">
          <button class="primary" :disabled="pending||(!alerts.resetAlerts&&!alerts.forecastAlerts)" @click="toggleAlerts"><Bell :size="15"/>{{armed?t('停止网页提醒','Stop alerts'):t('开启网页提醒','Start alerts')}}</button>
        </div>
        <p v-if="armed" role="status">{{denied?t('桌面通知不可用，网页内提醒已开启。','Desktop notifications unavailable. In-page alerts are on.'):t('网页提醒已开启。','Page alerts are on.')}}</p>
        <p v-if="!supported" class="credits">{{t('当前浏览器仅支持网页内提醒。','Only in-page alerts are available in this browser.')}}</p>
        <button v-for="notice in notices" :key="notice.key" class="cx-row" @click="openDialog(notice.record?'post':'forecast',notice.record||notice.forecast)">
          {{notice.title}}<span>{{clock(notice.at)}} ›</span>
        </button>
      </template>
      <template v-else-if="modal==='sources'">
        <p class="intro">{{t('本站收录公开重置公告、推文和第三方预测，可能延迟或遗漏。个人额度以账号实际显示为准。','Coverage of public posts and third-party estimates may be delayed or incomplete. Check your account for personal usage.')}}</p>
        <time>{{c('updated')}} · {{stamp(snapshot.checkedAt)}} {{zonename}}</time>
        <time>{{t('来源上次同步','Last source update')}} · {{stamp(feed.lastPolledAt)}} {{zonename}}</time>
        <div class="sources">
          <a href="https://x.com/thsottiaux" target="_blank" rel="noopener noreferrer">Tibo · X <ArrowUpRight :size="14"/></a>
          <a href="https://codex-reset.com/" target="_blank" rel="noopener noreferrer">codex-reset.com <ArrowUpRight :size="14"/></a>
        </div>
        <p class="credits">{{t('下方为各来源最近一次成功同步的时间。','Last successful check for each source.')}}</p>
        <div v-for="source in feed.sources?.filter(Boolean)" :key="source.name" class="cx-row">
          <span>{{source.name}}</span><span>{{stamp(source.lastSuccessAt)}}</span>
        </div>
      </template>
    </div>
  </dialog>
</div>
</template>
