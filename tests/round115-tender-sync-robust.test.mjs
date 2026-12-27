// 第一百一十五輪（issue #277）：官網把採購公告 PDF 路徑改成小寫 /uploads/files/ 後，固定 regex 一連四天解析 0 筆、頁面沒有任何過期提示。
// 固定資料：cdc-list.html（2026-12-17，大寫 /Uploads/）與 cdc-list-2026-12-27.html（小寫、title 以 entity 編碼、含 2 則更正公告）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseCdcBulletinList, tagAttrs, latestPerTender, tenderSyncStatus, parseTenderText, toTenderItem } from '../scripts/lib/pcc-tenders.mjs';
import { syncTenders } from '../scripts/lib/pcc-sync.mjs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import { emitApi } from '../scripts/lib/emit-api.mjs';
import { buildFeeds } from '../scripts/lib/emit-seo.mjs';
import * as proc from '../src/templates/public/procurement.mjs';
import { govern, memWriter } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIX = path.join(ROOT, 'tests/fixtures/pcc-tenders');
const read = (f) => fs.readFileSync(path.join(FIX, f), 'utf8');
const units = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/master/units.json'), 'utf8'));

test('官網列表 2026-12-27（小寫路徑、entity 編碼的 title）：9 則，案號、日期、更正公告都取得，網址保留官網原樣', () => {
  const rows = parseCdcBulletinList(read('cdc-list-2026-12-27.html'));
  assert.equal(rows.length, 9);
  assert.deepEqual(rows.slice(0, 3).map((r) => r.tenderNo), ['CY115034', 'HP115054', 'KA115127']);
  assert.ok(rows.every((r) => r.pdfUrl.startsWith('https://www.cdc.gov.tw/uploads/files/')), '不把小寫改成大寫，也不改寫成別的網址');
  const corr = rows.filter((r) => r.correction);
  assert.deepEqual(corr.map((r) => r.tenderNo), ['LA115031', 'LA115033']);
  assert.match(corr[0].fileName, /^（更正公告）LA115031_116年防疫政策溝通暨媒體通路集中採購案\.pdf$/, 'title 的 HTML entity 已解碼');
  assert.equal(rows[0].listedAt, '2026-12-24');
  assert.equal(rows[0].title, '「116年度8組人體測溫用紅外線熱影像儀」採購案');
  // 舊版（大寫）照樣解析
  assert.equal(parseCdcBulletinList(read('cdc-list.html')).length, 6);
});

test('列表解析不依屬性順序、引號與大小寫；只收同源 /uploads/files/*.pdf', () => {
  const body = '<p class="icon-year">2026 - 12</p><p class="icon-date">24</p><p class="JQdotdotdot">A &amp; B</p>';
  const html = [
    `<A TITLE='AB115001_甲案.pdf(另開新視窗)' target=_blank HREF='/UPLOADS/FILES/a.PDF'>${body}</A>`,
    `<a target="_blank" title="AB115002_&#x4E59;&#x6848;.pdf" href="https://www.cdc.gov.tw/uploads/files/b.pdf">${body}</a>`,
    '<a href="https://evil.example/uploads/files/c.pdf" title="AB115003_x.pdf">x</a>', // 別的網域
    '<a href="/uploads/files/d.docx" title="AB115004_x.docx">x</a>', // 不是 PDF
    '<a href="/Uploads/other/e.pdf" title="AB115005_x.pdf">x</a>', // 不是附件目錄
    '<a href="/uploads/files/f.pdf?x=1" title="AB115006_x.pdf">x</a>', // 帶查詢字串
    '<a href="//www.cdc.gov.tw.evil.example/uploads/files/g.pdf" title="AB115007_x.pdf">x</a>',
    `<a href="/uploads/files/b.pdf" title="dup">${body}</a>`, // 同一個檔不重複
  ].join('\n');
  const rows = parseCdcBulletinList(html);
  assert.deepEqual(rows.map((r) => r.tenderNo), ['AB115001', 'AB115002']);
  assert.equal(rows[0].pdfUrl, 'https://www.cdc.gov.tw/UPLOADS/FILES/a.PDF');
  assert.equal(rows[1].fileName, 'AB115002_乙案.pdf');
  assert.equal(rows[0].title, 'A & B');
  assert.deepEqual([...tagAttrs('<a b=1 c="2" d=\'3\' e>')], [['b', '1'], ['c', '2'], ['d', '3'], ['e', '']]);
});

test('同案原公告與更正公告：留公告日新的；同一天再比更正序號', () => {
  const base = toTenderItem(parseTenderText(read('LA115041.txt')), { units, syncedFrom: 'cdc-pdf', syncedAt: '2026-12-27T00:00:00Z' }).item;
  const corr = { ...base, deadlineAt: '2027-01-19', pcc: { ...base.pcc, correctionNo: 1 } };
  assert.equal(latestPerTender([corr, base])[0].deadlineAt, '2027-01-19');
  assert.equal(latestPerTender([base, corr])[0].deadlineAt, '2027-01-19');
  assert.equal(latestPerTender([{ ...base, announcedAt: '2026-12-23' }, corr])[0].announcedAt, '2026-12-23', '公告日優先');
});

test('列表 0 則 ⇒ 失敗、保留舊資料與最後成功時間、累計連續失敗；恢復後歸零', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsync107-'));
  const file = path.join(dir, 'pcc-tenders.json');
  const keep = toTenderItem(parseTenderText(read('LA115041.txt')), { units, syncedFrom: 'cdc-pdf', syncedAt: '2026-12-23T02:07:45Z' }).item;
  fs.writeFileSync(file, JSON.stringify({ meta: { source: 'cdc-pdf', fetchedAt: '2026-12-23T02:07:45.844Z', lastLiveAttempt: { at: '2026-12-23T02:07:45.844Z', ok: true } }, data: [keep] }));
  const empty = async () => ({ ok: true, text: async () => '<html><a href="/Bulletin/List/x">x</a></html>' });
  for (const day of ['2026-12-24', '2026-12-25']) {
    const r = await syncTenders({ root: ROOT, snapshotsDir: dir, env: {}, fetchImpl: empty, logger: () => {}, now: new Date(`${day}T02:00:00Z`) });
    assert.equal(r.ok, false);
  }
  let snap = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(snap.data.length, 1, '0 則不當成「沒有標案」');
  assert.equal(snap.meta.lastSuccessAt, '2026-12-23T02:07:45.844Z');
  assert.equal(snap.meta.consecutiveFailures, 2);
  const st = tenderSyncStatus(snap.meta);
  assert.equal(st.stale, true);
  assert.equal(st.lastAttemptAt, '2026-12-25T02:00:00.000Z');
  assert.match(st.reason, /0 則/);
  // 恢復
  const list = read('cdc-list-2026-12-27.html');
  const fetchImpl = async () => ({ ok: true, text: async () => list, arrayBuffer: async () => new TextEncoder().encode('%PDF-1.4 x').buffer });
  const r = await syncTenders({ root: ROOT, snapshotsDir: dir, env: {}, fetchImpl, pdfText: async () => read('LA115041.txt'), logger: () => {}, now: new Date('2026-12-27T02:00:00Z') });
  assert.equal(r.ok, true);
  snap = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(snap.meta.lastSuccessAt, '2026-12-27T02:00:00.000Z');
  assert.equal(snap.meta.consecutiveFailures, 0);
  assert.equal(tenderSyncStatus(snap.meta).stale, false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('同步失敗時：採購頁、同步標案頁、API、RSS 都標示過期與最後成功時間；成功時只顯示最後同步時間', () => {
  const site = govern();
  const stale = { source: 'cdc-pdf', lastSuccessAt: '2026-12-23T02:07:45.844Z', lastAttemptAt: '2026-12-27T05:21:54.364Z', lastAttemptOk: false, reason: 'x', consecutiveFailures: 4, stale: true };
  site.snapshots.tenderSync = stale;
  const ctx = (p) => makeCtx(site, 'zh-TW', { path: p, alternates: ['zh-TW'] });
  const list = String(proc.render(ctx('/procurement/')));
  assert.match(list, /data-tender-sync="stale"/);
  assert.match(list, /停在 2026[^<]*10:07/, '最後成功時間以台灣時間顯示');
  assert.match(list, /13:21/);
  assert.match(list, /href="https:\/\/www\.cdc\.gov\.tw\/Bulletin\/List\/VlzFKm-2NMec6nl5vg0qrw"/);
  assert.match(list, /href="https:\/\/web\.pcc\.gov\.tw\/"/);
  const synced = site.collections.tenders.find((x) => x.pcc);
  if (synced) assert.match(String(proc.render(ctx(`/procurement/${synced.slug}/`), { item: synced })), /data-tender-sync="stale"/);
  const { files, write } = memWriter();
  emitApi(site, write);
  const api = JSON.parse(files.get('v1/tenders.json') ?? files['v1/tenders.json']);
  assert.equal(api.meta.sync.stale, true);
  assert.equal(api.meta.sync.lastSuccessAt, stale.lastSuccessAt);
  assert.match(buildFeeds(site)['feeds/procurement.xml'], /自動同步失敗，資料停在 2026-12-23/);
  // 成功
  site.snapshots.tenderSync = { ...stale, lastAttemptOk: true, stale: false, reason: null, consecutiveFailures: 0 };
  const ok = String(proc.render(ctx('/procurement/')));
  assert.match(ok, /data-tender-sync="ok"/);
  assert.doesNotMatch(ok, /data-tender-sync="stale"/);
  assert.doesNotMatch(buildFeeds(site)['feeds/procurement.xml'], /自動同步失敗/);
});
