// 第一百零六輪：國內桌機排程直連採購網（scripts/local/、docs/tender-sync.md §8）。
// 固定資料 tests/fixtures/pcc-tenders/pcc-list.html 是 2026-12-17 實際取得的採購網基本查詢結果表格（機關＝疾管署、招標公告、近 30 天）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parsePccList, latestPerTender, parseTenderText, toTenderItem } from '../scripts/lib/pcc-tenders.mjs';
import { syncTenders, taipeiDate, PCC_FRESH_HOURS } from '../scripts/lib/pcc-sync.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIX = path.join(ROOT, 'tests/fixtures/pcc-tenders');
const LIST = fs.readFileSync(path.join(FIX, 'pcc-list.html'), 'utf8');
const KNOWN = ['CY115046', 'CY115047', 'HP115057', 'LA115032', 'LA115041', 'YJ115097'];
const units = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/master/units.json'), 'utf8'));
const txt = (no) => fs.readFileSync(path.join(FIX, `${no}.txt`), 'utf8');
// 文字列印頁的 HTML 形狀：每行一個 <div>（htmlToText 會還原成同樣的行）
const asHtml = (t) => `<html><body>${t.split('\n').map((l) => `<div>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>`).join('')}</body></html>`;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tsync106-'));

test('採購網真實列表：8 案，案號、案名、傳輸次數、日期都取得到，pk 與 PDF 裡的 pkPmsMain 相同', () => {
  const rows = parsePccList(LIST);
  assert.equal(rows.length, 8);
  assert.deepEqual(rows.map((r) => r.tenderNo).sort(), [...KNOWN, 'YJ115084', 'YJ115090'].sort());
  const la = rows.find((r) => r.tenderNo === 'LA115041');
  assert.equal(la.pkPmsMain, 'NzE0MTUwNjk=');
  assert.equal(la.title, '116年度「國家防疫一體聯合行動方案」專案辦公室採購案');
  assert.equal(la.deadlineAt, '2026-12-18');
  assert.equal(rows.find((r) => r.tenderNo === 'LA115032').seq, 3);
  assert.match(la.url, /^https:\/\/web\.pcc\.gov\.tw\/tps\/QueryTender\/query\/searchTenderDetail\?pkPmsMain=NzE0MTUwNjk%3D&method=text$/);
  // 官網 PDF（秘書室從採購網列印）印出的網址就是這個 pkPmsMain：證明列表的 pk 能直接組出文字列印頁
  for (const no of KNOWN) {
    const pk = rows.find((r) => r.tenderNo === no).pkPmsMain;
    assert.ok(txt(no).includes(`pkPmsMain=${encodeURIComponent(pk)}`), `${no} 的 PDF 網址含 ${pk}`);
  }
});

test('syncTenders（pcc）：列表 → 每案文字列印頁；抓不到的案件略過，其餘照寫，原始頁面存進除錯資料夾', async () => {
  const dir = tmp();
  const debug = path.join(dir, 'debug');
  const byPk = new Map(parsePccList(LIST).map((r) => [r.pkPmsMain, r.tenderNo]));
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(url);
    if (url.includes('readTenderBasic')) return { ok: true, text: async () => LIST };
    const no = byPk.get(decodeURIComponent(/pkPmsMain=([^&]+)/.exec(url)[1]));
    if (!KNOWN.includes(no)) return { ok: false, status: 500, text: async () => 'Web Page Blocked' };
    return { ok: true, text: async () => asHtml(txt(no)) };
  };
  const r = await syncTenders({ root: ROOT, snapshotsDir: dir, env: { TENDER_SYNC_SOURCE: 'pcc', TENDER_SYNC_DEBUG_DIR: debug }, fetchImpl, logger: () => {}, now: new Date('2026-12-17T23:10:00Z') });
  assert.equal(r.ok, true);
  assert.equal(r.source, 'pcc');
  assert.equal(r.rejected.length, 2, '另外 2 案抓不到 ⇒ 略過（未過半，不整批保留）');
  const snap = JSON.parse(fs.readFileSync(path.join(dir, 'pcc-tenders.json'), 'utf8'));
  assert.equal(snap.meta.source, 'pcc');
  assert.deepEqual(snap.data.map((x) => x.tenderNo).sort(), KNOWN);
  assert.ok(snap.data.every((x) => x.pcc.syncedFrom === 'pcc' && /^https:\/\/web\.pcc\.gov\.tw\//.test(x.pccUrl)));
  // 台灣 12/18 早上 7:10 跑 ⇒ 查詢區間結束日是 12/18，不是 UTC 的 12/17
  assert.match(seen[0], /tenderEndDate=2026%2F12%2F18/);
  assert.ok(fs.existsSync(path.join(debug, 'pcc-list.html')));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('syncTenders（pcc）：列表頁被擋（沒有案件連結、也沒有「查無資料」）⇒ 失敗、沿用舊快照；auto 退回官網 PDF', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'pcc-tenders.json'), JSON.stringify({ meta: { source: 'cdc-pdf' }, data: [] }));
  const blocked = async () => ({ ok: true, text: async () => '<html>The URL you requested has been blocked</html>' });
  const r = await syncTenders({ root: ROOT, snapshotsDir: dir, env: { TENDER_SYNC_SOURCE: 'pcc' }, fetchImpl: blocked, logger: () => {}, now: new Date('2026-12-17T03:00:00Z') });
  assert.equal(r.ok, false);
  assert.match(r.error, /沒有任何案件連結/);
  // 真的沒有公告：頁面有「查無資料」⇒ 成功、0 筆（不是錯誤）
  const none = async () => ({ ok: true, text: async () => '<table id="tpam"><tr><td>查無資料</td></tr></table>' });
  const r2 = await syncTenders({ root: ROOT, snapshotsDir: dir, env: { TENDER_SYNC_SOURCE: 'pcc' }, fetchImpl: none, logger: () => {}, now: new Date('2026-12-17T03:00:00Z'), dry: true });
  assert.equal(r2.ok, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('GitHub 上的 cdc-pdf 不覆寫 36 小時內的直連快照；超過就照常讀官網 PDF', async () => {
  const dir = tmp();
  const file = path.join(dir, 'pcc-tenders.json');
  const now = new Date('2026-12-18T02:00:00Z');
  const snapAt = (h) => JSON.stringify({ meta: { source: 'pcc', fetchedAt: new Date(now.getTime() - h * 3600e3).toISOString() }, data: [{ tenderNo: 'X' }] });
  let called = 0;
  const fetchImpl = async () => { called++; return { ok: true, text: async () => '<html></html>' }; };
  fs.writeFileSync(file, snapAt(10));
  const before = fs.readFileSync(file, 'utf8');
  const kept = await syncTenders({ root: ROOT, snapshotsDir: dir, env: {}, fetchImpl, logger: () => {}, now });
  assert.equal(kept.ok, true);
  assert.equal(kept.wrote, false);
  assert.equal(called, 0, '沒有去抓官網');
  assert.equal(fs.readFileSync(file, 'utf8'), before, '快照一個字都沒動');
  assert.equal(PCC_FRESH_HOURS, 36);
  fs.writeFileSync(file, snapAt(40));
  await syncTenders({ root: ROOT, snapshotsDir: dir, env: {}, fetchImpl, logger: () => {}, now });
  assert.ok(called > 0, '直連資料太舊 ⇒ 改回讀官網 PDF');
  // 本機明確指定 pcc／auto 時不受影響（直連永遠可以更新自己的快照）
  called = 0;
  fs.writeFileSync(file, snapAt(1));
  await syncTenders({ root: ROOT, snapshotsDir: dir, env: { TENDER_SYNC_SOURCE: 'auto' }, fetchImpl, logger: () => {}, now, dry: true });
  assert.ok(called > 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('同次抓取同案號重複 ⇒ 留公告日最新的一筆（更正公告不被舊公告蓋掉）', () => {
  const base = toTenderItem(parseTenderText(txt('LA115041')), { units, syncedFrom: 'pcc', syncedAt: '2026-12-17T00:00:00Z' }).item;
  const newer = { ...base, announcedAt: '2026-12-16', deadlineAt: '2026-12-28' };
  assert.deepEqual(latestPerTender([newer, base]).map((x) => x.deadlineAt), ['2026-12-28']);
  assert.deepEqual(latestPerTender([base, newer]).map((x) => x.deadlineAt), ['2026-12-28']);
  assert.equal(taipeiDate(new Date('2026-12-17T16:30:00Z')), '2026-12-18');
});

test('本機排程腳本：語法正確；只推快照一個檔、npm 不跑安裝腳本、安裝程式不覆寫既有設定與金鑰', () => {
  const run = path.join(ROOT, 'scripts/local/cdc-tender-sync.sh');
  const inst = path.join(ROOT, 'scripts/local/install-tender-sync.sh');
  for (const f of [run, inst]) {
    const r = spawnSync('bash', ['-n', f], { encoding: 'utf8' });
    assert.equal(r.status, 0, `${path.basename(f)}：${r.stderr}`);
    assert.ok(fs.statSync(f).mode & 0o100, `${path.basename(f)} 可執行`);
  }
  const s = fs.readFileSync(run, 'utf8');
  assert.match(s, /npm ci --ignore-scripts/);
  assert.match(s, /git add -- "\$SNAP"/);
  assert.doesNotMatch(s, /git add (-A|\.|--all)/, '不可整包加入');
  assert.match(s, /除了快照還有其他檔案被改到/);
  assert.doesNotMatch(s, /push[^\n]*(--force|-f\b)/, '不可強制推送');
  const i = fs.readFileSync(inst, 'utf8');
  assert.match(i, /if \[ ! -f "\$CONF_DIR\/env" \]/);
  assert.match(i, /if \[ ! -f "\$CONF_DIR\/deploy_key" \]/);
  assert.match(i, /PUSH=no/, '預設不推送，先手動確認');
});
