// The only accepted GitHub scientific source is a dated OpenAI Math release.
const history='https://github.com/openai/math/blob/main/history.md#'
const months=['january','february','march','april','may','june','july','august','september','october','november','december']
export function mathURL(day){
 if(!/^20\d\d-\d\d-\d\d$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)return null
 const [y,m,d]=day.split('-')
 return history+months[Number(m)-1]+'-'+Number(d)+'-'+y
}
export function mathDay(url){
 if(typeof url!=='string'||!url.startsWith(history))return null
 const parts=/^([a-z]+)-(\d{1,2})-(20\d\d)$/.exec(url.slice(history.length))
 if(!parts)return null
 const date=parts[3]+'-'+String(months.indexOf(parts[1])+1).padStart(2,'0')+'-'+parts[2].padStart(2,'0')
 return mathURL(date)===url?date:null
}
export const pendingReview={zh:'数学手稿 · 待独立复核',en:'Mathematical manuscripts · pending independent review'}

// Manually checked against PR #8 and the scope notes for families 382–384.
// Static history is display-only. It does not create a personal or visitor subscription job.
export const decemberMath={
 id:'science-openai-math-2026-12-12',date:'2026-12-12',org:'openai',category:'science',
 url:mathURL('2026-12-12'),field:{zh:'数学 · 数论与超越数论',en:'Mathematics · Number theory'},
 title:{zh:'OpenAI 公布 12 篇数学手稿',en:'OpenAI publishes 12 math manuscripts'},
 summary:{
  zh:'OpenAI 的内部 AI 模型提出涉及广义黎曼猜想、abc 猜想和 Schanuel 猜想等问题的证明。部分命题附有 Lean 形式化材料，尚待独立复核。',
  en:'An internal AI model proposes proofs concerning the generalized Riemann hypothesis, the abc conjecture and Schanuel’s conjecture. The manuscripts include Lean artifacts for selected statements and are pending independent review.'
 },
 detail:{
  zh:'这批手稿分为三组，分别涉及超越数论、丢番图问题和戴德金 ζ 函数的扩展黎曼猜想。最后一组涵盖经典黎曼猜想及本原狄利克雷特征的广义黎曼猜想。\n\n手稿版本标注为 12 月 11 日，官方仓库于 12 月 12 日合并。合并说明列出了 27 项针对新结果的 Lean 核验任务，并注明准备该次提交时未运行 Lean 和 Comparator。公开手稿和形式化材料不能替代独立审查。',
  en:'The three families concern transcendence, Diophantine problems and the extended Riemann hypothesis for Dedekind zeta functions. The last includes the classical Riemann hypothesis and the generalized form for primitive Dirichlet characters.\n\nThe manuscripts are dated December 11. The December 12 merge lists 27 Lean challenges for selected new statements. The authors report that they did not run Lean or Comparator while preparing this pull request.'
 }
}
