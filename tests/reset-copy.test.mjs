import test from 'node:test';
import assert from 'node:assert/strict';
import {chineseText} from '../src/lib/localized-content.mjs';
import {archivedTranslations} from '../src/lib/translations-zh.mjs';
test('machine translations use one term for banked resets and plain reset wording',()=>{
 assert.equal(chineseText('A banked reset for all','为所有人提供银行重置'),'为所有人提供重置卡');
 assert.equal(chineseText('One banked reset','一次存储重置'),'一次重置卡');
 assert.equal(chineseText('Global reset at noon','中午全球重置'),'中午全局重置');
 assert.equal(chineseText('Reset lands soon','重置很快着陆'),'重置很快生效');
 assert.equal(chineseText('Reset propagated to all users','重置已传播给所有用户'),'重置已覆盖所有用户');
 assert.equal(chineseText('Reset by EOD','在 EOD 之前重置'),'在当天结束前重置');
 assert.equal(chineseText('Reset by EOD','将在EOD前重置'),'将在当天结束前重置');
 // Unrelated posts keep their own meaning of the same words.
 assert.equal(chineseText('The rocket landed at the bank','火箭在银行着陆'),'火箭在银行着陆');
});
test('hand-written copy keeps the links of the original post',()=>{
 const original="Global reset tomorrow around 4pm PST. We're so back https://t.co/abc";
 assert.equal(chineseText(original,'x'),'明天太平洋标准时间下午 4 点左右全局重置。我们又回来了！ https://t.co/abc');
});
test('no archived reset translation shows a rejected phrase',()=>{
 for(const original of Object.keys(archivedTranslations))if(/reset/i.test(original))
  assert.doesNotMatch(chineseText(original),/银行重置|重置着陆|重置软件|重置券|全球重置/,original);
});
