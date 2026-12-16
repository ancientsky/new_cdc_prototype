// 第九十一輪：旅遊疫情建議等級的矩陣批次編輯（規格 BE-01、INT-08、GOV-04、MIG-11）。
// 英文說明（summaryEn）、分區（行政區主檔）、預約上架（排程到期套用、取消、AI 不能預約）、開放資料 CSV、區域群組主檔、後台頁。
import './helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { planLevelChanges, summarizeLevels, LEVEL_FILE, EVENTS_FILE } from '../scripts/lib/travel-level-publish.mjs';
import { scheduleLevelChanges, readSchedules, cancelSchedule, runDueSchedules, SCHEDULE_FILE } from '../scripts/lib/travel-level-schedule.mjs';
import { aggregateCountryLevels, reaggregateSnapshots, LEVEL_DEFINITIONS } from '../scripts/fetch-data.mjs';
import { loadMasters } from '../scripts/lib/intl-epidemic.mjs';
import { createGatewayApi } from '../scripts/lib/gateway/index.mjs';
import { createHeaderAuth } from '../scripts/lib/gateway/auth.mjs';
import { createLocalGit } from '../scripts/lib/gateway/git-local.mjs';
import { levelRows, levelsCsv, eventsCsv, travelRegionProblems, groupMembers, buildChanges, previewChanges, matrixFor, diseasesInLevels } from '../src/client/travel-matrix-rules.js';
import { parseArgs } from '../scripts/travel-levels-due.mjs';
import { govern, memWriter } from './helpers.mjs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import { emitApi } from '../scripts/lib/emit-api.mjs';
import * as admTravel from '../src/templates/admin/travel-levels.mjs';
import * as pubTravel from '../src/templates/public/travel.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const TODAY = '2026-12-05';
const NOW = '2026-12-05T02:00:00.000Z';
const { countries, diseases } = loadMasters();
const regions = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/master/travel-regions.json'), 'utf8'));
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

function fixture() {
  const raw = [
    { ISO2: 'JP', Country: '日本', Disease: '麻疹', LevelCode: 1, StartDate: '2026-04-22', Summary: '提醒遵守當地的一般預防措施' },
    { ISO2: 'US', Country: '美國', Disease: '麻疹', LevelCode: 2, StartDate: '2026-11-17', Summary: '對當地採取加強防護' },
    { ISO2: 'US', Country: '美國', Disease: '新型A型流感', Area: '內布拉斯加州', LevelCode: 1, StartDate: '2026-11-01', Summary: '提醒遵守當地的一般預防措施' },
    { ISO2: 'VN', Country: '越南', Disease: '登革熱', LevelCode: 2, StartDate: '2026-10-01', Summary: '南部病例上升' },
    { ISO2: 'CD', Country: '剛果民主共和國', Disease: '伊波拉病毒感染', LevelCode: 3, StartDate: '2026-05-27', Summary: '避免所有非必要旅遊' },
  ];
  const data = aggregateCountryLevels(raw, { countries, today: '2026-11-25' });
  const r = reaggregateSnapshots({
    level: { meta: { mode: 'live', fetchedAt: '2026-11-25T02:00:00.000Z', dataDate: '2026-11-25', levelDefinitions: LEVEL_DEFINITIONS }, data },
    events: { meta: { mode: 'live', windowDays: 400 }, data: [] },
    countries,
    now: '2026-11-25T02:00:00.000Z',
  });
  return { level: r.level, events: r.events };
}
const plan = (changes, fx = fixture()) => planLevelChanges({ ...fx, changes, countries, diseases, regions, today: TODAY, now: NOW, by: 'demo-003' });
function seed() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r91-'));
  const fx = fixture();
  fs.writeFileSync(path.join(dir, LEVEL_FILE), JSON.stringify(fx.level));
  fs.writeFileSync(path.join(dir, EVENTS_FILE), JSON.stringify(fx.events));
  return dir;
}

test('英文說明：同一筆送、寫進 SummaryEn；換等級沒送英文用等級定義的英文；有中文字退回', () => {
  const p = plan([
    { iso2: 'JP', disease: '麻疹', level: 2, summaryEn: 'Measles cases are rising in Tokyo. Check your MMR vaccination.' },
    { iso2: 'VN', disease: '登革熱', level: 1 },
  ]);
  const s = summarizeLevels(p);
  assert.equal(s.changes[0].summaryEn, 'Measles cases are rising in Tokyo. Check your MMR vaccination.');
  assert.equal(s.changes[1].summaryEn, 'Practise usual precautions');
  assert.match(summarizeLevels(plan([{ iso2: 'US', disease: '麻疹', level: 2, summaryEn: '加強防護' }])).rejected[0].reasons.join(), /中文字/);
  const jp = p.next.level.data.find((r) => r.ISO2 === 'JP').Diseases.find((d) => d.Disease === '麻疹');
  assert.equal(jp.SummaryEn, 'Measles cases are rising in Tokyo. Check your MMR vaccination.');
  // 同等級只改英文說明 ⇒ 重發（不是不變）
  const p2 = plan([{ iso2: 'US', disease: '麻疹', level: 2, summaryEn: 'Outbreaks in several states.' }]);
  assert.equal(p2.changes[0].kind, 'renewed');
});

test('分區：要在行政區主檔（名稱、代碼、英文都可）；只改那一區，其他疾病不動；沒有分區的國家帶 area 退回', () => {
  const p = plan([
    { iso2: 'US', disease: '新型A型流感', level: 2, area: 'US-NE' },
    { iso2: 'US', disease: '登革熱', level: 1, area: 'Florida' },
  ]);
  const s = summarizeLevels(p);
  assert.deepEqual(s.changes.map((c) => [c.area, c.from, c.to, c.kind]), [['內布拉斯加州', 1, 2, 'raised'], ['佛羅里達州', 0, 1, 'new']]);
  assert.match(summarizeLevels(plan([{ iso2: 'US', disease: '新型A型流感', level: 1, area: 'Iowa' }])).rejected[0].reasons.join(), /同一國同一疾病只能有一筆/);
  assert.match(summarizeLevels(plan([{ iso2: 'JP', disease: '麻疹', level: 2, area: '東京都' }])).rejected[0].reasons.join(), /沒有分區/);
  assert.match(summarizeLevels(plan([{ iso2: 'US', disease: '麻疹', level: 1, area: '火星州' }])).rejected[0].reasons.join(), /不在 美國 的行政區主檔/);
  const us = p.next.level.data.find((r) => r.ISO2 === 'US').Diseases;
  assert.equal(us.find((d) => d.Area === '內布拉斯加州').LevelCode, 2);
  assert.equal(us.find((d) => d.Area === '佛羅里達州').LevelCode, 1);
  assert.equal(us.find((d) => d.Disease === '麻疹').LevelCode, 2, '全國的麻疹不受影響');
});

test('預約：明天起 90 天內、到期那天試算、只存會改的項目；到期套用（生效日＝預約日）、取消', async () => {
  const dir = seed();
  assert.throws(() => scheduleLevelChanges({ changes: [{ iso2: 'JP', disease: '麻疹', level: 2 }], scheduledFor: TODAY, snapshotsDir: dir, now: NOW, today: TODAY }), /明天以後/);
  assert.throws(() => scheduleLevelChanges({ changes: [{ iso2: 'JP', disease: '麻疹', level: 2 }], scheduledFor: '2027-06-01', snapshotsDir: dir, now: NOW, today: TODAY }), /90 天/);
  const dry = scheduleLevelChanges({ changes: [{ iso2: 'JP', disease: '麻疹', level: 2 }], scheduledFor: '2026-12-10', snapshotsDir: dir, now: NOW, today: TODAY, dry: true });
  assert.equal(dry.scheduled, false);
  assert.equal(fs.existsSync(path.join(dir, SCHEDULE_FILE)), false, 'dry 不寫檔');
  const a = scheduleLevelChanges({ changes: [{ iso2: 'JP', disease: '麻疹', level: 2, reason: '內部理由' }, { iso2: 'TH', disease: '麻疹', level: 0 }], scheduledFor: '2026-12-10', by: 'demo-003', snapshotsDir: dir, now: NOW, today: TODAY });
  assert.equal(a.scheduled, true);
  assert.match(a.schedule.id, /^tls-20261210-[0-9a-f]{6}$/);
  assert.deepEqual(a.schedule.changes.map((c) => c.iso2), ['JP'], '不變的（泰國本來就沒有）不排');
  const b = scheduleLevelChanges({ changes: [{ iso2: 'VN', disease: '登革熱', level: 1 }], scheduledFor: '2026-12-20', snapshotsDir: dir, now: NOW, today: TODAY });
  assert.deepEqual(readSchedules(dir).pending.map((x) => x.scheduledFor), ['2026-12-10', '2026-12-20']);
  const level0 = fs.readFileSync(path.join(dir, LEVEL_FILE), 'utf8');
  assert.equal((await runDueSchedules({ snapshotsDir: dir, today: '2026-12-09', now: '2026-12-09T01:00:00Z' })).due, 0);
  assert.equal(fs.readFileSync(path.join(dir, LEVEL_FILE), 'utf8'), level0, '還沒到期不動等級表');
  const r = await runDueSchedules({ snapshotsDir: dir, today: '2026-12-10', now: '2026-12-10T01:00:00Z' });
  assert.deepEqual(r.results.map((x) => [x.id, x.result]), [[a.schedule.id, 'applied']]);
  const jp = readJSON(path.join(dir, LEVEL_FILE)).data.find((x) => x.ISO2 === 'JP').Diseases[0];
  assert.deepEqual([jp.LevelCode, jp.StartDate], [2, '2026-12-10']);
  assert.equal((await runDueSchedules({ snapshotsDir: dir, today: '2026-12-10' })).due, 0, '不會重複套用');
  cancelSchedule(b.schedule.id, { snapshotsDir: dir, by: 'demo-003' });
  const s = readSchedules(dir);
  assert.equal(s.pending.length, 0);
  assert.deepEqual(s.done.map((x) => x.result), ['cancelled', 'applied']);
  assert.throws(() => cancelSchedule(b.schedule.id, { snapshotsDir: dir }), /找不到/);
});

test('預約：套用失敗（例：版本紀錄壞掉）留在預約檔，下次再試', async () => {
  const dir = seed();
  scheduleLevelChanges({ changes: [{ iso2: 'JP', disease: '麻疹', level: 2 }], scheduledFor: '2026-12-06', snapshotsDir: dir, now: NOW, today: TODAY });
  const r = await runDueSchedules({ snapshotsDir: dir, today: '2026-12-06', publish: async () => { throw new Error('boom'); } });
  assert.equal(r.results[0].result, 'error');
  assert.equal(readSchedules(dir).pending.length, 1);
});

test('CSV：BOM、中英欄名、公式注入加單引號；事件 CSV 帶中文變化名稱', () => {
  const fx = fixture();
  fx.level.data.find((r) => r.ISO2 === 'JP').Diseases[0].Summary = '=HYPERLINK("x")';
  const rows = levelRows(fx.level, countries);
  assert.ok(rows.every((r) => r.level > 0));
  const out = levelsCsv(rows);
  assert.ok(out.startsWith('﻿ISO2,國家 Country'));
  assert.match(out, /"'=HYPERLINK\(""x""\)"/);
  assert.match(out, /US,美國,United States.*內布拉斯加州/);
  const ev = eventsCsv({ data: [{ date: '2026-12-01', ISO2: 'JP', Country: '日本', Disease: '麻疹', kind: 'raised', from: 1, to: 2 }] });
  assert.match(ev, /2026-12-01,JP,日本,,麻疹,,調升 raised,1,2,/);
});

test('區域群組與行政區主檔：成員都在國家主檔；現行等級表的分區都在行政區主檔裡', () => {
  assert.deepEqual(travelRegionProblems(regions, countries), []);
  assert.equal(groupMembers(regions, 'new-southbound', countries).length, 18);
  assert.equal(groupMembers(regions, 'schengen', countries).length, 29);
  assert.deepEqual(travelRegionProblems({ groups: [{ id: 'x', name: 'x', members: ['ZZ', 'JP', 'JP'] }], subdivisions: { JP: [{ code: 'US-NY', name: 'a' }] } }, countries).length, 3);
  const snap = readJSON(path.join(ROOT, 'data/snapshots', LEVEL_FILE));
  for (const r of snap.data) for (const d of r.Diseases ?? []) if (d.Area) assert.ok((regions.subdivisions[r.ISO2] ?? []).some((s) => s.name === d.Area), `${r.ISO2} ${d.Area} 不在行政區主檔`);
});

test('後台規則：buildChanges 去重、空白欄位不送；previewChanges 第三級鎖定、分區比對', () => {
  const ch = buildChanges(['JP', 'JP', 'US'], { disease: '麻疹', level: 2, summary: ' ', summaryEn: 'x', reason: '' });
  assert.deepEqual(ch, [{ iso2: 'JP', disease: '麻疹', level: 2, summaryEn: 'x' }, { iso2: 'US', disease: '麻疹', level: 2, summaryEn: 'x' }]);
  const fx = fixture();
  const m = matrixFor(fx.level, '伊波拉病毒感染');
  assert.deepEqual(previewChanges(m, ['CD', 'JP'], 2).map((x) => [x.iso2, x.locked, x.kind]), [['CD', true, null], ['JP', false, 'new']]);
  const flu = matrixFor(fx.level, '新型A型流感');
  assert.equal(previewChanges(flu, ['US'], 2, '內布拉斯加州')[0].kind, 'raised');
  assert.equal(previewChanges(flu, ['US'], 1, '愛荷華州')[0].kind, 'new');
  assert.deepEqual(diseasesInLevels(fx.level)[0], { name: '麻疹', count: 2 });
  assert.deepEqual(parseArgs(['--list', '--today', '2026-12-10']), { list: true, today: '2026-12-10', snapshots: undefined });
  assert.throws(() => parseArgs(['--today', '12/10']));
});

async function serve(handler) {
  const srv = http.createServer(async (rq, rs) => {
    const u = new URL(rq.url, 'http://x');
    if (!(await handler(rq, rs, u.pathname, u.searchParams))) { rs.statusCode = 404; rs.end(); }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}
const WHO = { 'X-Remote-User': 'CDC\\demo-003', 'X-Remote-Groups': 'CDC-WEB-epidemic-intelligence-editor', 'X-Remote-Name': encodeURIComponent('陳○宏') };
const ACUTE = { 'X-Remote-User': 'CDC\\demo-001', 'X-Remote-Groups': 'CDC-WEB-acute-infectious-editor' };

test('閘道：預約（scheduledFor）、列出、取消；AI 代理人不能預約；非疫情中心 403；runDueTravelLevels 到期套用', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'r91-gw-'));
  const seedDir = path.join(d, 'seed');
  fs.mkdirSync(path.join(seedDir, 'faq'), { recursive: true });
  fs.writeFileSync(path.join(seedDir, 'faq', 'x.json'), '{}\n');
  const snapshotsDir = seed();
  const api = createGatewayApi({
    stateFile: path.join(d, 'state.json'), auditFile: path.join(d, 'audit.jsonl'), outboxDir: path.join(d, 'outbox'),
    gitProvider: createLocalGit({ dir: path.join(d, 'repo'), seedDir }), authAdapter: createHeaderAuth({ trustedProxies: ['127.0.0.1'] }),
    allowHostOrigin: true, csrfSecret: 'test-secret', intl: { snapshotsDir, today: TODAY },
  });
  const { srv, base } = await serve(api.handle);
  const host = new URL(base).host;
  const csrf = async (who) => (await (await fetch(`${base}/api/gateway/session`, { headers: who })).json()).csrfToken;
  const post = async (who, p, body) => fetch(`${base}/api/gateway${p}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://${host}`, 'x-csrf-token': await csrf(who), ...who }, body: JSON.stringify(body) });
  const changes = [{ iso2: 'JP', disease: '麻疹', level: 2, summaryEn: 'Enhanced precautions.' }];
  try {
    assert.equal((await fetch(`${base}/api/gateway/travel-levels/scheduled`, { headers: ACUTE })).status, 403);
    assert.equal((await post({ ...WHO, 'X-CDC-Agent': 'mcp:cdc-site' }, '/travel-levels', { changes, scheduledFor: '2026-12-08' })).status, 403);
    const bad = await post(WHO, '/travel-levels', { changes, scheduledFor: TODAY });
    assert.equal(bad.status, 400);
    const ok = await post(WHO, '/travel-levels', { changes, scheduledFor: '2026-12-08' });
    assert.equal(ok.status, 200, await ok.clone().text());
    const oj = await ok.json();
    assert.equal(oj.scheduled, true);
    const list = await (await fetch(`${base}/api/gateway/travel-levels/scheduled`, { headers: WHO })).json();
    assert.deepEqual(list.pending.map((x) => x.id), [oj.schedule.id]);
    const r = await api.runDueTravelLevels();
    assert.equal(r.due, 0, '閘道的今天是 12/05，還沒到期');
    const c = await post(WHO, `/travel-levels/scheduled/${oj.schedule.id}/cancel`, {});
    assert.equal(c.status, 200);
    assert.equal((await post(WHO, `/travel-levels/scheduled/${oj.schedule.id}/cancel`, {})).status, 404);
    const audit = fs.readFileSync(path.join(d, 'audit.jsonl'), 'utf8');
    assert.match(audit, /travel-level-schedule.*scheduled/);
    assert.match(audit, /travel-level-schedule.*cancelled/);
  } finally { srv.close(); }
});

test('後台頁與輸出：群組按鈕、第三級鎖定、欄位有 label；CSV 兩支；前台資料來源卡連到 CSV', () => {
  const site = govern();
  const ctx = makeCtx(site, 'zh-TW', { path: '/admin/travel-levels/' });
  const page = String(admTravel.render(ctx, {}));
  assert.match(page, /新南向 18 國/);
  assert.match(page, /name="tl-level" value="3" disabled/);
  assert.match(page, /<label for="tl-q">/);
  assert.match(page, /<label for="tl-reason">調整原因（內部，不公開）/);
  const { files, write } = memWriter();
  emitApi(site, write);
  assert.ok(files.get('travel/levels.csv').startsWith('\ufeffISO2'));
  assert.ok(files.has('travel/level-changes.csv'));
  const tctx = makeCtx(site, 'zh-TW', { path: '/travel/' });
  const pg = pubTravel.pages(site).find((x) => x.path === '/travel/');
  assert.match(String(pubTravel.render(tctx, pg?.props ?? {})), /travel\/levels\.csv/);
});
