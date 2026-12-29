import {archivedTranslations} from './translations-zh.mjs';

// Match the original wording, never an ID or a translated date. Preserve each
// post's trailing links even when a mirror strips, appends or rewrites them.
const resetCopy = new Map([
 ["We thought about shipping some spyware, but instead we're going to stick to the script and ship a reset by 4pm PST. Enjoy.",
  '我们本来想发点间谍软件，最后还是按原计划，在太平洋标准时间下午 4 点前重置额度。用得开心！'],
 ['At 4pm PST today, something was pressed. It takes 10-15 minutes for the world to notice.',
  '今天太平洋标准时间下午 4 点，有人按下了按钮。各地用户需要等 10 到 15 分钟才能看到变化。'],
 ['Plus reset got a bit stuck, but done now. Tomorrow there is another one to celebrate the holidays. Lands by 4pm PST.',
  'Plus 的额度重置遇到了一点问题，现在已经完成。为庆祝节日，明天还会再重置一次，最晚在太平洋标准时间下午 4 点完成。'],
 ['Mostly propagated. Second reset landing tomorrow by 4pm PST. Enjoy the holidays.',
  '大部分账号已经生效。第二次重置最晚在明天太平洋标准时间下午 4 点完成。节日快乐！'],
 ['OK fine. Reset landing tomorrow by 4pm PST. Merry GPT-6.3 Astra.',
  '好吧，明天太平洋标准时间下午 4 点前重置额度。祝大家 GPT-6.3 Astra 节快乐！'],
 ['Happy GPT-6.3 Astra day. Reset landed.', 'GPT-6.3 Astra 发布日快乐！额度已重置。'],
 ["Fun fact, 3X usage for GPT-6.3 Astra means that the resets hit 3X harder 👀 Another fun fact, today is OpenAI's 11th birthday. It's December 11. Tweet went out at 11:11. Two reasons to celebrate. Reset lands by 8pm PST. Enjoy.",
  'GPT-6.3 Astra 的用量提高到三倍，每次重置也能恢复三倍的额度了 👀\n\n今天还是 OpenAI 的 11 岁生日。12 月 11 日，特意在 11:11 发了这条推文。\n\n双喜临门！太平洋标准时间晚上 8 点前重置额度。用得开心！'],
 ['Banked reset is online','重置卡已上线。'],
 ['To all the ChatGPT Business teams out there. We have two small things for you, a banked reset and fast mode at no extra charge through Dec 31. Have fun!',
  '送给所有 ChatGPT Business 团队两份小礼物：一张重置卡，以及截至 12 月 31 日无需额外付费的快速模式。用得开心！'],
 ['We shipped some good updates to dots today and the banked reset has been activated and should land in everyones accounts sometime soon!',
  '今天我们为 dots 发布了几项更新，重置卡也已启用，预计很快会陆续发到大家的账号。'],
 ['Thursday is feeling codexy to me. Perhaps also a good time for a banked reset.',
  '感觉周四很适合用 Codex。也许也是发张重置卡的好时机。'],
 ['Day 26/ You can now easily switch between multiple accounts on mobile, and coming soon to desktop too. Next two days will be resets… banked… do with this what you may 👀.',
  '第 26 天。手机端现在能轻松切换多个账号，桌面端也即将支持。接下来两天会发重置卡，怎么用就看你们了 👀。'],
 ['Day 28/ Banked 2/2','第 28 天。两张重置卡中的第 2 张。'],
 ['Banked 1/2','两张重置卡中的第 1 张。'],
 ['I demand a banked reset','我要求发一张重置卡！'],
 ['Lands by midnight PST.','最晚在太平洋标准时间午夜生效。'],
 ['Landing sometime today by EOD PST','将在今天结束前生效，以太平洋标准时间为准。'],
 ['Landing within the next 2 hours','将在接下来两小时内生效。'],
 ['Global reset landing by EOD PST time. Enjoy','太平洋标准时间今天结束前将完成全局重置。用得开心！'],
 ['My dot just confirmed that the reset is done','我的 dot 刚刚确认，重置已完成。'],
 ['Took a while longer to propagate, but all done. Tomorrow, we reset again. Will just say that it will by by EOD and not a specific time to give a little more flexibility.',
  '这次全部生效花的时间久了一点，现在已经完成。明天还会再重置一次。这次只说当天结束前完成，不定具体时间，留一点余地。'],
 ["Global reset tomorrow around 4pm PST. We're so back",'明天太平洋标准时间下午 4 点左右全局重置。我们又回来了！'],
 ['It is all propagated. Enjoy some mad codexing tomorrow. Fun week ahead too.','已全部生效。明天尽情用 Codex 吧，接下来这一周也很精彩。'],
 ["We made a billing mistake at launch of GPT-6.2 that incorrectly discounted GPT-6.2 Astra and Sol usage for most users. We’ve fixed this now, so the same work will use more of your plan’s usage allowance. Comparing to last week, you will reach your limits 40% faster on GPT-6.2 Astra and 25% faster on Sol. You should still see these go further in usage compared to 6 Astra and 6.1 Sol. Other models weren’t affected, and we won’t charge you for the difference on past usage. As a small token to apologize for the mistake, we’ll be adding one banked reset for everyone on Go, Plus, Pro, and Business.",
  'GPT-6.2 发布时，我们的计费出了错，给大多数用户的 GPT-6.2 Astra 和 Sol 用量多打了折。\n\n问题现已修复，因此同样的工作会消耗更多套餐额度。与上周相比，GPT-6.2 Astra 会快 40% 达到上限，Sol 会快 25%。不过，它们仍比 6 Astra 和 6.1 Sol 更耐用。其他模型不受影响，过去少计的用量也不会补收。\n\n为表歉意，我们会给 Go、Plus、Pro 和 Business 的每位用户加一张重置卡。'],
 ["We shipped four things that were deemed good to great and some math proofs, but the vote is clear and the community demands a reset. I did calibrate it and it *seems* that the game is rigged in reset's favor, but such are the rules at the moment. Therefore ... the reset has been processed. Enjoy!",
  '我们发布了四项评价从不错到很棒的更新，还有一些数学证明，但投票结果很明确：大家要的是重置。我校准过，这个游戏*似乎*偏向重置，但目前规则就是这样。\n\n所以……重置已经完成。用得开心！'],
 ['Because we are beyond happy to have Astra rolled out today ahead of schedule and you have been super patient with us (not really, but it’s ok!)… we will do the full banked reset today too for all Plus, Pro and Business users. Lands end of day. Happy Astra day and enjoy a phenomenal weekend. PS: If you create the account or upgrade before 8pm PT you will get it too. Still time!',
  'Astra 今天提前上线，我们高兴极了，大家也一直非常耐心（其实没有，不过没关系！）……所以今天也会给所有 Plus、Pro 和 Business 用户发一张完整的重置卡，当天结束前到账。\n\nAstra 日快乐，周末愉快！\n\n另外，太平洋时间晚上 8 点前注册或升级也能领到，还来得及！'],
 ["We will give one banked reset for every day you don't have access to Astra on your paid ChatGPT plan, starting today. Team is moving mountains to give access as fast as we can. First one will land in ~ 3 hours. There is still time to create your account if you don't have one.",
  '从今天起，付费 ChatGPT 套餐每有一天用不上 Astra，我们就补一张重置卡。团队正在全力以赴，尽快开放使用。\n\n第一张约 3 小时后到账。还没有账号的话，现在注册也来得及。'],
 ['Good Sunday. Reset has been propagated to accounts and we landed some fixes to usage for things mentioned yesterday as issues we found. You should feel a positive difference. More to come tomorrow and will keep communicating.',
  '周日好。重置已在各账号生效，昨天提到的用量问题也修复了一部分，大家应该能感觉到改善。明天还有更多更新，我们会继续同步进展。'],
 ["Introducing... another usage limit reset for all our ChatGPT Work and Codex users. Should land over next 30 minutes. Hope you have an awesome weekend. Thank you for pushing our systems to the absolute limit, we have never seen traffic increase so quickly. Keep the feedback coming and we'll keep shipping.",
  '隆重推出……所有 ChatGPT Work 和 Codex 用户的又一次额度重置，预计 30 分钟内陆续生效。周末愉快！\n\n感谢大家把我们的系统用到极限，我们从没见过流量涨得这么快。欢迎继续反馈，我们也会继续更新。'],
 ['Enjoy a full reset of your usage limits for ChatGPT Work and Codex. Propagating in the next hour.@_rajanagarwal just joined to work on model research and push on coding capabilities. You can thank him for pressing the button today.',
  'ChatGPT Work 和 Codex 的使用额度已全部重置，将在一小时内陆续生效。@_rajanagarwal 刚加入团队，负责模型研究并提升编程能力。今天的按钮是他按的，记得谢谢他。'],
 ['This codex issue is now fully resolved and stable for the last couple of hours. You have come to expect it, but yes, that means we will be reseting rate limits in a bit. Enjoy.',
  '这个 Codex 问题已彻底解决，过去几个小时一直稳定。大家应该已经猜到了：没错，我们稍后会重置使用额度。用得开心！']
]);

function resetTranslation(original) {
 if (typeof original!=='string') return;
 const source=original.replace(/(?:\s+(?:https?:\/\/|pic\.twitter\.com\/)\S+)+\s*$/,'');
 const copy=resetCopy.get(source.replace(/\s+/g,' ').trim());
 if(copy)return copy+original.slice(source.length);
}
export function needsChineseTranslation(text='') {
 const prose=String(text).replace(/https?:\/\/\S+|@[\w]+|\b(?:GPT-[\w.-]+|Codex|ChatGPT(?: Work)?|OpenAI|Tibo|Sol|Astra|Luna|AIPlanWatch|FxEmbed)\b/gi,'');
 return /\p{L}/u.test(prose)&&!/[\u3400-\u9fff]/.test(text);
}
// Mirrors use a general-purpose translator. Correct its recurring reset mistakes
// only when the original wording shows what was meant. The original is never edited.
function polishTranslation(original,text) {
 if(/\bbanked resets?\b/i.test(original))text=text.replace(/(?:在线)?(?:银行|存储|储存|储备|存款)(?:的)?重置(?:[券卡])?/g,'重置卡');
 if(!/\breset(?:s|t?ing)?\b/i.test(original))return text;
 text=text.replace(/重置券/g,'重置卡').replace(/全球重置/g,'全局重置').replace(/重新设置(?=了?(?:您的|你的)?(?:速率|使用|用量|额度|限制))/g,'重置');
 if(/\bship(?:ping)? (?:a |the )?reset\b/i.test(original))text=text.replace(/(?:发送|发布|推出)重置软件/g,'重置额度');
 text=text.replace(/重置着陆/g,'重置生效').replace(/(重置[^。，！？\n]{0,36})着陆/g,'$1生效');
 if(/\bland(?:s|ing|ed)?\b/i.test(original))text=text.replace(/着陆/g,'生效');
 if(/\bpropagat/i.test(original))text=text.replace(/传播(?:给|到|至)(?=所有|全部|每)/g,'覆盖').replace(/(?:已|已经)传播/g,'已生效').replace(/(内|后)传播/g,'$1陆续生效');
 return text.replace(/(在|于)? ?EOD(?: ?之?前)?/g,(match,at)=>/前$/.test(match)?(at||'')+'当天结束前':(at||'')+'当天结束时');
}
export function chineseText(original,provided='') {
 const edited=resetTranslation(original);
 if(edited)return edited;
 if(Object.hasOwn(archivedTranslations,original))return polishTranslation(original,archivedTranslations[original]);
 if(typeof provided==='string'&&provided.trim()&&!provided.includes('中文译文正在准备中')&&(/[\u3400-\u9fff]/.test(provided)||!/[A-Za-z]/.test(provided)))return polishTranslation(original,provided);
 if(typeof original==='string'&&/[\u3400-\u9fff]/.test(original))return original;
 if(typeof original!=='string'||!original.trim())return '暂无可显示的推文原文。';
 if(!needsChineseTranslation(original))return original;
 return '【暂无中文译文，以下为原文】\n'+original;
}
export function localizedWindow(value,language='zh') {
 if(language!=='zh')return value||'';
 if(/[\u3400-\u9fff]/.test(value||''))return value;
 const hours=value?.match(/^within\s+(\d+)\s*(?:h|hours?)$/i);
 if(hours)return `未来 ${hours[1]} 小时内`;
 return ({tomorrow:'明天（以来源记录时刻为准）',today:'今天（以来源记录时刻为准）'})[value?.toLowerCase()]||'具体时间请查看预测依据';
}
export function displayText(record,language='zh') {
 return language==='zh'?chineseText(record.original||record.context,record.translation):record.original||record.context||'Original text unavailable';
}

export function sourceTextKey(record){
 return record?.textStatus==='mirror'&&['https://codex-reset.com/api/feed','https://codex-reset.com/tibo/x'].includes(record.textSource)?'text_codexreset':'text_'+record?.textStatus;
}
