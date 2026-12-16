// 第九十輪：受聘僱外國人定期健檢日期查詢（規格 FE-30）——日期規則、月末、狀態、行事曆檔、七語字串
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDate, addMonths, fhcSchedule, baseProblem, fhcIcs, FHC_CATEGORIES } from '../src/client/fhc-rules.js';
import { t } from '../src/client/i18n.js';

test('解析日期：西元斜線、連字號都收；不存在的日期拒收', () => {
  assert.equal(parseDate('2025/01/01'), '2025-01-01');
  assert.equal(parseDate('2025-1-5'), '2025-01-05');
  assert.equal(parseDate(' 2024.02.29 '), '2024-02-29');
  for (const bad of ['2025/02/29', '2025/13/01', '114/01/01', '', 'abc']) assert.equal(parseDate(bad), null, bad);
});

test('滿 6、18、30 個月之日前後 30 日（與舊站說明一致）', () => {
  const rows = fhcSchedule('2025-01-01', '2025-01-02');
  assert.deepEqual(rows.map((r) => [r.months, r.target, r.start, r.end]), [
    [6, '2025-07-01', '2025-06-01', '2025-07-31'],
    [18, '2026-07-01', '2026-06-01', '2026-07-31'],
    [30, '2027-07-01', '2027-06-01', '2027-07-31'],
  ]);
});

test('沒有相當日取月末（舊站 setMonth 會溢位到下月，這裡不會）', () => {
  assert.equal(addMonths('2025-08-31', 6), '2026-02-28');
  assert.equal(addMonths('2023-08-31', 6), '2024-02-29');
  assert.equal(addMonths('2025-01-31', 18), '2026-07-31');
  assert.equal(addMonths('2025-12-15', -40), '2022-08-15');
});

test('狀態：已過、現在、下一次、之後與倒數天數', () => {
  const rows = fhcSchedule('2025-06-20', '2026-01-05'); // 6 個月＝2025-12-20，期間 11/20–2026/01/19
  assert.deepEqual(rows.map((r) => r.status), ['now', 'later', 'later']);
  assert.equal(rows[0].daysToEnd, 14);
  const r2 = fhcSchedule('2025-01-01', '2026-01-05');
  assert.deepEqual(r2.map((r) => r.status), ['done', 'next', 'later']);
  assert.equal(r2[1].daysToStart, 147);
  assert.deepEqual(fhcSchedule('2020-01-01', '2026-01-05').map((r) => r.status), ['done', 'done', 'done']);
});

test('起計日檢查：格式、一年後、很久以前（仍可算，但提醒）', () => {
  assert.equal(baseProblem(null, '2026-12-15'), 'format');
  assert.equal(baseProblem('2028-01-01', '2026-12-15'), 'future');
  assert.equal(baseProblem('2020-01-01', '2026-12-15'), 'old');
  assert.equal(baseProblem('2025-11-20', '2026-12-15'), '');
});

test('行事曆檔：三個全天事件、結束日為隔天（RFC 5545）、提前 14 天提醒、CRLF', () => {
  const rows = fhcSchedule('2025-01-01', '2025-01-02');
  const ics = fhcIcs('2025-01-01', rows, { title: '健檢', labels: ['滿 6 個月', '滿 18 個月', '滿 30 個月'] });
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 3);
  assert.match(ics, /DTSTART;VALUE=DATE:20250601\r\nDTEND;VALUE=DATE:20250801\r\n/);
  assert.match(ics, /TRIGGER:-P14D/);
  assert.ok(ics.split('\r\n').every((l) => l.length <= 75));
});

test('七語字串齊全：每個身分別、狀態與錯誤訊息都有越南、印尼、泰、菲律賓語', () => {
  const keys = ['fhc.title', 'fhc.lead', 'fhc.window', 'fhc.err.format', 'fhc.after3.care', 'fhc.help', ...Object.keys(FHC_CATEGORIES).map((k) => `fhc.cat.${k}`), ...['done', 'now', 'next', 'later'].map((s) => `fhc.st.${s}`)];
  for (const lang of ['zh-TW', 'en', 'ja', 'tl', 'vi', 'id', 'th']) for (const k of keys) assert.notEqual(t(lang, k), k, `${lang} ${k}`);
  assert.notEqual(t('vi', 'fhc.title'), t('en', 'fhc.title'));
  assert.match(t('vi', 'fhc.window', { start: '2025/06/01', end: '2025/07/31' }), /2025\/06\/01.*2025\/07\/31/);
});
