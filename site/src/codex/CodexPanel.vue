<script setup>
import {computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch} from 'vue'
import {
  Activity, ArrowRight, ArrowUpRight, Bell, BellRing, CalendarDays, ChevronDown,
  ChevronLeft, ChevronRight, Clock3, ExternalLink, History, Monitor, RefreshCw, Search, X
} from '@lucide/vue'
import ResetHistory from './ResetHistory.vue'
import {resetHistory,historyStats,dayEvents} from './history.mjs'
import Bulletin from '../explore/Bulletin.vue'
import Share from '../Share.vue'
import Surface from '../glass/Surface.vue'
import {icons, lang, zone, zones, zonename, t, shortDate, monthLabel, clock, savePref} from '../ui.js'
import {dayKey, monthGrid, moveMonth, resetOverview} from '../../../src/lib/calendar.mjs'
import {formatTime} from '../../../src/lib/domain.mjs'
import {resolveResetTimeline, displayEstimate, displayPlan, resetClock, targetKind} from './reset-clock.mjs'
import {displayText} from '../../../src/lib/localized-content.mjs'
import {createWebMonitor, canUsePageNotifications} from '../../../src/lib/web-alerts.mjs'
import {overviewMessages} from '../../../src/lib/overview-i18n.js'
import {
  createCodexLoader, collectPosts, resetRecords, indexPosts, filterPosts,
  effectiveMode, clockParts, wallInstants, fixedZones
} from './codex-data.mjs'
import './codex.css'

const props = defineProps({active: {type: Boolean, default: true},linkedRecord:String})
let initialRecord = props.linkedRecord
const emit = defineEmits(['subscribe'])
const c = key => overviewMessages[lang.value][key]
const stamp = value => formatTime(typeof value === 'number' ? new Date(value).toISOString() : value, lang.value, zone.value)
const labels = computed(() => ({
  automatic: t('全局重置','Global reset'), banked: t('重置卡','Reset credit'),
  mixed: t('全局重置与重置卡','Global + credit'), unknown: t('重置公告','Reset post'),
  scheduled: t('重置计划','Scheduled reset'), forecastSignal: t('重置相关','Reset related'),
  post: t('其他动态','Other post')
}))
const label = row => timeline.value.plan?.clockAnchor && timeline.value.plan.record.id===row.id ? t('重置计划','Scheduled reset')
  : (timeline.value.day?.record.id === row.id || timeline.value.plan?.clockAnchor?.id===row.id) ? t('重置预告','Reset preview')
  : timeline.value.estimate?.record.id === row.id ? t('重置跟帖','Reset update')
  : labels.value[row.resetTypes?.length > 1 ? 'mixed' : row.type] || labels.value.post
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
const groups = computed(() => resetHistory(feed.value))
const observations = computed(() => {
  const stats=historyStats(groups.value,zone.value,'observed')
  return stats.basis==='observed'?stats.byDay:{}
})
const timeline = computed(() => resolveResetTimeline(posts.value,feed.value.records,feed.value.resetConfirmation,Date.now(),groups.value))
const latest = computed(() => timeline.value.latest)
const latestTitle = computed(() => {
  const basis = latest.value?.basis
  if (basis === 'announcement') return c('announcementTime')
  if (basis === 'confirmed') return t('最近重置确认','Last reset confirmed')
  if (basis === 'observed') return t('最近观测到的重置','Last reset observed')
  return c('latestReset')
})
const announced = computed(() => displayPlan(timeline.value.plan,now.value))
// A credible reply takes over the clock. The announced plan stays available beside it.
const estimate = computed(() => displayEstimate(timeline.value.estimate,now.value))
const lapsed = computed(() => {
  const age = now.value - Date.parse(timeline.value.estimate?.scheduledAt)
  return age >= 0 && age < 3600000
})
const plan = computed(() => estimate.value || announced.value)
const original = computed(() => estimate.value && timeline.value.estimate.source==='plan' ? timeline.value.plan : null)
const originalDay = computed(() => {
  const day = estimate.value && timeline.value.estimate.window
  return day ? rangeText(day) : ''
})
const timer = computed(() => resetClock(plan.value,latest.value,now.value))
const upcoming = computed(() => timer.value?.mode==='countdown')
const target = computed(() => targetKind(plan.value))
const deadline = computed(() => target.value === 'deadline')
const planDay = computed(() => upcoming.value ? dayKey(plan.value.scheduledAt, zone.value) : null)
const originalKey = computed(() => original.value ? dayKey(original.value.scheduledAt, zone.value) : null)
const timingLabel = computed(() => {
  if (upcoming.value) return estimate.value ? t('预计重置倒计时','Estimated reset countdown') : t('重置倒计时','Reset countdown')
  if (dayPlan.value) return t('下次重置时间范围','Next reset window')
  if (!timer.value) return t('下次重置','Next reset')
  if (latest.value.basis==='confirmed') return t('距上次确认已过','Since reset confirmation')
  if (latest.value.basis==='observed') return t('距上次实测重置已过','Since last observed reset')
  return t('距上次重置已过','Time since last reset')
})
const dayPlan = computed(() => {
  const day = timeline.value.day
  return day && !upcoming.value && !stale.value && now.value < day.end ? day : null
})
const windowOf = day => [day.start,day.end].map(at => {
  const {date,time} = clockParts(at,zone.value)
  return {iso:new Date(at).toISOString(),date:shortDate(date),time}
})
const rangeText = day => windowOf(day).map(row=>row.date+' '+row.time).join(' – ')+' · '+zonename.value
const windowTimes = computed(() => dayPlan.value ? windowOf(dayPlan.value) : [])
const dayRange = computed(() => dayPlan.value ? rangeText(dayPlan.value) : '')
const noTarget = computed(() => dayPlan.value
  ? t('下次重置已预告，具体时间未定','Next reset announced · Time TBD')
  : t('下次重置时间未公布','Next reset not announced'))
const planSummary = computed(() => dayPlan.value ? noTarget.value+' · '+dayRange.value : noTarget.value)
const resetNote = computed(() => {
  if (stale.value) return t('来源更新延迟，请核对原文。','Updates delayed. Check the source.')
  if (estimate.value) return t('根据 Tibo 跟帖估算，实际时间以观测或确认为准。','Estimated from Tibo’s reply. The actual time may differ.')
  if (lapsed.value) return t('跟帖估算的时间已过，尚未确认完成。','The estimated time has passed. Completion is unconfirmed.')
  if (upcoming.value) return deadline.value
    ? t('可能提前重置，实际时间以观测或确认为准。','The reset may happen sooner than this deadline.')
    : t('计划时间可能调整。','The scheduled time may change.')
  if (dayPlan.value) return ''
  if (plan.value?.phase==='awaiting') return t('本轮已到计划时间，尚未确认完成。','The planned time has passed. Completion is unconfirmed.')
  if (plan.value?.phase==='cancelled') return t('原计划已取消或推迟。','The previous plan was cancelled or postponed.')
  if (plan.value?.completedAt) return t('本轮已重置，快去用 Codex 吧！个人额度以账号为准。','Reset recorded. Enjoy Codex! Check your account for your quota.')
  if (latest.value?.basis==='announcement') return c('resetBasis_announcement')
  return ''
})
const targetLabel = computed(() => deadline.value ? t('最晚','By') : estimate.value ? t('预计约','Expected around') : target.value==='estimate' ? t('计划约','Around') : t('计划时间','Scheduled for'))
const clockShare = computed(() => {
  if (upcoming.value) return [targetLabel.value + ' ' + stamp(plan.value.scheduledAt) + ' · ' + zonename.value,
    ...times.value.filter(row=>row.id!==zone.value).map(row=>cityName(row.id)+' '+row.date+' '+row.time),
    estimate.value ? t('根据 Tibo 跟帖估算','Estimated from Tibo’s reply') : '',
    stale.value ? t('来源延迟，请核对原文','Source delayed. Check the original post.') : ''].filter(Boolean).join(' · ')
  const last = latest.value ? latestTitle.value + ' ' + stamp(latest.value.at) + ' · ' + zonename.value : ''
  return [stale.value?t('来源更新延迟','Updates delayed'):planSummary.value,last,lapsed.value||plan.value?.phase==='awaiting'?resetNote.value:''].filter(Boolean).join(' · ')
})
const shareInstant = computed(()=>dayPlan.value?dayPlan.value.start:upcoming.value?Date.parse(plan.value.scheduledAt):
  latest.value && latest.value.basis!=='announcement'?latest.value.at:undefined)
const shareLabel = computed(()=>{
  if (dayPlan.value) return 'Codex · '+timingLabel.value
  if (!upcoming.value) return 'Codex · '+(shareInstant.value?latestTitle.value:t('重置状态','Reset status'))
  return t('Codex 重置 · ','Codex reset · ')+targetLabel.value
})
const shareNote = computed(()=> {
  if (dayPlan.value) return t('仅公布日期，具体时刻未定。','Only the date was announced. No exact time yet.')+
    (latest.value?' '+latestTitle.value+' '+stamp(latest.value.at)+' · '+zonename.value:'')
  if (stale.value || upcoming.value || lapsed.value || ['awaiting','cancelled'].includes(plan.value?.phase))return resetNote.value
  return noTarget.value + t('，个人额度以账号为准。','. Check your account for quota.')
})

const cards = computed(()=>[
 ...(feed.value.claudeCards||[]).map(c=>({...c,provider:'Claude'})),
 ...overview.value.records.filter(r=>r.type==='banked'||r.resetTypes?.includes('banked')).slice(0,4)
   .map(r=>({provider:'Codex',seenAt:Date.parse(r.postedAt),url:r.url}))
].sort((a,b)=>b.seenAt-a.seenAt))
const today = computed(() => dayKey(now.value, zone.value))
const latestDay = computed(() => dayKey(overview.value.latest?.postedAt, zone.value))
const latestReading = computed(() => Object.keys(observations.value).at(-1))
const selected = ref('')
const month = ref(today.value.slice(0,7))
const calendar = computed(() => monthGrid(month.value, overview.value, today.value, upcoming.value ? plan.value : null, zone.value))
const dayRecords = computed(() => overview.value.byDay[selected.value] || [])
const dayReadings = computed(() => observations.value[selected.value] || [])
const effective = computed(() => new Set(groups.value.filter(g=>g.actual).map(g=>dayKey(g.actual.at,zone.value))))
const events = computed(() => dayEvents(selected.value,{zone:zone.value,records:dayRecords.value,groups:groups.value,
  readings:dayReadings.value,plan:upcoming.value?plan.value:null,original:original.value}))
const eventLabel = event => ({published:t('公告发布','Post published'),observed:t('来源实测','Source observation'),
  actual:t('实际生效','Took effect'),estimated:t('跟帖估算','Estimated from reply'),
  planned:event.target==='deadline'?t('计划截止','Planned deadline'):t('计划时间','Planned time')})[event.kind]
const readingCount = key => observations.value[key]?.length||0
const readingLabel = n => t(n+' 次实测',n+(n===1?' observation':' observations'))
const postCountEn = n => n+(n===1?' post':' posts')
const announcementCount = n => t(n+' 条公告',postCountEn(n))
let calendarTouched = false
watch([latestDay, latestReading, planDay, zone], () => {
  const recent=[latestReading.value,latestDay.value].filter(Boolean).sort().at(-1)
  if (!calendarTouched) month.value = (planDay.value || recent || today.value).slice(0,7)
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
  ['forecastSignal', t('重置相关','Related')], ['post', t('其他动态','Other')]
])
const query = ref(''), filter = ref('all'), limit = ref(6)
// Keep the two original posts intact. Search and the reset filter should
// nevertheless show the clock as a plan, never as an ordinary update.
const indexed = computed(() => {
  const current=timeline.value.plan
  if(!current?.clockAnchor)return indexPosts(posts.value,zone.value)
  return indexPosts(posts.value.map(row=>row.id===current.record.id
    ? {...row,type:'scheduled',scheduledAt:current.scheduledAt} : row),zone.value)
})
const filtered = computed(() => filterPosts(indexed.value, filter.value, query.value))
watch([filter, query], () => { limit.value = 6 })

const dialog = ref(null), modal = ref(''), detail = shallowRef(null)
const dialogTitle = computed(() => ({
  post:detail.value ? label(detail.value) : '', day:selected.value ? shortDate(selected.value,true) : '',
  time:t('时区换算','Time converter'), alerts:t('网页提醒','Page notifications'),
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
const referenceName = computed(() => estimate.value ? t('预计重置时间','Estimated reset') : upcoming.value ? (deadline.value ? t('最晚重置时间','Reset deadline') : t('计划时间','Planned time')) : plan.value?.completedAt ? t('完成记录','Completion') : t('当前时间','Current time'))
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
const times = computed(() => {
  const date=clockParts(reference.value,zone.value).date
  return cities.map(id => {
    const local=clockParts(reference.value,id)
    return {id,...local,offsetDay:local.date===date?0:local.date>date?1:-1}
  })
})
const sourceKeys = {
  history:['重置公告归档','Announcement archive'],timeline:['Tibo 时间线','Tibo timeline'],
  builders:['推文补录','Post archive'],tokenusage:['额度公告','Usage notices'],
  'codexreset-timeline':['重置时间轴','Reset timeline'],
  'codexreset-feed':['重置动态','Reset updates'],'codexreset-archive':['Tibo 原文归档','Tibo post archive']
}
const sourceLabel = name => Object.hasOwn(sourceKeys,name)?t(...sourceKeys[name]):name
const sourceStatus = source => {
  if(source.status==='error')return t('暂不可用','Unavailable')
  const at=Date.parse(source.lastSuccessAt)
  if(!Number.isFinite(at))return t('暂无记录','No data')
  if(now.value-at>30*60_000)return t('更新延迟','Delayed')
  return source.status==='ok'?t('正常','Online'):t('暂未更新','Pending')
}
const conversions = computed(() => Number.isFinite(conversion.value)
  ? [...cities,'UTC'].map(id => ({id,...clockParts(conversion.value,id)})) : [])

const alerts = reactive({resetAlerts:true})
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
  if (!alerts.resetAlerts) return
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
    if (!n.record) continue
    const title = t('Codex 重置公告','Codex reset post')
    const body = displayText(n.record,lang.value).slice(0,140)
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
  <Bulletin codex :now="now" :cards="cards" @subscribe="emit('subscribe')"/>
  <div class="panels">
    <section class="spot" :aria-label="t('Codex 重置概览','Codex reset overview')">
      <div class="planet"><Surface kind="sky" /></div>
      <div class="hero-inner cx-clock" :data-state="upcoming?'countdown':dayPlan?'window':timer?'elapsed':'idle'">
        <div class="hero-meta"><img :src="icons.openai" alt="">Codex<em></em>
          <span id="cx-clock-label">{{timingLabel}}</span>
          <span v-if="dayPlan" class="cx-zone">{{zonename}}</span>
        </div>
        <template v-if="snapshot.checkedAt || latest || upcoming">
          <h1 v-if="dayPlan" class="cx-clock-range" :aria-label="timingLabel+' · '+dayRange">
            <template v-for="(part,index) in windowTimes" :key="part.iso">
              <ArrowRight v-if="index" aria-hidden="true" :stroke-width="1.6"/>
              <time :datetime="part.iso"><span>{{part.date}}</span><strong>{{part.time}}</strong></time>
            </template>
          </h1>
          <h1 v-else-if="timer" class="cx-digits" role="timer" aria-labelledby="cx-clock-label" aria-live="off">
            <span v-if="timer.days" class="cx-day-count">{{timer.days}}<small>{{t('天',timer.days===1?'day':'days')}}</small></span>
            <span class="cx-hms">{{timer.time}}</span>
          </h1>
          <h1 v-else class="long">{{stale?t('暂时无法同步','Updates unavailable'):noTarget}}</h1>
          <div class="cx-clock-info">
            <p v-if="upcoming" class="cx-clock-target">
              {{targetLabel}} <time :datetime="plan.scheduledAt">{{stamp(plan.scheduledAt)}}</time> · {{zonename}}
            </p>
            <p v-if="estimate" class="cx-clock-state cx-clock-estimate" role="status">
              <i aria-hidden="true"></i>{{t('根据 Tibo 跟帖估算','Estimated from Tibo’s reply')}}
            </p>
            <p v-else-if="dayPlan" class="cx-clock-state" role="status">
              <i aria-hidden="true"></i>{{t('已公布日期，具体时刻未定','Date announced · Exact time TBD')}}
            </p>
            <p v-else-if="timer && !upcoming" class="cx-clock-state" role="status">
              <i aria-hidden="true"></i>{{stale?t('下次重置时间暂无法核实','Next reset time unavailable'):noTarget}}
            </p>
            <p v-if="original" class="cx-clock-latest">
              {{targetKind(original)==='deadline' ? t('原计划最晚','Original deadline') : t('原计划时间','Original plan')}} <time :datetime="original.scheduledAt">{{stamp(original.scheduledAt)}}</time> · {{zonename}}
            </p>
            <p v-else-if="originalDay" class="cx-clock-latest">{{t('原预告','Announced')}} {{originalDay}}</p>
            <p v-else-if="latest" class="cx-clock-latest">
              {{latest.basis==='observed' ? t('上次实测','Last observed') : latestTitle}} <time :datetime="new Date(latest.at).toISOString()">{{stamp(latest.at)}}</time> · {{zonename}}
            </p>
            <p v-if="resetNote && (!upcoming || stale || lapsed || !latest && !estimate)" class="cx-clock-note">{{resetNote}}</p>
          </div>
          <div class="hero-more">
            <template v-if="estimate">
              <button class="read" @click="openDialog('post',estimate.record)"><Surface kind="clear"/>{{t('查看跟帖','View reply')}}<ArrowUpRight :size="16"/></button>
              <button @click="openDialog('post',timeline.estimate.anchor)">{{original?t('原计划','Original'):originalDay?t('原预告','Preview'):t('相关公告','Related post')}}<ArrowUpRight :size="14"/></button>
            </template>
            <button v-else-if="dayPlan" class="read" @click="openDialog('post',dayPlan.record)"><Surface kind="clear"/>{{t('查看预告','View preview')}}<ArrowUpRight :size="16"/></button>
            <button v-else-if="upcoming || plan?.phase==='awaiting' || plan?.phase==='cancelled'" class="read" @click="openDialog('post',plan.record)"><Surface kind="clear"/>{{t('查看计划原文','View plan')}}<ArrowUpRight :size="16"/></button>
            <button v-else-if="latest?.record" class="read" @click="openDialog('post',latest.record)"><Surface kind="clear"/>{{t('查看公告','View post')}}<ArrowUpRight :size="17"/></button>
            <a v-else-if="latest?.sourceUrl" class="read" :href="latest.sourceUrl" target="_blank" rel="noopener noreferrer"><Surface kind="clear"/>{{c('viewResetSource')}}<ArrowUpRight :size="17"/></a>
            <button v-else class="read" :disabled="loading" @click="refresh"><Surface kind="clear"/><RefreshCw :size="16"/>{{c('refreshShort')}}</button>
            <button @click="showTime"><Clock3 :size="16"/>{{t('时区换算','Time converter')}}</button>
          </div>
        </template>
        <template v-else>
          <h1 class="long">{{loading?t('正在同步公告','Loading posts'):t('暂时无法同步','Updates unavailable')}}</h1>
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
          <button v-if="day" class="day" :class="{today:day.today,chosen:selected===day.key,marked:day.records.length||day.planned||day.key===originalKey||readingCount(day.key)||effective.has(day.key)}"
            :aria-pressed="selected===day.key" :aria-current="day.today?'date':undefined"
            :aria-label="day.key+' · '+announcementCount(day.records.length)+(readingCount(day.key)?' · '+readingLabel(readingCount(day.key)):'')+(effective.has(day.key)?' · '+t('实际生效','Took effect'):'')+(day.planned||day.key===originalKey?' · '+c('plannedReset'):'')"
            @click="inspectDay(day.key)">
            <b>{{day.day}}</b><span class="dots"><i v-for="kind in day.types" :key="kind" :class="'cx-'+kind"></i><i v-if="readingCount(day.key)" class="cx-observed"></i><i v-if="effective.has(day.key)" class="cx-effective"></i><i v-if="day.planned||day.key===originalKey" class="cx-planned"></i></span>
          </button>
          <span v-else></span>
        </template>
      </div>
      <div class="legend">
        <span v-if="latestReading"><i class="cx-observed"></i>{{t('实测','Observed')}}</span>
        <span><i class="cx-automatic"></i>{{t('公告','Posts')}}</span>
        <span><i class="cx-banked"></i>{{c('bankedShort')}}</span>
        <span v-if="effective.size"><i class="cx-effective"></i>{{t('生效','Effective')}}</span>
        <span v-if="overview.unknown"><i class="cx-unknown"></i>{{c('unknownShort')}}</span>
        <span v-if="upcoming"><i class="cx-planned"></i>{{t('计划','Plan')}}</span>
        <button v-if="latestReading||latestDay" @click="inspectDay(latestReading||latestDay)">{{latestReading?t('最近实测','Latest reading'):t('最近公告','Latest')}}<ArrowUpRight :size="13"/></button>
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
        <Share v-if="snapshot.checkedAt" section="codex" :title="t('Codex 重置','Codex resets')" :text="clockShare" :instant="shareInstant" :window-end="dayPlan?.end" :label="shareLabel" :subtitle="shareNote" url="https://orbit-echo.pages.dev/#codex"/>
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
        <p v-if="overview.mixed">{{t(overview.mixed+' 条同时涉及两类重置。',overview.mixed===1?'1 post covers both types.':overview.mixed+' posts cover both types.')}}</p>
      </article>
      <article>
        <div class="cx-title">
          <h3><Clock3 :size="17"/>{{referenceName}}</h3>
          <button @click="showTime">{{t('时区换算','Convert time')}}<ArrowUpRight :size="14"/></button>
        </div>
        <div class="cx-times">
          <button v-for="row in times" :key="row.id" :aria-pressed="row.id===zone" :title="row.date+' · '+row.label" @click="chooseCity(row.id)">
            <span>{{cityName(row.id)}}</span>
            <b>{{row.time}}</b>
            <small :class="{shifted:row.offsetDay}">{{shortDate(row.date)}}<i v-if="row.offsetDay">{{row.offsetDay>0?t('次日','+1d'):t('前一日','−1d')}}</i></small>
          </button>
        </div>
      </article>
    </div>
  </section>
  <ResetHistory :feed="feed" :groups="groups" :mode="mode" @post="openDialog('post',$event)" />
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
        <span class="result-count">{{t('共 '+filtered.length+' 条',postCountEn(filtered.length))}}</span>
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
          <p>{{displayText(row,lang)}}<span v-if="timeline.plan?.clockAnchor && timeline.plan.record.id===row.id"> · {{stamp(timeline.plan.scheduledAt)}} · {{zonename}}</span></p>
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
        <time>{{detail.author}} · {{t('发布于 ','Published ')}}{{stamp(detail.postedAt)}} · {{zonename}}</time>
        <p v-if="dayPlan?.record.id===detail.id">{{dayRange}}<br>{{t('按洛杉矶当地日期换算。Tibo 只给了日期，没有给出具体时刻或截止时间。','Converted from the date in Los Angeles. Tibo gave no exact time or deadline.')}}</p>
        <template v-if="timeline.plan?.clockAnchor && [timeline.plan.record.id,timeline.plan.clockAnchor.id].includes(detail.id)">
          <p>{{t('计划重置时间','Scheduled for')}} · {{stamp(timeline.plan.scheduledAt)}} · {{zonename}}</p>
          <p>{{t('根据 Tibo 的日期预告和后续钟点换算。','Based on Tibo’s date announcement and follow-up time.')}}</p>
          <a class="cx-link" :href="timeline.plan.clockAnchor.url" target="_blank" rel="noopener noreferrer">{{t('日期预告','Date announcement')}} ↗</a>
          <a class="cx-link" :href="timeline.plan.record.url" target="_blank" rel="noopener noreferrer"> {{timeline.plan.record.original}} ↗</a>
        </template>
        <p v-if="timeline.estimate?.record.id===detail.id">{{t('预计约','Expected around')}} {{stamp(timeline.estimate.scheduledAt)}} · {{zonename}}<br>{{t('按这条跟帖的发布时间加 '+timeline.estimate.minutes+' 分钟推算，不是官方给出的准确时间。','Counted '+timeline.estimate.minutes+' minutes from the time of this reply. Not an exact time from Tibo.')}}</p>
        <p v-if="detail.scheduledAt && !(timeline.plan?.clockAnchor && timeline.plan.record.id===detail.id)">{{targetKind({...detail,record:detail})==='deadline'?t('最晚重置时间','Reset deadline'):c('plannedReset')}} · {{stamp(detail.scheduledAt)}} · {{zonename}}</p>
        <p v-if="detail.resetAt">{{c('resetBasis_actual')}} · {{stamp(detail.resetAt)}}</p>
        <p>{{displayText(detail,lang)}}</p>
        <p v-if="lang==='zh' && detail.original && !displayText(detail,lang).includes(detail.original)" lang="en" class="cx-original">{{detail.original}}</p>
        <p v-if="detail.classificationNote" class="credits">{{t(detail.classificationNoteZh||detail.classificationNote,detail.classificationNote)}}</p>
        <div class="detail-actions"><Share section="codex" :title="label(detail)" :label="'Tibo · '+stamp(detail.postedAt)+' · '+zonename" :text="displayText(detail,lang)" :url="detail.url"/><a class="primary" :href="detail.url" target="_blank" rel="noopener noreferrer">{{t('在 X 查看原文','Open on X')}}<ExternalLink :size="15"/></a></div>
      </template>
      <template v-else-if="modal==='day'">
        <p class="intro">{{zonename}} · {{readingLabel(dayReadings.length)}} · {{announcementCount(dayRecords.length)}}</p>
        <article v-for="event in events" :key="event.kind+event.id+event.at" class="cx-entry cx-event" :class="'cx-event-'+event.kind">
          <h3><i aria-hidden="true"></i><time :datetime="new Date(event.at).toISOString()">{{clock(event.at)}}</time>{{eventLabel(event)}}<span v-if="event.kind==='published'" class="tag" :class="tag(event.record)">{{label(event.record)}}</span></h3>
          <p v-if="event.kind==='observed'">{{t('codex-reset.com 观测到全局重置。个人账号恢复时间可能不同。','codex-reset.com observed a global reset. Your account may update at a different time.')}}</p>
          <p v-else-if="event.kind==='actual'">{{t('来源注明的生效时间。','Effective time stated by the source.')}}</p>
          <p v-else-if="event.kind==='estimated'">{{t('按跟帖发布时间推算，尚未确认完成，未计入统计。','Counted from the time of the reply. Awaiting confirmation. Excluded from totals.')}}</p>
          <p v-else-if="event.kind==='planned'">{{t('尚未确认完成，未计入公告统计。','Awaiting confirmation. Excluded from historical totals.')}}</p>
          <p v-else>{{displayText(event.record,lang)}}</p>
          <blockquote v-if="event.kind!=='published' && event.record">{{t('关联推文','Related post')}} · {{t('发布于 ','Published ')}}{{stamp(event.record.postedAt)}}<br>{{displayText(event.record,lang)}}</blockquote>
          <div class="cx-tools">
            <button v-if="event.record" class="cx-link" @click="openDialog('post',event.record)">{{c('viewRecord')}}<ArrowRight :size="15"/></button>
            <a v-if="event.kind==='observed'" class="cx-link" :href="event.url" target="_blank" rel="noopener noreferrer">{{t('实测来源','Source')}}<ArrowUpRight :size="14"/></a>
          </div>
        </article>
        <template v-if="!events.length"><h3>{{c('noDayRecords')}}</h3><p>{{c('noDayHint')}}</p></template>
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
          <button v-if="upcoming||plan?.completedAt" @click="setTime(reference)">{{referenceName}}</button>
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
          <label v-if="supported"><input type="checkbox" v-model="desktop">{{t('同时发送桌面通知','Also send desktop notifications')}}</label>
        </fieldset>
        <div class="detail-actions">
          <button class="primary" :disabled="pending||(!alerts.resetAlerts)" @click="toggleAlerts"><Bell :size="15"/>{{armed?t('停止网页提醒','Stop alerts'):t('开启网页提醒','Start alerts')}}</button>
        </div>
        <p v-if="armed" role="status">{{denied?t('桌面通知不可用，网页内提醒已开启。','Desktop notifications unavailable. In-page alerts are on.'):t('网页提醒已开启。','Page alerts are on.')}}</p>
        <p v-if="!supported" class="credits">{{t('当前浏览器仅支持网页内提醒。','Only in-page alerts are available in this browser.')}}</p>
        <button v-for="notice in notices" :key="notice.key" class="cx-row" @click="openDialog('post',notice.record)">
          {{notice.title}}<span>{{clock(notice.at)}} ›</span>
        </button>
      </template>
      <template v-else-if="modal==='sources'">
        <p class="intro">{{t('本站收录公开重置公告和推文，可能延迟或遗漏。个人额度以账号实际显示为准。','Coverage of posts and reset announcements may be delayed or incomplete. Check your account for personal usage.')}}</p>
        <time>{{c('updated')}} · {{stamp(snapshot.checkedAt)}} {{zonename}}</time>
        <time>{{t('来源上次同步','Last source update')}} · {{stamp(feed.lastPolledAt)}} {{zonename}}</time>
        <div class="sources">
          <a href="https://x.com/thsottiaux" target="_blank" rel="noopener noreferrer">Tibo · X <ArrowUpRight :size="14"/></a>
          <a href="https://codex-reset.com/" target="_blank" rel="noopener noreferrer">codex-reset.com <ArrowUpRight :size="14"/></a>
        </div>
        <p class="credits">{{t('下方为各来源最近一次成功同步的时间。','Last successful check for each source.')}}</p>
        <div v-for="source in feed.sources?.filter(Boolean)" :key="source.name" class="cx-row cx-source-row">
          <span>{{sourceLabel(source.name)}}</span><span>{{sourceStatus(source)}}</span><time>{{stamp(source.lastSuccessAt)}}</time>
        </div>
        <p v-if="feed.observationsCheckedAt" class="credits">{{t('实测历史','Observation history')}} · {{stamp(feed.observationsCheckedAt)}} {{zonename}}{{feed.observationsCached?t(' · 缓存',' · Cached'):''}}</p>
      </template>
    </div>
  </dialog>
</div>
</template>
