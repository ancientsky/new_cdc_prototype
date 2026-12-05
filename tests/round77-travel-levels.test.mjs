// 第七十七輪：旅遊疫情建議等級表的寫入路徑（scripts/lib/travel-level-publish.mjs）與閘道 /api/gateway/travel-levels。
// 規劃（調升、調降、解除、重發、不變、各種退回、第三級、整批保留）、寫檔（聚合重算、事件追加、紀錄、版本）、閘道（dry、AI 確認碼、權限）。
import './helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {
  planLevelChanges,
  summarizeLevels,
  publishLevelChanges,
  readLevelRecord,
  LevelPublishError,
  LEVEL_FILE,
  EVENTS_FILE,
  LEVEL_RECORD_FILE,
  REPO_PATHS,
  MAX_COUNTRIES_PER_CALL,
} from '../scripts/lib/travel-level-publish.mjs';
import { aggregateCountryLevels, reaggregateSnapshots, LEVEL_DEFINITIONS } from '../scripts/fetch-data.mjs';
import { loadMasters } from '../scripts/lib/intl-epidemic.mjs';
import { createGatewayApi } from '../scripts/lib/gateway/index.mjs';
import { createHeaderAuth } from '../scripts/lib/gateway/auth.mjs';
import { createLocalGit } from '../scripts/lib/gateway/git-local.mjs';

const TODAY = '2026-12-05';
const NOW = '2026-12-05T02:00:00.000Z';
const { countries, diseases } = loadMasters();
const tmpDir = (p = 'r77-levels-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

/** 小型等級表：日本麻疹 L1、美國麻疹 L2、越南登革熱 L2、剛果民主共和國伊波拉 L3；事件流為 live */
function fixture({ eventsMode = 'live' } = {}) {
  const raw = [
    { ISO2: 'JP', Country: '日本', Disease: '麻疹', LevelCode: 1, StartDate: '2026-04-22', Summary: '提醒遵守當地的一般預防措施' },
    { ISO2: 'US', Country: '美國', Disease: '麻疹', LevelCode: 2, StartDate: '2026-11-17', Summary: '對當地採取加強防護' },
    { ISO2: 'VN', Country: '越南', Disease: '登革熱', LevelCode: 2, StartDate: '2026-10-01', Summary: '自訂說明：南部病例上升' },
    { ISO2: 'CD', Country: '剛果民主共和國', Disease: '伊波拉病毒感染', LevelCode: 3, StartDate: '2026-05-27', Summary: '避免所有非必要旅遊' },
  ];
  const data = aggregateCountryLevels(raw, { countries, today: '2026-11-25' });
  const evs = [
    {
      date: '2026-11-17',
      ISO2: 'US',
      Country: '美國',
      Disease: '麻疹',
      Area: null,
      LevelCode: 2,
      Level: '第二級：警示(Alert)',
      kind: 'raised',
      from: 1,
      to: 2,
    },
    {
      date: '2026-10-01',
      ISO2: 'VN',
      Country: '越南',
      Disease: '登革熱',
      Area: null,
      LevelCode: 2,
      Level: '第二級：警示(Alert)',
      kind: 'new',
      from: null,
      to: 2,
    },
  ];
  const r = reaggregateSnapshots({
    level: { meta: { mode: 'live', fetchedAt: '2026-11-25T02:00:00.000Z', dataDate: '2026-11-25', levelDefinitions: LEVEL_DEFINITIONS }, data },
    events: eventsMode === 'live' ? { meta: { mode: 'live', windowDays: 400 }, data: evs } : { meta: { mode: 'derived' }, data: [] },
    countries,
    now: '2026-11-25T02:00:00.000Z',
  });
  return { level: r.level, events: r.events };
}
const plan = (changes, fx = fixture()) => planLevelChanges({ ...fx, changes, countries, diseases, today: TODAY, now: NOW, by: 'demo-003' });
const rowOf = (lvl, iso) => lvl.data.find((r) => r.ISO2 === iso);

// ───────────────────────── 規劃 ─────────────────────────
test('規劃：調升、調降、解除、新增，國家整體等級前後與事件 kind', () => {
  const p = plan([
    { iso2: 'JP', disease: '麻疹', level: 2, reason: '本週病例倍增' },
    { iso2: 'us', disease: 'Measles', level: 1 },
    { iso2: 'VN', disease: '登革熱', level: 0 },
    { iso2: 'TH', disease: 'Dengue', level: 1, startDate: '2026-12-01' },
  ]);
  assert.equal(p.held, false);
  const s = summarizeLevels(p);
  assert.equal(s.ok, true);
  assert.deepEqual(
    s.changes.map((c) => [c.iso2, c.disease, c.from, c.to, c.kind, c.countryLevelFrom, c.countryLevelTo]),
    [
      ['JP', '麻疹', 1, 2, 'raised', 1, 2],
      ['US', '麻疹', 2, 1, 'lowered', 2, 1],
      ['VN', '登革熱', 2, 0, 'lifted', 2, 0],
      ['TH', '登革熱', 0, 1, 'new', 0, 1],
    ],
  );
  assert.equal(s.changes[0].date, TODAY, '生效日預設台北時間今天');
  assert.equal(s.changes[0].summary, '對當地採取加強防護', '說明預設為該等級的定義');
  assert.equal(s.changes[3].date, '2026-12-01');
  assert.equal(s.changes[0].reason, '本週病例倍增');
  assert.match(s.message, /調升 1、調降 1、解除 1/);
  assert.match(s.message, /日本（JP）麻疹：第一級：注意\(Watch\) → 第二級：警示\(Alert\)/);
  // 調整後的表：聚合欄位一致
  const jp = rowOf(p.next.level, 'JP');
  assert.equal(jp.LevelCode, 2);
  assert.equal(jp.TargetedLevelCode, 2);
  assert.equal(jp.Diseases[0].StartDate, TODAY);
  assert.deepEqual(jp.RecentChanges[0], { date: TODAY, Disease: '麻疹', kind: 'raised', from: 1, to: 2 });
  assert.equal(rowOf(p.next.level, 'VN').LevelCode, 0);
  assert.equal(rowOf(p.next.level, 'VN').Diseases.length, 0);
  assert.equal(p.next.level.meta.dataDate, TODAY, 'dataDate 推到調整日，RecentChanges 才看得到今天的事件');
  assert.equal(p.next.level.meta.stats.level2, 1, '只剩日本第二級');
  assert.equal(p.next.level.meta.changeSummary30.raised, 2);
  assert.equal(p.next.events.meta.mode, 'live');
  assert.equal(p.next.events.data.length, 6);
  assert.deepEqual(
    p.next.events.data
      .filter((e) => e.provenance)
      .map((e) => e.kind)
      .sort(),
    ['lifted', 'lowered', 'new', 'raised'],
  );
  assert.equal(p.next.events.data[0].provenance.by, 'demo-003');
});

test('規劃：重發（同等級、新生效日）沿用原說明；同等級沒帶日期＝不變；本來就沒有的解除＝不變', () => {
  const p = plan([
    { iso2: 'VN', disease: '登革熱', level: 2, startDate: '2026-12-04' },
    { iso2: 'JP', disease: '麻疹', level: 1 },
    { iso2: 'US', disease: '麻疹', level: 2, startDate: '2026-11-17' },
    { iso2: 'KR', disease: '麻疹', level: 0 },
  ]);
  const s = summarizeLevels(p);
  assert.deepEqual(
    s.changes.map((c) => [c.iso2, c.kind]),
    [['VN', 'renewed']],
  );
  assert.equal(s.changes[0].summary, '自訂說明：南部病例上升');
  assert.deepEqual(
    s.unchanged.map((u) => u.iso2),
    ['JP', 'US', 'KR'],
  );
  assert.match(s.unchanged[0].note, /startDate/);
  assert.match(s.unchanged[2].note, /本來就沒有/);
  assert.equal(s.counts.renewed, 1);

  const none = plan([{ iso2: 'JP', disease: '麻疹', level: 1 }]);
  assert.equal(none.noop, true);
  assert.equal(none.next, null);
  assert.match(summarizeLevels(none).message, /沒有需要調整/);
});

test('規劃：退回（國家、疾病、日期、第三級、重複、舊日期、個資）附白話原因', () => {
  const p = plan([
    { iso2: 'ZZ', disease: '麻疹', level: 1 },
    { iso2: 'JP', disease: '不存在的病', level: 1 },
    { iso2: 'JP', disease: '麻疹', level: 2, startDate: '2026-12-06' },
    { iso2: 'JP', disease: '麻疹', level: 3 },
    { iso2: 'JP', disease: '麻疹', level: 5 },
    { iso2: 'US', disease: '麻疹', level: 1, startDate: '2026-11-01' },
    { iso2: 'TH', disease: '登革熱', level: 1, summary: '聯絡人手機 0912-345-678' },
    { iso2: 'KR', disease: '麻疹', level: 1 },
    { iso2: 'KR', disease: 'measles', level: 2 },
  ]);
  const r = summarizeLevels(p).rejected;
  const why = (i) => r.find((x) => x.index === i)?.reasons.join('；') ?? '';
  assert.match(why(0), /ZZ 不在國家主檔/);
  assert.match(why(1), /對不上疾病主檔/);
  assert.match(why(2), /明天以後/);
  assert.match(why(3), /第三級.*正式程序/);
  assert.match(why(4), /只能是 0（解除）、1、2、3/);
  assert.match(why(5), /早於現行建議的發布日 2026-11-17/);
  assert.match(why(6), /個資/);
  assert.match(why(8), /出現不只一次/);
  assert.equal(r.length, 8);
  assert.equal(p.held, true, '退回 8／9 超過 20% ⇒ 整批保留');
  assert.equal(p.next, null);
  const s = summarizeLevels(p);
  assert.equal(s.ok, false);
  assert.match(s.heldReasons[0], /退回 8／9 筆.*超過 20%/);
  assert.deepEqual(s.changes, [], '整批保留時不列出要改的項目');
  assert.match(s.message, /整批保留不動/);
});

test('規劃：第三級逐筆退回、不連累同批（≤ 20% 時其他照常）；退回超過 20% 整批保留', () => {
  const ok = plan([
    { iso2: 'JP', disease: '麻疹', level: 2 },
    { iso2: 'US', disease: '麻疹', level: 1 },
    { iso2: 'VN', disease: '登革熱', level: 0 },
    { iso2: 'TH', disease: '登革熱', level: 1 },
    { iso2: 'CD', disease: '伊波拉病毒感染', level: 3, startDate: '2026-12-01' },
  ]);
  assert.equal(ok.held, false, '1／5＝20% 不超過');
  assert.equal(ok.changes.length, 4);
  assert.match(ok.rejected[0].errors[0], /第三級/);

  const held = plan([
    { iso2: 'JP', disease: '麻疹', level: 2 },
    { iso2: 'US', disease: '麻疹', level: 1 },
    { iso2: 'TH', disease: '登革熱', level: 3 },
    { iso2: 'XX', disease: '登革熱', level: 1 },
  ]);
  assert.equal(held.held, true);
  assert.match(held.heldReasons[0], /退回 2／4 筆（50%）/);
});

test(`規劃：一次改到超過 ${MAX_COUNTRIES_PER_CALL} 國 ⇒ 整批保留；空陣列 ⇒ 400`, () => {
  const isos = countries
    .map((c) => c.iso2)
    .filter((i) => !['JP', 'US', 'VN', 'CD'].includes(i))
    .slice(0, MAX_COUNTRIES_PER_CALL + 1);
  const p = plan(isos.map((iso2) => ({ iso2, disease: '登革熱', level: 1 })));
  assert.equal(p.held, true);
  assert.match(p.heldReasons.join(), /31 個國家.*30 國/);
  assert.equal(plan(isos.slice(0, MAX_COUNTRIES_PER_CALL).map((iso2) => ({ iso2, disease: '登革熱', level: 1 }))).held, false);
  assert.throws(
    () => plan([]),
    (e) => e instanceof LevelPublishError && e.status === 400,
  );
});

test('規劃：事件流是離線反推（derived）時先固定下來、接上真的事件並改標 mixed', () => {
  const p = plan([{ iso2: 'JP', disease: '麻疹', level: 2 }], fixture({ eventsMode: 'derived' }));
  assert.equal(p.next.events.meta.mode, 'mixed');
  assert.ok(p.next.events.data.some((e) => e.ISO2 === 'JP' && e.kind === 'raised' && e.provenance));
  assert.ok(
    p.next.events.data.some((e) => e.ISO2 === 'US' && e.kind === 'new' && !e.provenance),
    '反推的事件保留',
  );
});

// ───────────────────────── 寫檔與版本 ─────────────────────────
function seedSnapshots(dir, fx = fixture()) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, LEVEL_FILE), JSON.stringify(fx.level, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, EVENTS_FILE), JSON.stringify(fx.events, null, 2) + '\n');
}

test('publishLevelChanges：dry 不寫檔；正式寫兩個快照＋紀錄並提交（尾端記承辦人）；再送一次＝不變、不產生版本', async () => {
  const d = tmpDir();
  const snapshotsDir = path.join(d, 'snap');
  seedSnapshots(snapshotsDir);
  const before = fs.readFileSync(path.join(snapshotsDir, LEVEL_FILE), 'utf8');
  const git = createLocalGit({ dir: path.join(d, 'repo') });
  const actor = { account: 'demo-003', name: '陳○宏', authMode: 'dev' };
  const changes = [
    { iso2: 'JP', disease: '麻疹', level: 2, reason: '本週病例倍增' },
    { iso2: 'VN', disease: '登革熱', level: 0 },
  ];
  const auditLog = [];
  const audit = { write: (action, e) => auditLog.push({ action, ...e }) };

  const dry = await publishLevelChanges({ changes, dry: true, snapshotsDir, git, today: TODAY, now: NOW, by: 'demo-003', actor });
  assert.equal(dry.dry, true);
  assert.equal(dry.changes.length, 2);
  assert.equal(fs.readFileSync(path.join(snapshotsDir, LEVEL_FILE), 'utf8'), before, 'dry 不寫檔');
  assert.equal(fs.existsSync(path.join(snapshotsDir, LEVEL_RECORD_FILE)), false);

  const r = await publishLevelChanges({ changes, snapshotsDir, git, audit, today: TODAY, now: NOW, by: 'demo-003', actor });
  assert.equal(r.ok, true);
  assert.ok(r.version?.sha);
  assert.deepEqual(r.wrote.map((p) => path.basename(p)).sort(), [EVENTS_FILE, LEVEL_FILE, LEVEL_RECORD_FILE].sort());
  const lvl = readJSON(path.join(snapshotsDir, LEVEL_FILE));
  assert.equal(rowOf(lvl, 'JP').LevelCode, 2);
  assert.equal(rowOf(lvl, 'JP').Level, '第二級：警示(Alert)');
  assert.equal(rowOf(lvl, 'VN').LevelCode, 0);
  assert.equal(lvl.meta.stats.level2, 2, '日本＋美國');
  assert.equal(lvl.meta.manualChange.by, 'demo-003');
  assert.equal(lvl.meta.fetchedAt, '2026-11-25T02:00:00.000Z', 'fetchedAt 不變（資料不是抓來的）');
  const ev = readJSON(path.join(snapshotsDir, EVENTS_FILE));
  assert.equal(ev.meta.count, 4);
  assert.deepEqual(
    ev.data.slice(0, 2).map((e) => [e.ISO2, e.kind, e.from, e.to]),
    [
      ['JP', 'raised', 1, 2],
      ['VN', 'lifted', 2, 0],
    ],
  );
  const rec = readLevelRecord(snapshotsDir);
  assert.equal(rec.lastRun.by, 'demo-003');
  assert.equal(rec.lastRun.changes[0].reason, '本週病例倍增');
  assert.equal(rec.history.length, 1);

  const log = await git.log('main', 5);
  assert.match(log[0].message, /^data: 旅遊疫情建議等級（後台調整）新增 0、調升 1、調降 0、解除 1、重發 0/);
  assert.match(log[0].message, /理由：本週病例倍增/);
  assert.match(log[0].message, /\nSource: manual\n/);
  assert.match(log[0].message, /\nChanged-by: 陳○宏 \(AD: demo-003\)/);
  assert.match(log[0].message, /\nGateway-Auth: dev/);
  assert.equal(log[0].authorName, 'CDC Web Gateway');
  assert.match(await git.readFile('main', REPO_PATHS.level), /"manualChange"/);
  assert.match(await git.readFile('main', REPO_PATHS.events), /"provenance"/);
  assert.match(await git.readFile('main', REPO_PATHS.record), /"lastRun"/);
  assert.ok(auditLog.some((e) => e.action === 'travel-level-change' && e.result === 'ok'));

  const again = await publishLevelChanges({ changes, snapshotsDir, git, today: TODAY, now: NOW, by: 'demo-003', actor });
  assert.equal(again.noop, true);
  assert.equal(again.version, null);
  assert.equal((await git.log('main', 5)).length, log.length, '沒有變化不產生版本');
});

test('publishLevelChanges：整批保留只寫紀錄（快照不動）', async () => {
  const snapshotsDir = path.join(tmpDir(), 'snap');
  seedSnapshots(snapshotsDir);
  const before = fs.readFileSync(path.join(snapshotsDir, LEVEL_FILE), 'utf8');
  const r = await publishLevelChanges({ changes: [{ iso2: 'JP', disease: '麻疹', level: 3 }], snapshotsDir, today: TODAY, now: NOW });
  assert.equal(r.held, true);
  assert.deepEqual(
    r.wrote.map((p) => path.basename(p)),
    [LEVEL_RECORD_FILE],
  );
  assert.equal(fs.readFileSync(path.join(snapshotsDir, LEVEL_FILE), 'utf8'), before);
  assert.ok(readLevelRecord(snapshotsDir).lastRun.held.length);
});

// ───────────────────────── 閘道 ─────────────────────────
async function serve(handler) {
  const srv = http.createServer(async (rq, rs) => {
    const u = new URL(rq.url, 'http://x');
    if (!(await handler(rq, rs, u.pathname, u.searchParams))) {
      rs.statusCode = 404;
      rs.end();
    }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}
function makeGateway() {
  const d = tmpDir('r77-levels-gw-');
  const seed = path.join(d, 'seed');
  fs.mkdirSync(path.join(seed, 'faq'), { recursive: true });
  fs.writeFileSync(path.join(seed, 'faq', 'x.json'), '{}\n');
  const snapshotsDir = path.join(d, 'snap');
  seedSnapshots(snapshotsDir);
  const api = createGatewayApi({
    stateFile: path.join(d, 'state.json'),
    auditFile: path.join(d, 'audit.jsonl'),
    outboxDir: path.join(d, 'outbox'),
    gitProvider: createLocalGit({ dir: path.join(d, 'repo'), seedDir: seed }),
    authAdapter: createHeaderAuth({ trustedProxies: ['127.0.0.1'] }),
    allowHostOrigin: true,
    csrfSecret: 'test-secret',
    intl: { snapshotsDir, today: TODAY },
  });
  return { api, snapshotsDir };
}
const WHO = {
  epi: {
    'X-Remote-User': 'CDC\\demo-003',
    'X-Remote-Groups': 'CDC-WEB-epidemic-intelligence-editor',
    'X-Remote-Name': encodeURIComponent('陳○宏'),
  },
  acute: { 'X-Remote-User': 'CDC\\demo-001', 'X-Remote-Groups': 'CDC-WEB-acute-infectious-editor' },
};
const AGENT = { 'X-CDC-Agent': 'mcp:cdc-site' };

test('閘道 /travel-levels：非疫情中心 403、dry 回摘要不寫檔、AI 沒帶確認碼 428、帶 dry 拿到的確認碼 200、狀態', async () => {
  const { api, snapshotsDir } = makeGateway();
  const { srv, base } = await serve(api.handle);
  const host = new URL(base).host;
  const csrf = async (who) => (await (await fetch(`${base}/api/gateway/session`, { headers: who })).json()).csrfToken;
  const post = async (who, body) =>
    fetch(`${base}/api/gateway/travel-levels`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: `http://${host}`, 'x-csrf-token': await csrf(who), ...who },
      body: JSON.stringify(body),
    });
  const changes = [{ iso2: 'JP', disease: '麻疹', level: 2, reason: '本週病例倍增' }];
  try {
    const denied = await post(WHO.acute, { changes });
    assert.equal(denied.status, 403);
    assert.match((await denied.json()).message, /疫情中心/);
    assert.equal((await fetch(`${base}/api/gateway/travel-levels/status`, { headers: WHO.acute })).status, 403);
    assert.equal((await post(WHO.epi, { changes: [] })).status, 400);

    const before = fs.readFileSync(path.join(snapshotsDir, LEVEL_FILE), 'utf8');
    const dry = await post(WHO.epi, { changes, dry: true });
    assert.equal(dry.status, 200, await dry.clone().text());
    const dj = await dry.json();
    assert.equal(dj.dry, true);
    assert.equal(dj.saved, false);
    assert.equal(dj.confirmToken, undefined, '本人操作不需要確認碼');
    assert.deepEqual(
      dj.changes.map((c) => [c.iso2, c.from, c.to, c.kind, c.countryLevelFrom, c.countryLevelTo]),
      [['JP', 1, 2, 'raised', 1, 2]],
    );
    assert.match(dj.message, /日本（JP）麻疹/);
    assert.equal(fs.readFileSync(path.join(snapshotsDir, LEVEL_FILE), 'utf8'), before, 'dry 不寫檔');

    // AI 代理人：沒有確認碼 ⇒ 428；dry 拿確認碼；內容改過的確認碼無效；同一批帶回 ⇒ 200
    const noToken = await post({ ...WHO.epi, ...AGENT }, { changes });
    assert.equal(noToken.status, 428);
    assert.equal((await noToken.json()).error, 'confirm_required');
    const agentDry = await (await post({ ...WHO.epi, ...AGENT }, { changes, dry: true })).json();
    assert.ok(agentDry.confirmToken);
    assert.equal(agentDry.confirmExpiresInMinutes, 30);
    const tampered = await post({ ...WHO.epi, ...AGENT }, { changes: [{ ...changes[0], level: 1 }], confirmToken: agentDry.confirmToken });
    assert.equal(tampered.status, 428, '確認碼只對同一批有效');
    const real = await post({ ...WHO.epi, ...AGENT }, { changes, confirmToken: agentDry.confirmToken });
    assert.equal(real.status, 200, await real.clone().text());
    const rj = await real.json();
    assert.equal(rj.saved, true);
    assert.doesNotMatch(JSON.stringify(rj), /\bsha\b|data\/snapshots/, '回應不帶版本細節與檔案路徑');
    assert.equal(rowOf(readJSON(path.join(snapshotsDir, LEVEL_FILE)), 'JP').LevelCode, 2);
    const log = await api.git.log('main', 3);
    assert.match(log[0].message, /旅遊疫情建議等級（後台調整）.*調升 1/);
    assert.match(log[0].message, /\nAI-Assisted: mcp:cdc-site\n/);
    assert.match(log[0].message, /\nChanged-by: 陳○宏 \(AD: demo-003\)/);

    // 第三級：整批只有一筆 ⇒ 退回 100% ⇒ 202 held
    const lv3 = await post(WHO.epi, { changes: [{ iso2: 'US', disease: '麻疹', level: 3 }] });
    assert.equal(lv3.status, 202);
    const l3 = await lv3.json();
    assert.equal(l3.held, true);
    assert.match(l3.rejected[0].reasons[0], /正式程序/);

    const st = await (await fetch(`${base}/api/gateway/travel-levels/status`, { headers: WHO.epi })).json();
    assert.equal(st.history.length, 2);
    assert.ok(st.lastRun.held);
    assert.equal(st.history[1].changes[0].iso2, 'JP');

    const audit = api.audit.read();
    assert.ok(audit.some((e) => e.action === 'travel-level-change' && e.result === 'denied' && e.actor?.account === 'demo-001'));
    assert.ok(audit.some((e) => e.action === 'travel-level-change' && e.result === 'denied' && e.reason === 'confirm_required'));
    assert.ok(audit.some((e) => e.action === 'travel-level-change' && e.result === 'ok' && e.agent === 'mcp:cdc-site'));
  } finally {
    srv.close();
  }
});

test('規劃：現行第三級的調降、解除也退回（不能從這條路悄悄拿掉警告）', () => {
  for (const level of [0, 2]) {
    const p = plan([{ iso2: 'CD', disease: '伊波拉病毒感染', level }]);
    const r = summarizeLevels(p).rejected;
    assert.equal(r.length, 1, `level ${level}`);
    assert.match(r[0].reasons.join(''), /現行是第三級.*正式程序/);
  }
});
