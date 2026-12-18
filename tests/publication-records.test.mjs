// 第一百零八輪（2026-12-18）：出版品是「紀錄」不是「永久有效」（ARCHITECTURE §108、guide-staff §66、governance-model 規則 R2b）。
// Yulun 2026-12-18 問：出版品、年報、月報上架後不可能再異動，能不能標「永久有效」？答：標「依出版時內容，不再更新」，
// 出版滿 12 個月標「歷史資料」，手冊改版後舊版顯示「已有新版」。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../site.config.mjs';
import { loadSite } from '../scripts/lib/load.mjs';
import { applyGovernance } from '../scripts/lib/governance.mjs';
import { buildSearchIndex } from '../scripts/lib/index-builder.mjs';
import { applyConsistency } from '../scripts/lib/consistency.mjs';
import { validateSite } from '../scripts/lib/validate.mjs';
import { engineFromSite } from '../eval/run-eval.mjs';
import { reviewModeOf, RECORD_TYPES } from '../src/client/record-rules.js';
import { provenance, alerts } from '../src/templates/public/_partials.mjs';
import { makeCtx } from '../scripts/lib/pages.mjs';

function build(today = '2026-12-18') {
  const s = loadSite(config);
  s.today = today;
  applyGovernance(s);
  s.searchIndex = buildSearchIndex(s);
  applyConsistency(s);
  return s;
}
let SITE = null;
const site = () => (SITE ??= build());

test('reviewModeOf：出版品、文章週期 0 ⇒ record；新聞稿 0 ⇒ event；有週期 ⇒ cycle', () => {
  assert.deepEqual(RECORD_TYPES, ['publication', 'article']);
  assert.equal(reviewModeOf('publication', 0), 'record');
  assert.equal(reviewModeOf('article', 0), 'record');
  assert.equal(reviewModeOf('news', 0), 'event');
  assert.equal(reviewModeOf('publication', 12), 'cycle');
  assert.equal(reviewModeOf('faq', 6), 'cycle');
  const s = site();
  assert.equal(s.byId.get('publication.annual-report-2025').gov.reviewMode, 'record');
  assert.equal(s.all.find((i) => i.type === 'news').gov.reviewMode, 'event');
});

test('紀錄型不逾期、不進審閱到期清單；出版滿 12 個月 ⇒ 歷史資料（不退白名單）', () => {
  const s = site();
  const old = s.byId.get('publication.annual-report-2024'); // 2025-06-30 出版
  assert.equal(old.gov.nextReviewAt, null);
  assert.equal(old.gov.overdue, false);
  assert.equal(old.gov.historical, true);
  assert.equal(old.gov.historicalSince, '2026-06-30');
  assert.match(old.gov.annotations.find((a) => a.kind === 'historical').text, /本出版品發行於 2025-06-30，內容依出版時資訊、不再更新/);
  assert.equal(old.gov.whitelist.reasons.includes('historical'), false);
  assert.ok(s.searchIndex.public.some((c) => c.contentId === old.id && c.historical === true));
  const fresh = s.byId.get('publication.annual-report-2025'); // 2026-06-30 出版
  assert.equal(fresh.gov.historical, false);
  // 門檻可調
  const s2 = loadSite(config); s2.today = '2026-12-18'; s2.config = { ...s2.config, consistency: { ...s2.config.consistency, recordHistoricalMonths: 120 } };
  applyGovernance(s2);
  assert.equal(s2.byId.get('publication.annual-report-2024').gov.historical, false);
});

test('手冊版本鏈：同 family 舊版 superseded、「已有新版」連到新版；新版標現行版並回連前一版', () => {
  const s = site();
  const oldEd = s.byId.get('publication.manual-communicable-disease-control-2025');
  const cur = s.byId.get('publication.manual-communicable-disease-control-2026');
  assert.equal(oldEd.gov.superseded, true);
  assert.equal(oldEd.gov.supersededBy, cur.id);
  assert.equal(oldEd.gov.currentId, cur.id);
  assert.equal(oldEd.gov.isCurrent, false);
  assert.equal(oldEd.gov.historical, false, '已有新版時不重複標歷史資料');
  assert.ok(oldEd.gov.whitelist.reasons.includes('superseded'));
  const a = oldEd.gov.annotations.find((x) => x.kind === 'new-edition');
  assert.equal(a.path, '/publications/manual-communicable-disease-control-2026/');
  assert.match(a.text, /已有新版「傳染病防治工作手冊（2026 年版）」（2026-03-01 出版）/);
  assert.equal(cur.gov.superseded, false);
  assert.equal(cur.gov.isCurrent, true);
  assert.equal(cur.gov.supersedes, oldEd.id);
  // 沒填 family 的出版品不受影響
  assert.equal(s.byId.get('publication.annual-report-2024').gov.superseded, false);
  assert.ok(!s.byId.get('publication.annual-report-2024').gov.family);
});

test('前台：出處框寫「依出版時內容，不再更新」而不是「事件觸發」；舊版頁首黃色「已有新版」', () => {
  const s = site();
  for (const lang of ['zh-TW', 'en']) {
    const ctx = makeCtx(s, lang);
    const cur = String(provenance(ctx, s.byId.get('publication.annual-report-2025')));
    assert.match(cur, lang === 'zh-TW' ? /依出版時內容，不再更新/ : /As published; not updated/);
    assert.doesNotMatch(cur, lang === 'zh-TW' ? /事件觸發/ : /Event-driven/);
    const al = String(alerts(ctx, s.byId.get('publication.manual-communicable-disease-control-2025')));
    assert.match(al, /c-alert--overdue/);
    assert.match(al, lang === 'zh-TW' ? /已有新版/ : /Newer edition available/);
    assert.match(al, /manual-communicable-disease-control-2026\//);
  }
  const news = s.all.find((i) => i.type === 'news' && i.status === 'published');
  assert.match(String(provenance(makeCtx(s, 'zh-TW'), news)), /事件觸發/);
});

test('智慧問答：問「年報」新的排前面；問特定年份仍拿得到舊的並標歷史資料；舊版手冊不進答案索引', () => {
  const s = site();
  const e = engineFromSite(s);
  const r = e.answer('疾管署年報');
  assert.equal(r.sources[0].contentId, 'publication.annual-report-2025');
  const r2 = e.answer('2024 年報');
  const h = r2.sources.find((x) => x.contentId === 'publication.annual-report-2024');
  assert.ok(h && h.historical);
  for (const v of ['public', 'pro']) assert.ok(!s.searchIndex[v].some((c) => c.contentId === 'publication.manual-communicable-disease-control-2025'), v);
});

test('validate：出版品 family 格式（pub.…）由 schema 檢查', () => {
  const s = site();
  const errors = validateSite(s);
  assert.deepEqual(errors.filter((x) => /manual-communicable/.test(String(x))), []);
  const bad = loadSite(config);
  bad.byId.get('publication.manual-communicable-disease-control-2025').family = 'doc.manual';
  assert.ok(validateSite(bad).some((x) => /manual-communicable-disease-control-2025/.test(String(x)) && /family|pattern/.test(String(x))));
});
