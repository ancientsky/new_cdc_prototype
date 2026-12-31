// #279：疫苗時程頁個人查詢結果上方的「季節性接種官方公告」。
// 2027-01-01 起 1977 年出生者納入公費流感及新冠疫苗；2027-01-05 起加強型流感疫苗擴大至 1962-12-31 以前出生、本季尚未接種流感疫苗的長者。
// 區塊不依月齡篩選、不判定個人資格；狀態依台灣時間的今天；本季已勾任一流感疫苗「已接種」時隱藏加強型那則（#220）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx } from '../scripts/lib/pages.mjs';
import * as sched from '../src/templates/public/vaccine-schedule.mjs';
import { STRINGS } from '../src/client/i18n.js';
import {
  SEASONAL_NOTICES,
  taipeiToday,
  seasonalNoticeStatus,
  fluDoneThisSeason,
  visibleSeasonalNotices,
  doneFromTokens,
  parseDone,
  statusFor,
} from '../src/client/vaxschedule.js';
import { govern } from './helpers.mjs';

const site = govern();
const ITEMS = site.master.immunizationSchedule;
const byId = new Map(ITEMS.map((i) => [i.id, i]));
const body = (lang) => String(sched.render(makeCtx(site, lang, { path: '/vaccines/schedule/', alternates: ['zh-TW', 'en'] })));
const block = (h) => {
  const i = h.indexOf('<aside class="vxs-result vxs-seasonal"');
  assert.ok(i >= 0, '找不到季節性接種官方公告區塊');
  return h.slice(i, h.indexOf('</aside>', i));
};

test('公告資料：兩則，生效日 2027-01-01 與 2027-01-05，來源為疾管署新聞稿', () => {
  assert.deepEqual(
    SEASONAL_NOTICES.map((n) => [n.id, n.effective, n.hideIfFluDone]),
    [
      ['flu-covid-1977', '2027-01-01', false],
      ['enhanced-flu-1962', '2027-01-05', true],
    ],
  );
  assert.equal(SEASONAL_NOTICES[0].url, 'https://www.cdc.gov.tw/Bulletin/Detail/Eh-eMo-_KXyj2EcEUY_kwA?typeid=9');
  assert.equal(SEASONAL_NOTICES[1].url, 'https://www.cdc.gov.tw/Bulletin/Detail/7t54VluuhAlJqFJ-da9PUQ?typeid=9');
});

test('狀態依生效日：前一天即將開始，生效日當天與之後已開始', () => {
  const [a1, a2] = SEASONAL_NOTICES;
  assert.equal(seasonalNoticeStatus(a1, '2026-12-31'), 'soon');
  assert.equal(seasonalNoticeStatus(a1, '2027-01-01'), 'started');
  assert.equal(seasonalNoticeStatus(a1, '2027-01-04'), 'started');
  assert.equal(seasonalNoticeStatus(a2, '2027-01-04'), 'soon');
  assert.equal(seasonalNoticeStatus(a2, '2027-01-05'), 'started');
});

test('今天以台灣時間判斷：UTC 2026-12-31 15:59 仍是 12-31，16:00 起是 2027-01-01', () => {
  assert.equal(taipeiToday(Date.parse('2026-12-31T15:59:59Z')), '2026-12-31');
  assert.equal(taipeiToday(Date.parse('2026-12-31T16:00:00Z')), '2027-01-01');
  assert.equal(taipeiToday(new Date('2027-01-04T16:00:00Z')), '2027-01-05');
});

test('本季已勾任一流感疫苗：隱藏加強型那則，另一則保留；未勾時兩則都顯示', () => {
  assert.deepEqual(visibleSeasonalNotices(ITEMS, new Set()).map((n) => n.id), ['flu-covid-1977', 'enhanced-flu-1962']);
  for (const id of ['sched.influenza-older', 'sched.influenza-older-enhanced', 'sched.influenza-adult-50', 'sched.influenza-child']) {
    assert.equal(fluDoneThisSeason(ITEMS, new Set([id])), true, id);
    assert.deepEqual(visibleSeasonalNotices(ITEMS, new Set([id])).map((n) => n.id), ['flu-covid-1977'], id);
  }
  // 新冠疫苗不是流感，不影響加強型那則
  assert.deepEqual(visibleSeasonalNotices(ITEMS, new Set(['sched.covid-adult'])).map((n) => n.id), ['flu-covid-1977', 'enhanced-flu-1962']);
});

test('#220 季別：網址的已接種勾選只在同一季有效，上一季的勾選不會隱藏加強型那則', () => {
  const same = doneFromTokens(parseDone('influenza-older.s2026'), byId);
  assert.deepEqual(visibleSeasonalNotices(ITEMS, same).map((n) => n.id), ['flu-covid-1977']);
  const old = doneFromTokens(parseDone('influenza-older.s2025'), byId);
  assert.equal(old.size, 0);
  assert.deepEqual(visibleSeasonalNotices(ITEMS, old).map((n) => n.id), ['flu-covid-1977', 'enhanced-flu-1962']);
  const noSeason = doneFromTokens(parseDone('influenza-older'), byId);
  assert.deepEqual(visibleSeasonalNotices(ITEMS, noSeason).map((n) => n.id), ['flu-covid-1977', 'enhanced-flu-1962']);
});

test('中文頁：公告區塊在個人結果上方，含兩則公告、生效日、來源與提醒文字，且不放在結果容器內', () => {
  const h = body('zh-TW');
  const b = block(h);
  assert.ok(h.indexOf('data-vxs-seasonal') < h.indexOf('data-vxs-result'), '公告應在個人結果上方');
  assert.match(b, /季節性接種官方公告/);
  assert.match(b, /1977 年（民國 66 年）出生者納入公費流感及新冠疫苗接種對象/);
  assert.match(b, /1962 年 12 月 31 日（民國 51 年 12 月 31 日）以前出生、本季尚未接種流感疫苗的長者/);
  assert.match(b, /datetime="2027-01-01"/);
  assert.match(b, /datetime="2027-01-05"/);
  assert.ok(b.includes('https://www.cdc.gov.tw/Bulletin/Detail/Eh-eMo-_KXyj2EcEUY_kwA?typeid=9'));
  assert.ok(b.includes('https://www.cdc.gov.tw/Bulletin/Detail/7t54VluuhAlJqFJ-da9PUQ?typeid=9'));
  assert.match(b, /依官方公告，請洽醫療人員確認/);
  assert.match(b, /（以 \d{4}-\d{2}-\d{2} 計）/); // 無 JS 時說明建置時狀態的基準日
  const result = h.slice(h.indexOf('data-vxs-result'), h.indexOf('</div>', h.indexOf('data-vxs-result')));
  assert.ok(!result.includes('data-vxs-seasonal-item'), '公告不應放在會被前端清空重畫的結果容器內');
});

test('英文頁：標題、狀態與提醒文字為英文', () => {
  const b = block(body('en'));
  assert.match(b, /Seasonal vaccination official announcements/);
  assert.match(b, /born in 1977/);
  assert.match(b, /born on or before December 31, 1962/);
  assert.match(b, /please check with a healthcare professional/);
  assert.doesNotMatch(b, /[\u4e00-\u9fff]/);
  for (const k of ['vxs.seasonal.t', 'vxs.seasonal.soon', 'vxs.seasonal.started', 'vxs.seasonal.a1', 'vxs.seasonal.a2', 'vxs.seasonal.note']) {
    assert.ok(STRINGS['zh-TW'][k] && STRINGS.en[k], k);
  }
});

test('前端資料島帶有狀態文字，讓瀏覽器端能依今天重算', () => {
  for (const lang of ['zh-TW', 'en']) {
    const h = body(lang);
    const json = h.slice(h.indexOf('id="vxs-data"'));
    assert.ok(json.includes('vxs.seasonal.soon') && json.includes('vxs.seasonal.started'), lang);
  }
});

test('不改 statusFor 的月齡判斷：1977 年出生、2027-01-01 時未滿 50 歲仍是 none／soon', () => {
  const adult50 = byId.get('sched.influenza-adult-50');
  assert.equal(statusFor(adult50, 49 * 12), 'none');
  assert.equal(statusFor(adult50, 49 * 12 + 6), 'soon');
  const enh = byId.get('sched.influenza-older-enhanced');
  assert.equal(statusFor(enh, 64 * 12), 'none');
  assert.equal(statusFor(enh, 65 * 12), 'official');
});
