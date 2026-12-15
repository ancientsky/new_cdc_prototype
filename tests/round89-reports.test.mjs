// 第八十九輪：定期報告與公開揭露型別（規格 FE-35、FE-37、MIG-09）——期別規則、建置檢查、API、RSS、遷移對照
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { epiWeekStart, epiWeekOf, sortIssues, latestIssue, issuesByYear, issueFor, nextIssueSuggestion, nextExpected, overdueDays, reportSeriesProblems, issueProblems, periodText, shortPeriod } from '../src/client/report-rules.js';
import { emitApi } from '../scripts/lib/emit-api.mjs';
import { buildExtraFeeds } from '../scripts/lib/feeds-extra.mjs';
import { govern, memWriter } from './helpers.mjs';

const site = govern('2026-12-15');
const reports = site.collections.reports;
const sx = site.byId.get('reports.surveillance-express');
const ev = site.byId.get('reports.ev-weekly');

test('七個系列都通過建置檢查、都標待權責單位核對；定期報告 2、公開揭露 5', () => {
  assert.equal(reports.length, 7);
  for (const r of reports) {
    assert.deepEqual(reportSeriesProblems(r), [], r.id);
    assert.equal(r.verification?.status, 'pending', r.id);
    assert.ok(r.issues.every((i) => i.fileUrl.startsWith('https://www.cdc.gov.tw/File/Get/')), `${r.id}：檔案都是舊站真實網址`);
  }
  assert.equal(reports.filter((r) => r.kind === 'periodic-report').length, 2);
  assert.equal(reports.filter((r) => r.kind === 'disclosure').length, 5);
});

test('疫情週：第 1 週含 1 月 4 日、週日起算；與舊站腸病毒週報標示的日期逐期一致', () => {
  assert.equal(epiWeekStart(2026, 1), '2026-01-04');
  assert.equal(epiWeekStart(2025, 1), '2024-12-29');
  assert.equal(epiWeekStart(2026, 30), '2026-07-26');
  assert.deepEqual(epiWeekOf('2026-12-15'), { year: 2026, week: 50 });
  assert.deepEqual(epiWeekOf('2024-12-30'), { year: 2025, week: 1 });
  const stated = ev.issues.filter((i) => !i.periodComputed);
  assert.ok(stated.length > 200);
  for (const i of stated) assert.equal(epiWeekStart(i.year, i.week), i.periodStart, i.label);
});

test('最新一期、依年分組、找某一天', () => {
  assert.equal(latestIssue(sx).label, '2026 年第 48 週');
  assert.equal(latestIssue(ev).label, '115年第30週');
  const years = issuesByYear(sx.issues);
  assert.equal(years[0].year, 2026);
  assert.equal(years.at(-1).year, 2009);
  assert.equal(years.reduce((n, y) => n + y.issues.length, 0), sx.issues.length);
  assert.deepEqual(issueFor(sx, '2025-03-12').issue.label, '2025 年第 11 週');
  assert.equal(issueFor(sx, '2025-03-12').exact, true);
  const gap = issueFor(ev, '2026-02-01'); // 非流行期沒有出刊 → 之後最近的一期
  assert.equal(gap.exact, false);
  assert.equal(gap.issue.label, '115年第14週');
  assert.equal(sortIssues([{ label: 'a', year: 2020 }, { label: 'b', year: 2024 }])[0].label, 'b');
});

test('下一期預填：週報沿用民國／西元寫法；半年、季依頻率推算', () => {
  assert.deepEqual(nextIssueSuggestion(sx), { year: 2026, week: 49, periodStart: '2026-12-06', periodEnd: '2026-12-12', label: '2026 年第 49 週' });
  assert.equal(nextIssueSuggestion(ev).label, '115年第31週');
  const vft = site.byId.get('reports.vaccine-fund-travel');
  assert.deepEqual(nextIssueSuggestion(vft), { year: 2026, periodStart: '2026-07-01', periodEnd: '2026-12-31', label: '115年下半年疫苗基金出國計畫執行情形表' });
  const don = site.byId.get('reports.vaccine-fund-donations');
  assert.equal(nextIssueSuggestion(don).label, '115年10-12月疫苗基金專戶接受主動捐款徵信資料');
  assert.equal(nextIssueSuggestion(site.byId.get('reports.covid19-donations')), null, '沒有期間的不定期系列不預填');
  assert.equal(nextExpected(ev), null, '暫停出刊的不顯示下一期');
});

test('逾期提醒：出刊中的週報超過 21 天沒有新的一期才算；暫停／停刊不算', () => {
  assert.equal(overdueDays(sx, '2026-12-15'), 0);
  assert.equal(overdueDays(sx, '2027-01-10'), 36);
  assert.equal(overdueDays(ev, '2027-06-01'), 0);
  for (const r of reports) assert.equal(overdueDays(r, site.today), 0, `${r.id} 示範資料不該逾期`);
});

test('檢查：期別重複、同檔兩期、期間顛倒、非 https、暫停沒寫原因都擋', () => {
  const bad = { kind: 'periodic-report', frequency: 'weekly', seriesState: 'paused', issues: [
    { label: 'A', year: 2026, fileUrl: 'https://x/1', periodStart: '2026-02-01', periodEnd: '2026-01-01' },
    { label: 'A', year: 2026, fileUrl: 'https://x/1' },
    { label: 'B', year: 26, fileUrl: 'http://x/2' },
  ] };
  const msg = reportSeriesProblems(bad).join('\n');
  for (const re of [/開始日晚於結束日/, /期別「A」重複/, /指向同一個檔案/, /西元年/, /https:\/\//, /stateNote/]) assert.match(msg, re);
  assert.deepEqual(issueProblems({ label: 'x', year: 2026, fileUrl: '/files/reports.x/2026-w01.pdf' }), [], '新站檔案庫路徑可');
  assert.equal(periodText({ periodStart: '2025-12-28', periodEnd: '2026-01-03' }), '2025/12/28–2026/01/03');
  assert.equal(shortPeriod({ periodStart: '2026-11-29', periodEnd: '2026-12-05' }), '11/29–12/05');
});

test('建置輸出：/v1/reports.json（含最新一期）、/v1/reports/{slug}.json（新到舊）、每系列一個 RSS', () => {
  site.searchIndex = { public: [], pro: [] };
  const { files, write } = memWriter();
  emitApi(site, write);
  const idx = JSON.parse(files.get('v1/reports.json')).data;
  assert.equal(idx.length, 7);
  const s = idx.find((r) => r.slug === 'surveillance-express');
  assert.equal(s.count, 918);
  assert.equal(s.latest.label, '2026 年第 48 週');
  assert.equal(idx.find((r) => r.slug === 'ev-weekly').seriesState, 'paused');
  const full = JSON.parse(files.get('v1/reports/ev-weekly.json')).data;
  assert.equal(full.issues[0].label, '115年第30週');
  const feeds = buildExtraFeeds(site);
  const xml = feeds['feeds/reports/surveillance-express.xml'];
  assert.ok(xml, '有 RSS');
  assert.equal((xml.match(/<item>/g) ?? []).length, 20);
  assert.match(xml, /reports\.surveillance-express#2026 年第 48 週/);
  assert.match(xml, /https:\/\/www\.cdc\.gov\.tw\/File\/Get\/beZaroxd2piHGVaSCgQynA/);
});

test('遷移對照：腸病毒疫情週報、疫情監測速訊改指向新的系列內容', () => {
  const list = JSON.parse(fs.readFileSync(new URL('../content/migration/statistics.json', import.meta.url), 'utf8'));
  for (const [key, target] of [['ev-weekly', 'reports.ev-weekly'], ['surveillance-express', 'reports.surveillance-express']]) {
    const it = list.items.find((i) => i.key === key);
    assert.equal(it.status, 'migrated', key);
    assert.equal(it.target, target, key);
  }
});
