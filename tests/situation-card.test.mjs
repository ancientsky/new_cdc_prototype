// 首頁疫情卡四種樣版（cardStyle）：前台渲染、退回規則、schema、疫情發布表單的選擇器與預覽。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import { sitCard, CARD_STYLES, cardStyleOf, splitMetricValue } from '../src/templates/public/_partials.mjs';
import * as home from '../src/templates/public/home.mjs';
import * as adminSit from '../src/templates/admin/situation.mjs';
import { validateSite } from '../scripts/lib/validate.mjs';
import { govern } from './helpers.mjs';

const site = govern();
const ctx = (lang = 'zh-TW') => makeCtx(site, lang, { path: '/', alternates: ['zh-TW', 'en'] });
// 資料更新輪（2026-12-14）：current.json 改為真實資料，樣版測試改用封存的態勢（history/2026-09-21.json）當固定輸入，數字與週標才不會每週變
const FIXTURE = JSON.parse(fs.readFileSync(new URL('../content/situation/history/2026-09-21.json', import.meta.url), 'utf8'));
const flu = FIXTURE.items.find((i) => i.disease === 'disease.influenza');
const str = (r) => String(r);

test('四種樣版都有標籤與說明；沒填或填錯退回 standard', () => {
  assert.deepEqual(Object.keys(CARD_STYLES), ['standard', 'chart', 'advice', 'minimal']);
  for (const v of Object.values(CARD_STYLES)) assert.ok(v.label && v.desc);
  assert.equal(cardStyleOf({}), 'standard');
  assert.equal(cardStyleOf({ cardStyle: 'fancy' }), 'standard');
  assert.equal(cardStyleOf({ cardStyle: 'minimal' }), 'minimal');
});

test('standard：數字、指標、建議都在', () => {
  const h = str(sitCard(ctx(), { ...flu, cardStyle: 'standard' }));
  assert.match(h, /c-sit-card--style-standard/);
  for (const k of ['c-sit-card__metric', 'c-sit-card__desc', 'c-sit-card__advice', '12%', flu.advice]) assert.ok(h.includes(k), k);
  assert.ok(!h.includes('c-sit-card__spark'));
});

test('chart：多一條近週趨勢線與頭尾週標；沒有 weekly 時退回 standard', () => {
  const h = str(sitCard(ctx(), { ...flu, cardStyle: 'chart' }));
  assert.match(h, /c-sit-card--style-chart/);
  assert.match(h, /<figure class="c-sit-card__spark"><svg class="c-chart c-chart--spark"/);
  assert.match(h, /<span>W33<\/span><span>近 6 週<\/span><span>W38<\/span>/);
  assert.ok(h.includes(flu.advice));
  const en = str(sitCard(ctx('en'), { ...flu, cardStyle: 'chart' }));
  assert.match(en, /last 6 weeks/);
  const noWeekly = str(sitCard(ctx(), { ...flu, cardStyle: 'chart', weekly: undefined, weeklyLabels: undefined }));
  assert.match(noWeekly, /c-sit-card--style-standard/);
  assert.ok(!noWeekly.includes('c-sit-card__spark'));
});

test('advice：建議放最前面成為主句，數字退到一行小字', () => {
  const h = str(sitCard(ctx(), { ...flu, cardStyle: 'advice' }));
  assert.match(h, /c-sit-card--style-advice/);
  assert.ok(h.indexOf('c-sit-card__lead') < h.indexOf('c-sit-card__line'));
  assert.match(h, new RegExp(`<p class="c-sit-card__lead">${flu.advice}</p>`));
  assert.match(h, /<b class="c-sit-card__num">12%<\/b>/);
  assert.ok(!h.includes('c-sit-card__metric'));
});

test('minimal：只有疾病、狀態與一行指標；沒有建議', () => {
  const h = str(sitCard(ctx(), { ...flu, cardStyle: 'minimal' }));
  assert.match(h, /c-sit-card--style-minimal/);
  assert.match(h, /c-sit-card__line/);
  assert.ok(!h.includes(flu.advice));
  assert.ok(!h.includes('c-sit-card__advice'));
  assert.match(h, /<span class="sr-only">上升<\/span>/, '趨勢仍有讀屏文字');
});

test('首頁：釘選疾病各依 current.json 的 cardStyle 渲染；示範資料一律標準版，換成其他樣版就跟著變', () => {
  const h = str(home.render(ctx()));
  const styles = [...h.matchAll(/c-sit-card--style-(\w+)/g)].map((m) => m[1]);
  assert.ok(styles.length >= 4 && styles.every((s) => s === 'standard'), `示範資料應全為 standard：${styles}`);
  const alt = structuredClone(site);
  alt.situation.items.find((i) => i.pinned).cardStyle = 'advice';
  const h2 = str(home.render(makeCtx(alt, 'zh-TW', { path: '/', alternates: ['zh-TW', 'en'] })));
  assert.match(h2, /c-sit-card--style-advice/);
});

test('schema：cardStyle 只接受四個值', () => {
  const bad = structuredClone(site);
  bad.situation.items[0].cardStyle = 'fancy';
  const errs = validateSite(bad).filter((e) => /cardStyle/.test(e));
  assert.ok(errs.length >= 1, '應擋下不合法的 cardStyle');
  assert.deepEqual(validateSite(site), [], '目前 current.json 應通過');
});

test('疫情發布表單：頁名已改、四個樣版單選、預覽與並排比較容器、現況表有樣版欄', () => {
  const h = str(adminSit.render(makeCtx(site, 'zh-TW', { path: '/admin/situation/', alternates: ['zh-TW'] })));
  assert.match(adminSit.meta().title, /^疫情發布/);
  assert.ok(!h.includes('態勢發布'));
  for (const k of Object.keys(CARD_STYLES)) assert.match(h, new RegExp(`name="s-style" value="${k}"`));
  for (const k of ['id="s-preview"', 'id="s-compare"', 'id="s-style-now"', '<th scope="col">樣版</th>']) assert.ok(h.includes(k), k);
  assert.match(h, /<td>標準<\/td>/);
});

// 第八十四輪：登革熱卡主數字「282 例（境外移入 250 例）」換成三行、箭頭獨占一行，四張卡對不齊
test('第八十四輪：主數字結尾括號移到指標名稱後；地圖連結在「建議」上方，「建議」維持最後一個元素', () => {
  assert.deepEqual(splitMetricValue('282 例（境外移入 250 例）'), ['282 例', '（境外移入 250 例）']);
  assert.deepEqual(splitMetricValue('282 cases (250 imported)'), ['282 cases', '(250 imported)']);
  assert.deepEqual(splitMetricValue('88,986 人次'), ['88,986 人次', '']);
  assert.deepEqual(splitMetricValue(undefined), ['', '']);
  const dengue = { ...FIXTURE.items.find((i) => i.disease === 'disease.dengue'), metricValue: '282 例（境外移入 250 例）', metricLabel: '2026 年累計登革熱確定病例', cardStyle: 'standard' };
  for (const style of ['standard', 'chart']) {
    const h = str(sitCard(ctx(), { ...dengue, cardStyle: style, weekly: [1, 2, 3] }));
    assert.match(h, /<span class="c-sit-card__num">282 例<\/span>/, style);
    assert.match(h, /<p class="c-sit-card__desc">2026 年累計登革熱確定病例（境外移入 250 例）/, style);
    if (h.includes('c-sit-card__dm')) assert.ok(h.indexOf('c-sit-card__dm') < h.indexOf('c-sit-card__advice'), `${style}：地圖連結要在建議之前`);
    assert.match(h, /c-sit-card__advice[^]*<\/p>\s*<\/article>$/, `${style}：建議是最後一個元素，才能用 margin-top:auto 貼底對齊`);
  }
});
