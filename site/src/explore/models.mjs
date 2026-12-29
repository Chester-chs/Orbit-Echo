export const snapshot='2026-12-27'
export const models=[
 {id:'openai',name:'GPT-6.3 Astra',arc:'openai-gpt-6-3-astra'},
 {id:'claude',name:'Claude Opus 5.6',arc:'anthropic-claude-opus-5-6'},
 {id:'gemini',name:'Gemini 4 Carbon',arc:'google-gemini-4-carbon'},
 {id:'deepseek',name:'DeepSeek V4.1 Flash 1214',arc:'deepseek-v4-1-flash-1214'}
]
// Vals rows use published percentages and USD per test. ARC rows use Standard only.
export const studies=[
 {name:'Terminal-Bench 4.1',label:['终端任务','Terminal'],url:'https://www.vals.ai/benchmarks/terminal-bench-4-1',
  detail:['用 Mini-SWE-agent 完成 66 项终端任务，取三轮单次通过率的平均值。','Mini-SWE-agent tackles 66 terminal tasks. Scores average single-attempt pass rates over three runs.'],
  scores:{openai:[71.72,5.53],claude:[67.17,2.56],gemini:[64.14,7.45],deepseek:[44.95,0.68]}},
 {name:'Vibe Code Bench v1.1.1',label:['网页开发','Web apps'],url:'https://www.vals.ai/benchmarks/vibe-code-v1-1-1',
  detail:['用 OpenHands 从零开发网页应用，按各应用的界面测试通过率取平均。','OpenHands builds web apps from scratch. Scores average the UI test pass rates across apps.'],
  scores:{openai:[85.22,16.01],claude:[80.47,5.53],gemini:[75.77,8.25],deepseek:[72.93,0.56]}},
 {name:'Excel Modeling Benchmark v1.1',label:['表格建模','Excel'],url:'https://www.vals.ai/benchmarks/emb-v1-1',
  detail:['填写模板并从零建立财务模型，考查数值、公式和格式。','Models complete templates and build financial workbooks from scratch. Grading covers values, formulas and presentation.'],
  scores:{openai:[78.23,5.03],claude:[76.48,2.13],gemini:[76.47,5.76],deepseek:[69.31,0.30]}},
 {name:'ARC-AGI-3 · Standard',label:['交互推理','Reasoning'],url:'https://arcprize.org/leaderboard',arc:true,
  detail:['在 55 个陌生游戏中探索规则。取标准框架下各型号已公布的最高分，衡量相对人类的通关效率。','Agents infer rules in 55 unfamiliar games. Each score measures efficiency relative to humans at the best published Standard setting.'],
  scores:{openai:[83.0,'Max'],claude:[86.6,'XHigh'],gemini:[65.1,'Low'],deepseek:[1.2,'Max']}}
]
export function compareRows(study,byCost=false){
 return models.map(model=>{
  const [score,value]=study.scores[model.id]
  return {...model,score,value}
 }).sort((a,b)=>byCost&&!study.arc?a.value-b.value:b.score-a.score)
}
