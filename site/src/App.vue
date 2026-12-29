<script setup>
import Share from './Share.vue'
import {highlights,lead,releaseLabel} from './highlights.mjs'
import Bulletin from './explore/Bulletin.vue'
import Explore from './explore/Explore.vue'
import {computed, ref, watch, onMounted,onUnmounted,nextTick} from 'vue'
import { ArrowUpRight, ArrowRight, ArrowLeft, Bookmark, BookmarkCheck, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Bell, BellRing, Globe, Layers, Search, SlidersHorizontal, RefreshCw, X, CalendarOff, Radio, SquareTerminal, Info, ExternalLink } from '@lucide/vue'
import {brands,groups,topics,icons,zones,lang,t,category,zone,zonename,getPref,savePref,shortDate,monthLabel,clock} from './ui.js'
import {calendar,dayKey,moveMonth} from './calendar.mjs'
import {archive} from './archive.mjs'
import {mathDay} from '../monitor/math-source.mjs'
const tagLabel=it=>mathDay(it.url)?t('数学手稿 · 待复核','Math · Pending review'):category.value[it.category]
import Subscription from './Subscription.vue'
import CodexSubscription from './CodexSubscription.vue'
import CodexPanel from './codex/CodexPanel.vue'
import Surface from './glass/Surface.vue'
import {Moon,Sun,Monitor,Atom} from '@lucide/vue'
import {theme,themes,dark} from './appearance.js'
import {useOrder} from './provider-order.js'

const {order,strip,sorting,revision,shift}=useOrder(say)
const themeNames=computed(()=>({system:t('跟随系统','System'),light:t('浅色','Light'),dark:t('深色','Dark')}))
const themeIcons={system:Monitor,light:Sun,dark:Moon}

const selected=ref(''),group=ref(''),type=ref(''),query=ref(''),pageSize=ref(8)
const pop=ref(''),modal=ref(''),active=ref(null),surface=ref(null)
const section=ref(['calendar','saved'].includes(location.hash.slice(1))?location.hash.slice(1):'home')
const savedPref=getPref('saved',[])
const saved=ref(Array.isArray(savedPref)?savedPref:[])
const notice=ref(''),connected=ref(false)
const now=ref(Date.now()),items=ref(archive),heroIndex=ref(0)
const services=ref(null),projects=ref(null)
const today=computed(()=>dayKey(now.value,zone.value))
const month=ref(today.value.slice(0,7))
const syncing=ref(false),fetched=ref(0),checked=ref(null),degraded=ref(false),offline=ref(false)
// Existing Bark notifications use the Codex client's record and forecast fragments.
const resetLink=/^#\/pages\/index\/index\?(?:record=([\w-]{1,100})|forecast=1)$/.exec(location.hash)
if(resetLink)history.replaceState(null,'',location.pathname+'#codex')
const codex=ref(location.hash==='#codex')
const visited=ref(codex.value)
function codexAlerts(){open('codex-bark')}
function aiHash(){
 if(section.value!=='home')return '#'+section.value
 return group.value?'#'+group.value:type.value==='science'?'#science':''
}
function switchPage(showCodex,write=true){
 pop.value=''
 if(modal.value)dismiss()
 if(showCodex)visited.value=true
 codex.value=showCodex
 const hash=showCodex?'#codex':aiHash()
 if(write&&location.hash!==hash)history.pushState(null,'',location.pathname+hash)
 nextTick(()=>window.scrollTo({top:0,behavior:'instant'}))
}
function syncLocation(){
 const route=location.hash.slice(1)
 if(route==='codex'){switchPage(true,false);return}
 if(location.hash!==aiHash()){
  section.value=['calendar','saved'].includes(route)?route:'home'
  type.value=route==='science'?'science':''
  group.value=groups.includes(route)?route:''
  query.value='';selected.value=''
  heroIndex.value=Math.max(0,heroes.value.findIndex(it=>it.org===group.value))
 }
 switchPage(false,false)
}
function home(){switchPage(false);go('home')}
const localOnly=ref(false)
const scienceMode=computed(()=>type.value==='science'&&section.value==='home'&&!group.value)
const heroes=computed(()=>{
 if(scienceMode.value)return items.value.filter(it=>it.category==='science').slice(0,4)
 return highlights(items.value)
})
const hero=computed(()=>heroes.value[heroIndex.value]||heroes.value[0]||items.value[0])
const heroOrg=computed(()=>hero.value.org)
function selectProvider(id){
 group.value=id
 if(section.value!=='home')return
 const i=heroes.value.findIndex(item=>item.org===id)
 heroIndex.value=Math.max(0,i)
 history.replaceState(null,'',location.pathname+(id?'#'+id:scienceMode.value?'#science':''))
}
function selectTopic(id){
 type.value=id;pop.value=''
 if(id==='science'||location.hash==='#science')selectProvider('')
}
const providerHash=location.hash.slice(1)
if(groups.includes(providerHash))selectProvider(providerHash)
if(providerHash==='science')selectTopic('science')
const marks=computed(()=>calendar(month.value,items.value))
const status=computed(()=>{
 if(offline.value)return t('离线 · 显示已收录内容','Offline · saved releases')
 if(syncing.value)return t('正在刷新','Refreshing')
 if(!fetched.value)return t('正在载入','Loading')
 if(localOnly.value)return t('本地预览','Local preview')
 if(!checked.value)return t('更新于 ','Updated ')+clock(fetched.value)
 if(now.value-checked.value>15*60000)return t('同步延迟 · 上次 ','Delayed · last check ')+clock(checked.value)
 return (degraded.value?t('部分来源延迟 · ','Partial · '):t('同步于 ','Synced '))+clock(checked.value)
})
const visible=computed(()=>{
 const q=query.value.trim().toLowerCase()
 return items.value.filter(it=>
  (section.value!=='saved'||saved.value.includes(it.id))&&(!selected.value||it.date===selected.value)&&
  (!group.value||it.org===group.value)&&(!type.value||it.category===type.value)&&
  (!q||[...Object.values(it.title),...Object.values(it.summary),...Object.values(it.field||{}),...Object.values(it.detail||{}),brands[it.org],it.date,category.value[it.category]].join(' ').toLowerCase().includes(q)))
})
const title=computed(()=>section.value==='saved'?t('我的收藏','Saved releases'):selected.value?shortDate(selected.value,true):section.value==='calendar'?t('全部日期','All dates'):t('最新动态','Latest releases'))
const dialogTitle=computed(()=>{
 if(modal.value==='bark')return t('AI 动态 · Bark 提醒','AI updates · Bark alerts')
 if(modal.value==='codex-bark')return t('Codex 重置 · Bark 提醒','Codex resets · Bark alerts')
 if(modal.value==='about')return t('关于星轨','About Orbit Echo')
 return active.value?.title[lang.value]
})
let auto,escapeTimer,origin,heroTouch
function say(message){notice.value=message;clearTimeout(escapeTimer);escapeTimer=setTimeout(()=>notice.value='',2100)}
function bookmark(it){
 const add=!saved.value.includes(it.id)
 saved.value=add?[it.id,...saved.value]:saved.value.filter(x=>x!==it.id)
 say(savePref('saved',saved.value)?(add?t('已加入收藏','Saved on this device'):t('已移除收藏','Removed from saved')):t('仅保留到此页关闭','Saved for this session only'))
}
function reset(){type.value='';selectProvider('');query.value='';selected.value=''}
function go(id){
 pop.value='';section.value=id;reset()
 month.value=today.value.slice(0,7)
 history.replaceState(null,'',id==='home'?location.pathname:'#'+id)
 window.scrollTo({top:0,behavior:'instant'})
}
function move(delta){
 const target=moveMonth(month.value,delta)
 if(target>='2000-01'&&target<='2100-12'){month.value=target;selected.value=''}
}
function changeDay(day){
 selected.value=selected.value===day.key?'':day.key
 month.value=day.key.slice(0,7);query.value='';type.value='';selectProvider('')
 nextTick(()=>{if(innerWidth<790)document.querySelector('#feed').scrollIntoView({block:'start'})})
}
function open(which,record=null){
 pop.value='';origin=document.activeElement
 active.value=record;modal.value=which
 nextTick(()=>{surface.value?.showModal();surface.value?.querySelector('.close')?.focus()})
}
function dismiss(){
 surface.value?.close();modal.value='';active.value=null
 nextTick(()=>origin?.focus({preventScroll:true}))
}
function clickAway(e){if(!e.target.closest('.popup-zone'))pop.value=''}
function onKey(e){if(e.key==='Escape')pop.value=''}
function toggle(which){pop.value=pop.value===which?'':which}
function chooseZone(id){zone.value=id;pop.value='';savePref('zone',id)}
function slide(delta){heroIndex.value=(heroIndex.value+delta+heroes.value.length)%heroes.value.length}
function swipe(event){const dx=event.changedTouches[0].clientX-heroTouch;if(Math.abs(dx)>65)slide(dx>0?-1:1)}
watch([group,type,query,section,selected],()=>pageSize.value=8)
watch(lang,code=>{savePref('locale',code);document.documentElement.lang=code==='zh'?'zh-CN':'en'},{immediate:true})
watch([lang,codex],()=>{document.title=t('Orbit Echo · 星轨','Orbit Echo')+' — '+(codex.value?t('Codex 重置','Codex resets'):t('AI 动态','AI updates'))},{immediate:true})
async function refresh(show=false){
 if(syncing.value)return
 syncing.value=true
 try{
  const res=await fetch('/api/feed',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(9000)})
  if(!res.ok)throw Error()
  const data=await res.json()
  if(!Array.isArray(data.items)||!data.items.length)throw Error()
  const shown=hero.value?.org
  items.value=data.items.map(releaseLabel);checked.value=data.checkedAt?Date.parse(data.checkedAt):null
  if(group.value && shown===group.value)heroIndex.value=Math.max(0,heroes.value.findIndex(it=>it.org===group.value))
  services.value=data.services;projects.value=data.projects
  degraded.value=Boolean(data.partial);localOnly.value=Boolean(data.local);offline.value=false
  fetched.value=Date.now();now.value=fetched.value
  if(show)say(t('动态已刷新','Releases refreshed'))
 }catch{offline.value=true;if(show)say(t('暂时无法同步，已保留现有内容','Could not sync. Showing the previous feed.'))}
 finally{syncing.value=false}
}
function handleVisibility(){if(!document.hidden&&Date.now()-fetched.value>60000)refresh()}
onMounted(()=>{
 window.addEventListener('hashchange',syncLocation)
 document.addEventListener('click',clickAway);document.addEventListener('keydown',onKey)
 document.addEventListener('visibilitychange',handleVisibility)
 refresh()
 fetch('/api/bark',{cache:'no-store'}).then(r=>r.json()).then(data=>connected.value=Boolean(data.bound)).catch(()=>{})
 auto=setInterval(()=>{now.value=Date.now();handleVisibility()},60000)
})
onUnmounted(()=>{clearInterval(auto);clearTimeout(escapeTimer);window.removeEventListener('hashchange',syncLocation);document.removeEventListener('click',clickAway);document.removeEventListener('keydown',onKey);document.removeEventListener('visibilitychange',handleVisibility)})
</script>

<template>
<div class="aurora" aria-hidden="true"></div>
<header>
 <div class="shell topbar">
  <a href="/" class="identity" aria-label="Orbit Echo 星轨" @click.prevent="home"><img src="/nova.svg" alt=""/>Orbit Echo<span class="zh-name" v-if="lang==='zh'">星轨</span></a>
  <div class="nav-shell area-switch">
   <Surface kind="selection" :revision="String(codex) + lang"/>
   <nav :aria-label="t('主菜单','Main menu')">
    <button id="area-ai" aria-controls="area-feed" :aria-current="!codex?'page':undefined" @click="switchPage(false)"><Radio :size="17"/>{{t('AI 动态','AI updates')}}</button>
    <button id="area-codex" aria-controls="area-resets" :aria-current="codex?'page':undefined" @click="switchPage(true)"><SquareTerminal :size="17"/>{{t('Codex 重置','Codex resets')}}</button>
   </nav>
  </div>
  <div class="actions">
   <div class="popup-zone appearance">
    <button class="theme-button" :aria-label="t('外观','Appearance')+' · '+themeNames[theme]" :title="t('外观','Appearance')" :aria-expanded="pop==='theme'" @click="toggle('theme')"><component :is="dark?Moon:Sun" :size="18"/></button>
    <div class="menu" v-if="pop==='theme'">
     <strong>{{t('外观','Appearance')}}</strong>
     <button v-for="id in themes" :key="id" :data-theme-id="id" :aria-pressed="theme===id" @click="theme=id;pop=''"><component :is="themeIcons[id]" :size="16"/>{{themeNames[id]}}<Check v-if="theme===id" :size="15"/></button>
    </div>
   </div>
   <div class="popup-zone time-zone">
    <button class="zone" :aria-expanded="pop==='zone'" @click="toggle('zone')" :aria-label="t('时区','Time zone')+' '+zonename"><Globe :size="17"/><span>{{zonename}}</span><ChevronDown :size="13"/></button>
    <div class="menu" v-if="pop==='zone'"><strong>{{t('时间显示','Display time in')}}</strong><button v-for="(label,id) in zones" :key="id" @click="chooseZone(id)">{{label[lang==='zh'?0:1]}}<Check v-if="zone===id" :size="15"/></button></div>
   </div>
   <div class="language"><button :class="{on:lang==='zh'}" @click="lang='zh'">中</button><i>/</i><button :class="{on:lang==='en'}" @click="lang='en'">EN</button></div>
   <button v-if="codex" class="primary subscribe codex-alert" @click="codexAlerts"><Surface kind="blue"/><Bell :size="16"/>{{t('重置提醒','Alerts')}}</button>
   <button v-else class="primary subscribe" @click="open('bark')"><Surface kind="blue"/><component :is="connected?BellRing:Bell" :size="17"/>{{connected?t('管理提醒','Manage'):t('订阅提醒','Subscribe')}}</button>
  </div>
 </div>
</header>
<main class="shell" id="area-feed" aria-labelledby="area-ai" v-show="!codex">
 <Bulletin v-if="section==='home'" :now="now"/>
 <div v-if="section!=='saved'" class="panels" :class="{wide:section==='calendar'}">
  <section v-if="section==='home'" class="spot" :class="[heroOrg,{discovery:scienceMode}]" @touchstart.passive="heroTouch=$event.touches[0].clientX" @touchend.passive="swipe" aria-roledescription="carousel" :aria-label="scienceMode?category.science:t('近期模型','New models')">
   <div class="planet"><Surface kind="sky" :revision="heroOrg"/></div>
   <div class="hero-inner" :key="hero.id">
    <div class="hero-meta"><img :src="icons[heroOrg]" alt=""/>{{brands[heroOrg]}}<em></em><span>{{scienceMode?tagLabel(hero):t('新模型发布','Model release')}}</span></div>
    <h1 :class="{long:hero.title[lang].length>18}">{{hero.title[lang]}}</h1>
    <p>{{lead(hero.summary[lang],lang==='zh'?78:150)}}</p>
    <div class="hero-more"><button class="read" @click="open('detail',hero)"><Surface kind="clear" :revision="heroOrg"/>{{t('查看详情','View details')}}<ArrowUpRight :size="17"/></button><time>{{shortDate(hero.date,true)}}</time></div>
   </div>
   <div class="carousel"><div class="pips"><button v-for="(it,i) in heroes" :key="it.id" :aria-label="it.title[lang]" :class="{current:i===heroIndex}" @click="heroIndex=i"></button></div>
    <button class="round" :aria-label="t('上一条','Previous release')" @click="slide(-1)"><Surface kind="clear" :revision="heroOrg"/><ChevronLeft :size="17"/></button><button class="round" :aria-label="t('下一条','Next release')" @click="slide(1)"><Surface kind="clear" :revision="heroOrg"/><ChevronRight :size="17"/></button>
   </div>
  </section>
  <section class="calendar card" :class="{big:section==='calendar'}">
   <Surface v-if="section==='home'" kind="ice" :revision="month"/>
   <div class="calendar-head"><h2><button class="square back-to-feed" v-if="section==='calendar'" @click="go('home')" :aria-label="t('返回动态','Back to feed')"><ArrowLeft :size="18"/></button><CalendarDays v-else :size="18"/>{{t('发布日历','Calendar')}}</h2>
    <div class="month-nav"><button class="square" :aria-label="t('上个月','Previous month')" @click="move(-1)"><ChevronLeft :size="16"/></button>
    <button class="month" :title="t('返回本月','Back to this month')" @click="month=today.slice(0,7);selected=''">{{monthLabel(month)}}</button>
    <button class="square" :aria-label="t('下个月','Next month')" @click="move(1)"><ChevronRight :size="16"/></button></div>
   </div>
   <div class="dates" :class="{six:marks.length===42}">
    <span v-for="d in t(['一','二','三','四','五','六','日'],['Mo','Tu','We','Th','Fr','Sa','Su'])" :key="d">{{d}}</span>
    <button v-for="day in marks" :key="day.key" :class="{muted:day.outside,day:true,today:day.key===today,chosen:day.key===selected,marked:day.items.length}" :aria-pressed="day.key===selected"
      :title="day.key+' · '+day.items.length+t(' 条动态',' releases')" :aria-label="day.key+' '+day.items.length+t(' 条动态',' releases')" @click="changeDay(day)">
     <b>{{day.day}}</b>
     <span class="dots"><i v-for="org in day.marks" :class="org" :key="org"></i></span>
     <template v-if="section==='calendar'"><span v-for="it in day.items.slice(0,2)" :key="it.id" class="mini" :class="it.org">{{it.title[lang]}}</span></template>
    </button>
   </div>
   <div class="legend"><span v-for="org in groups" :key="org"><i :class="org"></i>{{brands[org]}}</span><button class="legend-research" @click="selectTopic('science')" :title="category.science"><i class="science"></i>{{t('科研','Science')}}</button></div>
  </section>
 </div>
 <Explore v-if="section==='home'&&!codex" :items="items" :now="now" :services="services" :projects="projects" @detail="open('detail',$event)"/>
 <section id="feed" :class="{standalone:section==='saved'}">
  <div class="feed-head">
   <div class="heading"><button class="square back-to-feed" v-if="section==='saved'" @click="go('home')" :aria-label="t('返回动态','Back to feed')"><ArrowLeft :size="18"/></button><h2>{{title}}</h2><button class="clear-date" v-if="selected" @click="selected=''" :aria-label="t('清除日期','Clear date')"><X :size="15"/></button>
   <span v-if="section==='saved'" class="subtext">{{t('保存在当前浏览器','Saved in this browser')}}</span>
   <button v-else class="status" :class="{slow:offline||degraded||checked&&now-checked>900000}" @click="refresh(true)" :title="t('刷新动态','Refresh releases')"><i></i>{{status}}<RefreshCw :class="{spin:syncing}" :size="13"/></button></div>
   <div class="controls">
    <div class="view-actions">
     <button class="view-action calendar-view" :aria-pressed="section==='calendar'" :aria-label="t('发布日历','Release calendar')" :title="t('发布日历','Release calendar')" @click="go(section==='calendar'?'home':'calendar')"><CalendarDays :size="16"/><span>{{t('日历','Calendar')}}</span></button>
     <button class="view-action saved-view" :aria-pressed="section==='saved'" :aria-label="t('我的收藏','Saved releases')" :title="t('我的收藏','Saved releases')" @click="go(section==='saved'?'home':'saved')"><Bookmark :size="16" :fill="section==='saved'?'currentColor':'none'"/><span>{{t('收藏','Saved')}}</span><b v-if="saved.length">{{saved.length}}</b></button>
    </div>
    <label class="search"><Search :size="17"/><input type="text" :aria-label="t('搜索动态','Search releases')" v-model="query" :placeholder="t('搜索动态…','Search releases…')"><button v-if="query" :aria-label="t('清除搜索','Clear search')" @click="query=''"><X :size="15"/></button></label>
    <div class="popup-zone">
     <button class="filter" :aria-expanded="pop==='category'" :class="{applied:type}" @click="toggle('category')"><SlidersHorizontal :size="16"/>{{type?category[type]:t('全部类型','All types')}}<ChevronDown :size="14"/></button>
     <div v-if="pop==='category'" class="menu types"><button v-for="id in ['',...topics]" :key="id" @click="selectTopic(id)"><Atom v-if="id==='science'" :size="15"/>{{id?category[id]:t('全部类型','All types')}}<Check v-if="type===id" :size="15"/></button></div>
    </div>
   </div>
  </div>
  <div class="stream card">
   <div class="brands" :class="{sorting}">
    <button :aria-pressed="!group" @click="selectProvider('')"><Layers :size="16"/>{{t('全部','All')}}</button>
    <div ref="strip" class="tab-sort" role="group" :aria-label="t('厂商筛选，可拖动排序','Providers, drag to reorder')">
     <button v-for="id in order" :key="id" :data-provider="id" :aria-pressed="group===id" @click="selectProvider(id)"
       aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight" :title="t('拖动排序，或用 Alt + 左右方向键','Drag to reorder or use Alt + Left / Right')"
       @keydown.alt.left.prevent="shift(id,-1)" @keydown.alt.right.prevent="shift(id,1)">
      <img :class="id" :src="icons[id]" alt="" draggable="false">{{brands[id]}}
     </button>
    </div>
    <span class="result-count">{{t('共 '+visible.length+' 条',visible.length+' releases')}}</span>
    <Surface kind="selection" :revision="[group,lang,section,order.join(),revision].join('/')"/>
   </div>
   <article v-for="it in visible.slice(0,pageSize)" :key="it.id" class="news-row">
    <div class="avatar" :class="it.org"><img :src="icons[it.org]" :alt="brands[it.org]"></div>
    <div class="info">
     <div class="name"><h3><button @click="open('detail',it)">{{it.title[lang]}}</button></h3><span :class="['tag',it.category]">{{tagLabel(it)}}</span></div>
     <p>{{it.summary[lang]}}</p>
     <div class="mobile-meta">{{brands[it.org]}} · {{shortDate(it.date,true)}}</div>
    </div>
    <time :datetime="it.date">{{shortDate(it.date)}}</time>
    <button class="save" :class="{pinned:saved.includes(it.id)}" :aria-pressed="saved.includes(it.id)" :aria-label="(saved.includes(it.id)?t('取消收藏','Remove bookmark'):t('收藏','Bookmark'))+' '+it.title[lang]" @click="bookmark(it)"><Bookmark :size="18" :fill="saved.includes(it.id)?'currentColor':'none'"/></button>
    <a class="ext" :href="it.url" target="_blank" rel="noopener noreferrer" :aria-label="t('官方原文','Official source')+' '+it.title[lang]" :title="t('官方原文','Official source')"><ArrowUpRight :size="19"/></a>
   </article>
   <div class="empty" v-if="!visible.length"><component :is="section==='saved'&&!saved.length?Bookmark:CalendarOff" :size="30"/>
    <h3>{{section==='saved'&&!saved.length?t('还没有收藏','No saved releases yet'):t('没有匹配的动态','No matching releases')}}</h3>
    <button @click="section==='saved'&&!saved.length?go('home'):reset()">{{section==='saved'&&!saved.length?t('去浏览最新动态','Explore the feed'):t('清除筛选','Clear filters')}}<ArrowRight :size="16"/></button>
   </div>
   <button v-else-if="pageSize<visible.length" class="more" @click="pageSize+=8">{{t('加载更多','Load more')}}<ChevronDown :size="16"/></button>
  </div>
 </section>
 <section class="banner">
  <span class="banner-icon"><BellRing :size="23"/></span><div><h3>{{t('只在重要更新时提醒我','Only the updates that matter')}}</h3><p>{{t('用 Bark 接收手机通知，关闭网页和电脑后依然有效。','Get Bark notifications even when your browser and computer are off.')}}</p></div>
  <button @click="open('bark')">{{connected?t('管理提醒','Manage alerts'):t('设置提醒','Set up alerts')}}<ArrowRight :size="16"/></button>
 </section>
</main>
<main id="area-resets" class="shell" aria-labelledby="area-codex" v-show="codex"><CodexPanel v-if="visited" :active="codex" :linked-record="resetLink?.[1]" @subscribe="codexAlerts"/></main>
<footer class="shell"><span>Orbit Echo <span>·</span> {{t('独立追踪站','Independent tracker')}}</span><button @click="open('about')">{{t('数据来源与隐私','Sources & privacy')}}<Info :size="14"/></button></footer>
<dialog v-if="modal" ref="surface" :class="'dialog '+modal" aria-labelledby="dialog-title" @cancel.prevent="dismiss" @click.self="dismiss">
 <div class="dialog-content">
  <button class="close square" :aria-label="t('关闭','Close')" @click="dismiss"><X :size="20"/></button>
  <div v-if="modal==='detail'" class="detail-meta"><img :class="active.org" :src="icons[active.org]" alt="">{{brands[active.org]}}<span :class="['tag',active.category]">{{tagLabel(active)}}</span></div>
  <h2 id="dialog-title">{{dialogTitle}}</h2>
  <template v-if="modal==='detail'">
   <time>{{shortDate(active.date,true)}}<span v-if="active.field"> · {{active.field[lang]}}</span><span v-if="active.createdAt"> · {{t('收录于 ','Indexed at ')}}{{clock(active.createdAt)}} {{zonename}}</span></time>
   <p>{{active.summary[lang]}}</p><p v-if="active.detail?.[lang]">{{active.detail[lang]}}</p>
   <div class="detail-actions">
    <Share :title="active.title[lang]" :text="active.summary[lang]" :url="active.url" :label="brands[active.org]+' · '+shortDate(active.date,true)" :subtitle="tagLabel(active)"/>
    <a class="primary" target="_blank" rel="noreferrer noopener" :href="active.url">{{t('查看官方原文','Official source')}}<ExternalLink :size="15"/></a>
    <button class="secondary" @click="bookmark(active)"><component :is="saved.includes(active.id)?BookmarkCheck:Bookmark" :size="16"/>{{saved.includes(active.id)?t('已收藏','Saved'):t('收藏','Save')}}</button>
   </div>
  </template>
  <Subscription v-else-if="modal==='bark'" @bound="connected=$event"/>
  <CodexSubscription v-else-if="modal==='codex-bark'"/>
  <template v-else>
   <p>{{t('星轨追踪 OpenAI、Claude、DeepSeek 和 Gemini 的重要更新。科研栏目收录 AI 直接参与的重大成果。OpenAI 数学仓库的重大新手稿可在独立核验前发布，均明确标注「待复核」。','Orbit Echo follows OpenAI, Claude, DeepSeek and Gemini. We cover major scientific work with a direct AI contribution. Significant new manuscripts from OpenAI Math are marked pending review until independently checked.')}}</p>
   <p>{{t('Codex 板块展示公开重置记录和发卡公告，不读取个人余额。两个板块都可以单独管理 Bark 提醒。','Codex shows public reset records and card offers without accessing your quota. Each section has its own Bark settings.')}}</p>
   <div class="sources"><a href="https://github.com/Chester-chs/Orbit-Echo" target="_blank" rel="noopener noreferrer">GitHub<ArrowUpRight :size="14"/></a></div>
   <div class="sources"><a v-for="[name,url] in [['OpenAI','https://developers.openai.com/api/docs/changelog'],['Claude','https://platform.claude.com/docs/en/release-notes/overview'],['DeepSeek','https://api-docs.deepseek.com/zh-cn/updates/'],['Gemini','https://aistudio.google.com/docs/changelog']]" :key="name" :href="url" target="_blank" rel="noreferrer noopener">{{name}}<ArrowUpRight :size="14"/></a></div>
   <p>{{t('历史动态由人工选录。后续更新由自动监控和 AI 筛选，可能延迟或遗漏，请以官方原文为准。日历保留官方日期；没有发布日期时使用收录日期。时区只影响当前日期与时刻显示。','Past highlights are curated. Automated monitoring and AI selection may miss or delay updates. Check the original source. The calendar uses official dates or, if unavailable, the date first seen. Time zones apply to today and clock times.')}}</p>
   <div class="sources"><a v-for="[name,url] in [['Google DeepMind','https://deepmind.google/blog/'],['MIT','https://news.mit.edu/topic/artificial-intelligence2'],['NASA','https://science.nasa.gov/'],['Microsoft Research','https://www.microsoft.com/en-us/research/blog/']]" :key="name" :href="url" target="_blank" rel="noreferrer noopener">{{name}}<ArrowUpRight :size="14"/></a></div>
   <p>{{t('收藏、主题和标签顺序只保存在当前浏览器。设备密钥加密保存。AI 提醒使用本站 Cookie 管理，Codex 提醒的管理凭证保存在当前浏览器。退订时删除对应的设备地址。','Bookmarks, theme and tab order stay in this browser. Device keys are encrypted. AI alerts use a first-party cookie. Codex stores a management token in this browser. Unsubscribing removes the address for that section.')}}</p>
   <p class="credits">{{t('独立项目，与上述机构无隶属关系。','Independent project. No affiliation with these providers.')}} <a href="/licenses.txt" target="_blank" rel="noopener">{{t('开源致谢','Credits')}}</a></p>
  </template>
 </div>
</dialog>
<div v-if="notice&&!modal" role="status" class="toast">{{notice}}</div>
</template>
