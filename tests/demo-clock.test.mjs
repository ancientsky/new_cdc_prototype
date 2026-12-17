// 第八十一輪：示範時鐘（scripts/lib/demo-clock.mjs、scripts/demo-clock.mjs、docs/demo-clock.md）
//   - 凍結日期只有一個來源：工作流程寫 BUILD_TODAY=demo、建置與測試都讀 DEMO_TODAY
//   - 換日工具：日期文字一起搬（跨年補年份、民國年、英文）、識別字不搬、已發生的日期不超過今天
//   - 示範案例在示範日成立（docs/demo-clock.md §2 的表）：逾期、即將到期、職缺與採購的階段組合、Banner 檔期
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { govern, DEMO_TODAY } from './helpers.mjs';
import { resolveToday } from '../scripts/lib/demo-clock.mjs';
import { shiftDatesInText, shiftDatesInItem, dayDelta, shiftCapped, planDemoClock } from '../scripts/demo-clock.mjs';
import { todayISO } from '../scripts/lib/render.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const site = govern();

test('resolveToday：demo ⇒ DEMO_TODAY；--today 優先於 BUILD_TODAY；空值用真實日期；打錯字直接報錯', () => {
  assert.match(DEMO_TODAY, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(resolveToday(undefined, 'demo'), DEMO_TODAY);
  assert.equal(resolveToday('demo', undefined), DEMO_TODAY);
  assert.equal(resolveToday('2027-01-02', 'demo'), '2027-01-02');
  assert.equal(resolveToday(true, '2026-11-11'), '2026-11-11', '只寫 --today 沒給值時不算');
  assert.equal(resolveToday(undefined, ''), todayISO());
  assert.throws(() => resolveToday(undefined, '2026/12/14'), /YYYY-MM-DD 或 demo/);
  assert.throws(() => resolveToday('today', undefined), /YYYY-MM-DD 或 demo/);
  assert.equal(site.today, DEMO_TODAY, 'govern() 預設就是示範日');
});

test('工作流程只寫 BUILD_TODAY=demo（Pages 可用 repo variable 覆寫），不再寫死日期', () => {
  const pages = read('.github/workflows/pages.yml');
  const pr = read('.github/workflows/content-pr.yml');
  assert.match(pages, /BUILD_TODAY: \$\{\{ vars\.BUILD_TODAY \|\| 'demo' \}\}/);
  assert.match(pr, /BUILD_TODAY=demo node scripts\/build\.mjs --check/);
  assert.match(pr, /BUILD_TODAY: demo\n/);
  for (const [name, text] of [['pages.yml', pages], ['content-pr.yml', pr]]) assert.doesNotMatch(text, /BUILD_TODAY[=:] ?'?\d{4}-\d{2}-\d{2}/, name);
  assert.match(read('package.json'), /"demo:clock": "node scripts\/demo-clock\.mjs"/);
});

test('shiftDatesInText：ISO、西元與民國年月日、省略年份的月日（跨年補年份）、英文日期；星期幾不動', () => {
  assert.equal(shiftDatesInText('2026 年 10 月 12 日開放報名，10 月 26 日截止', 74), '2026 年 12 月 25 日開放報名，2027 年 1 月 8 日截止');
  assert.equal(shiftDatesInText('即日起至 10 月 17 日', 77), '即日起至 2027 年 1 月 2 日', '沒寫年份的日期跨年要補年份');
  assert.equal(shiftDatesInText('2026年9月1日', 7), '2026年9月8日', '沒有空格的寫法維持沒有空格');
  assert.equal(shiftDatesInText('115 年 10 月 5 日', 74), '115 年 12 月 18 日');
  assert.equal(shiftDatesInText('截止 2026-10-27，開標 2026-10-28T10:00:00+08:00', 74), '截止 2027-01-09，開標 2027-01-10T10:00:00+08:00');
  assert.equal(shiftDatesInText('applications open on 12 October 2026 and close on 26 October', 74), 'applications open on 25 December 2026 and close on 8 January 2027');
  assert.equal(shiftDatesInText('by October 24, 2026 and November 30', 77), 'by January 9, 2027 and February 15');
  assert.equal(shiftDatesInText('10 月 3 日（星期六）', 77), '12 月 19 日（星期六）', '7 的倍數天，星期幾仍正確');
  assert.equal(shiftDatesInText('疾管人字第 1150100251 號', 74), '疾管人字第 1150100251 號');
});

test('shiftDatesInItem：id、slug、網址不搬；審閱、核准、翻譯日期不超過今天', () => {
  const job = {
    id: 'job.2026-09-28-x', slug: 'x', publishedAt: '2026-09-28', reviewedAt: '2026-09-28', deadlineAt: '2026-10-12',
    aiWhitelist: { approvedAt: '2026-09-28' }, forms: [{ url: '/pending/?ref=job.2026-09-28-x' }],
    i18n: { en: { summary: 'apply by 12 October 2026', machineTranslatedAt: '2026-10-14' } }, related: ['job.2026-09-01-y'],
  };
  const out = shiftDatesInItem(job, 74, { cap: '2026-12-14' });
  assert.equal(out.id, job.id); assert.equal(out.slug, 'x'); assert.equal(out.forms[0].url, job.forms[0].url); assert.deepEqual(out.related, job.related);
  assert.equal(out.publishedAt, '2026-12-11'); assert.equal(out.deadlineAt, '2026-12-25');
  assert.equal(out.reviewedAt, '2026-12-11'); assert.equal(out.aiWhitelist.approvedAt, '2026-12-11');
  assert.equal(out.i18n.en.machineTranslatedAt, '2026-12-14', '翻譯日 10-14＋74 天會落在今天之後，壓回今天');
  assert.equal(out.i18n.en.summary, 'apply by 25 December 2026');
  assert.equal(dayDelta('2026-10-01', '2026-12-14'), 74);
  assert.equal(shiftCapped('2026-11-01', 74, '2026-12-14'), '2026-12-14');
});

test('換日工具：同一天不需要處理；往後撥只列出狀態會改變的案例，且每一筆都有分類', () => {
  const same = planDemoClock({ from: DEMO_TODAY, to: DEMO_TODAY });
  assert.equal(same.changed, 0); assert.deepEqual(same.auto, []); assert.deepEqual(same.manual, []);
  const later = planDemoClock({ from: DEMO_TODAY, to: shiftCapped(DEMO_TODAY, 60, '9999-12-31') });
  assert.equal(later.delta, 60);
  const to = shiftCapped(DEMO_TODAY, 60, '9999-12-31');
  for (const a of later.auto) {
    if (a.kind === 'item') assert.ok(a.to > DEMO_TODAY && a.to <= to, `${a.id}：模擬重新審閱的日期落在兩個示範日之間`);
    else assert.ok(a.to <= to, `${a.id}：清單審閱日不晚於新示範日`);
    assert.ok(fs.existsSync(path.join(ROOT, a.file)) || fs.existsSync(a.file), a.file);
  }
  for (const m of later.manual) assert.ok(m.hint, m.id);
  for (const m of later.accepted) assert.ok(m.why, m.id);
});

test('示範日的資料沒有「未來才發生」的紀錄：審閱、核准、上線複核都不晚於示範日', () => {
  const late = [];
  for (const i of site.all) {
    // 第一百零二輪：同步自政府電子採購網的標案是真實資料、依真實日期（docs/tender-sync.md §6），不屬示範資料，示範時鐘不搬它
    if (i.type === 'tender' && i.pcc && !i.pcc.mergedWith) continue;
    for (const [k, v] of [['reviewedAt', i.reviewedAt], ['aiWhitelist.approvedAt', i.aiWhitelist?.approvedAt], ['postPublishReview.reviewedAt', i.postPublishReview?.reviewedAt]]) {
      if (v && String(v).slice(0, 10) > DEMO_TODAY) late.push(`${i.id} ${k}=${v}`);
    }
  }
  assert.deepEqual(late, []);
});

test('示範案例在示範日成立（docs/demo-clock.md §2）', () => {
  const g = (id) => site.byId.get(id)?.gov;
  // 審閱週期：刻意保留的逾期案例仍逾期、退出白名單；決定「視為已重審」的四筆不逾期；有一批即將到期
  for (const id of ['clar.2025-04-mmr-born-after-1981-only', 'media.mmr-waiting-room-2025']) {
    assert.equal(g(id).overdue, true, id); assert.equal(g(id).whitelist.effective, false, id);
  }
  for (const id of ['faq.tb-cough-two-weeks', 'faq.mpox-who-vaccine', 'disease.chikungunya', 'disease.japanese-encephalitis']) assert.equal(g(id).overdue, false, id);
  assert.ok(site.all.filter((i) => i.gov.dueSoon).length >= 3, '至少 3 筆即將到期');
  assert.ok(site.gov.todos.some((t) => t.kind === 'overdue'), '審閱到期待辦');
  // 職缺：報名中（含本站報名與外部報名）、即將開放、審查中、結果、歷史；採購：招標中、已截止、已開標、決標、流標
  const jobs = site.collections.jobs.map((j) => j.gov.jobStage);
  for (const k of ['open', 'upcoming', 'closed', 'screening', 'result', 'cancelled']) assert.ok(jobs.includes(k), `職缺 ${k}`);
  assert.ok(jobs.filter((k) => k === 'open').length >= 3);
  const tenders = site.collections.tenders.map((t) => t.gov.tenderStage);
  for (const k of ['open', 'closed', 'opened', 'awarded', 'failed']) assert.ok(tenders.includes(k), `採購 ${k}`);
  // Banner：流感、HIV、M痘疫苗在檔期內；夏季登革熱、抗藥性週、腸病毒已結束
  for (const id of ['banner.2026-flu-vaccine', 'banner.2026-10-hiv-self-test', 'banner.2026-10-mpox-vaccine']) assert.equal(g(id).campaignStatus, 'active', id);
  for (const id of ['banner.2026-summer-dengue', 'banner.2026-11-amr-awareness-week', 'banner.2026-10-enterovirus']) assert.equal(g(id).campaignStatus, 'ended', id);
  // 文件版本鏈：2026-10-10 生效的核心教材在示範日已是現行版
  assert.equal(site.byId.get('doc.curriculum-measles.2026-10-10').isCurrent, true);
});
