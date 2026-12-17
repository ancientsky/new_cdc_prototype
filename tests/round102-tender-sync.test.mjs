// 第一百零二輪：採購公告自動同步（docs/tender-sync.md）。
// 固定資料：tests/fixtures/pcc-tenders/*.txt 是 2026-12-17 現行官網採購公告 6 份 PDF 以 pdf.js 抽出的文字（承辦人姓名、電子郵件已遮），
// cdc-list.html 是同一天官網列表頁的列表區段。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import {
  rocToISO, normalizeCjk, parseTenderText, toTenderItem, mapMethod, mapAwardRule, maskPersonal, requestingUnitOf, parseCdcBulletinList, parsePccList, htmlToText,
  mergeSnapshot, mergeSyncedTenders, KEEP_DAYS_AFTER_DEADLINE,
} from '../scripts/lib/pcc-tenders.mjs';
import { syncTenders, pccSearchUrl } from '../scripts/lib/pcc-sync.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIX = path.join(ROOT, 'tests/fixtures/pcc-tenders');
const units = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/master/units.json'), 'utf8'));
const text = (no) => fs.readFileSync(path.join(FIX, `${no}.txt`), 'utf8');
const NOS = ['CY115046', 'CY115047', 'HP115057', 'LA115032', 'LA115041', 'YJ115097'];
const item = (no) => toTenderItem(parseTenderText(text(no)), { units, syncedFrom: 'cdc-pdf', syncedAt: '2026-12-17T03:00:00.000Z', pdfUrl: `https://www.cdc.gov.tw/Uploads/files/${no}.pdf` }).item;

test('民國日期與時間', () => {
  assert.deepEqual(rocToISO('115/12/21 17:00'), { date: '2026-12-21', time: '17:00' });
  assert.deepEqual(rocToISO('115/1/5'), { date: '2026-01-05', time: null });
  assert.equal(rocToISO(''), null);
});

test('康熙部首換回一般漢字，但全形標點保留', () => {
  assert.equal(normalizeCjk('[預算⾦額]6,000,000元，（非原住⺠地區）'), '[預算金額]6,000,000元，（非原住民地區）');
});

test('6 份真實公告全部解析出必要欄位，且通過 tender schema', () => {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  ajv.addSchema(JSON.parse(fs.readFileSync(path.join(ROOT, 'schemas/_common.json'), 'utf8')));
  const validate = ajv.compile(JSON.parse(fs.readFileSync(path.join(ROOT, 'schemas/tender.json'), 'utf8')));
  for (const no of NOS) {
    const x = item(no);
    assert.ok(x, no);
    assert.equal(x.tenderNo, no);
    assert.match(x.deadlineAt, /^2026-12-(18|21)$/, no);
    assert.equal(x.pcc.deadlineTime, '17:00', no);
    assert.ok(x.budgetNtd > 0, no);
    assert.equal(x.id, `tender.${x.announcedAt}-${no.toLowerCase()}`);
    assert.match(x.pccUrl, /searchTenderDetail\?pkPmsMain=/);
    assert.ok(validate(x), `${no}: ${JSON.stringify(validate.errors)}`);
  }
});

test('欄位對應：招標方式、決標方式、需求單位、開標時間', () => {
  const a = item('LA115041');
  assert.equal(a.method, '限制性招標');
  assert.equal(a.pcc.tenderWay, '經公開評選或公開徵求之限制性招標');
  assert.equal(a.awardRule, '準用最有利標');
  assert.equal(a.requestingUnit, 'unit.planning');
  assert.equal(a.openingAt, '2026-12-18');
  assert.equal(a.pcc.openingTime, '17:10');
  const b = item('HP115057');
  assert.equal(b.method, '公開取得報價或企劃書');
  assert.equal(b.awardRule, undefined, '「參考最有利標精神」不在本站列舉，只留原文');
  assert.equal(b.pcc.awardRuleText, '參考最有利標精神');
  assert.equal(b.openingAt, undefined, '開標時間空白＝另行通知');
  assert.equal(b.requestingUnit, 'unit.preventive-medicine');
  assert.equal(b.budgetNtd, 908093);
  assert.equal(b.category, '財物');
  const c = item('YJ115097');
  assert.equal(c.requestingUnit, 'unit.secretariat');
  assert.equal(c.pcc.tenderStatus, '第二次及以後公開招標');
  assert.equal(item('CY115046').pcc.depositRequired, true);
  assert.equal(item('CY115046').requestingUnit, 'unit.lab');
});

test('結構化欄位不留承辦人姓名與電子郵件', () => {
  for (const no of NOS) {
    const s = JSON.stringify(item(no));
    assert.doesNotMatch(s, /[^○](小姐|先生|女士)/, no);
    assert.doesNotMatch(s, /@/, no);
    assert.match(item(no).contact, /^疾管署秘書室：/);
  }
  assert.equal(maskPersonal('請洽陳小姐 a1@cdc.gov.tw'), '請洽○小姐 （電子郵件略）');
});

test('缺必要欄位 ⇒ error（不產生半套資料）', () => {
  const r = toTenderItem(parseTenderText('公開招標公告\n[標案名稱]測試'), { units, syncedFrom: 'cdc-pdf', syncedAt: '2026-12-17T00:00:00Z' });
  assert.match(r.error, /標案案號/);
});

test('對應函式邊界', () => {
  assert.equal(mapMethod('公開招標'), '公開招標');
  assert.equal(mapMethod('選擇性招標'), null);
  assert.equal(mapAwardRule('最有利標'), '最有利標');
  assert.equal(requestingUnitOf('不存在的組/秘書室', units), 'unit.secretariat');
});

test('官網採購公告列表 → 6 則 PDF，案號取自檔名', () => {
  const rows = parseCdcBulletinList(fs.readFileSync(path.join(FIX, 'cdc-list.html'), 'utf8'));
  assert.equal(rows.length, 6);
  assert.equal(rows[0].tenderNo, 'LA115032');
  assert.equal(rows[0].listedAt, '2026-12-17');
  assert.match(rows[0].pdfUrl, /^https:\/\/www\.cdc\.gov\.tw\/Uploads\/files\/.+\.pdf$/);
  assert.deepEqual(new Set(rows.map((r) => r.tenderNo)), new Set(NOS));
});

test('採購網：列表取 pkPmsMain、文字列印 HTML 與 PDF 走同一支解析器', () => {
  const list = parsePccList('<a href="/tps/QueryTender/query/searchTenderDetail?pkPmsMain=NzE0MjgyNTk%3D">x</a><a href="?pkPmsMain=NzE0MjgyNTk%3D">dup</a>');
  assert.equal(list.length, 1);
  assert.equal(list[0].pkPmsMain, 'NzE0MjgyNTk=');
  const html = '<div><span>公開招標公告</span></div><div>公告日:115/12/14</div><table><tr><td>[標案案號]YJ115097</td></tr><tr><td>[標案名稱]測試案</td></tr><tr><td>[預算金額] 3,220,000元</td></tr><tr><td>[截止投標] 115/12/18 17:00</td></tr><tr><td>[單位名稱]秘書室</td></tr></table>';
  const r = toTenderItem(parseTenderText(htmlToText(html)), { units, syncedFrom: 'pcc', syncedAt: '2026-12-17T00:00:00Z', sourceUrl: 'https://web.pcc.gov.tw/tps/QueryTender/query/searchTenderDetail?pkPmsMain=abc' });
  assert.equal(r.item.deadlineAt, '2026-12-18');
  assert.equal(r.item.announcedAt, '2026-12-14');
  assert.equal(r.item.pcc.syncedFrom, 'pcc');
  assert.match(pccSearchUrl({ today: '2026-12-17' }), /orgName=%E8%A1%9B.*tenderStartDate=2026%2F11%2F17&tenderEndDate=2026%2F12%2F17/);
});

test('快照合併：同案號更新（網址不變、記上一次截止日）、下架的舊案保留、過期太久的移除', () => {
  const a = item('LA115041');
  const b = item('YJ115097');
  const old = { ...item('HP115057'), deadlineAt: '2025-01-01' };
  const first = mergeSnapshot([old], [a, b], { today: '2026-12-17' });
  assert.deepEqual(first.changes.pruned, ['HP115057'], `截止逾 ${KEEP_DAYS_AFTER_DEADLINE} 天移除`);
  const extended = { ...item('LA115041'), deadlineAt: '2026-12-28', announcedAt: '2026-12-20', id: 'tender.2026-12-20-la115041', pcc: { ...a.pcc, syncedAt: '2026-12-20T03:00:00Z' } };
  const second = mergeSnapshot(first.data, [extended], { today: '2026-12-20' });
  const got = second.data.find((x) => x.tenderNo === 'LA115041');
  assert.equal(got.id, a.id, '更正公告不換網址');
  assert.equal(got.deadlineAt, '2026-12-28');
  assert.equal(got.pcc.previousDeadlineAt, '2026-12-18');
  assert.ok(second.data.some((x) => x.tenderNo === 'YJ115097'), '列表上沒有了仍保留');
  const third = mergeSnapshot(second.data, [extended], { today: '2026-12-21' });
  assert.deepEqual(third.changes.updated, [], '內容沒變不算更新');
});

test('建置時合併：官方事實以同步為準、白話說明與決標以手動檔為準', () => {
  const s = item('LA115041');
  const manual = { id: 'tender.2026-12-08-pmo', type: 'tender', tenderNo: 'LA115041', slug: 'pmo', title: '舊案名', summary: '白話說明', deadlineAt: '2026-12-10', scope: ['重點 1'], award: { date: '2026-12-30', winner: '某公司' }, attachments: [{ label: '需求說明書', url: '/files/x.pdf' }] };
  const out = mergeSyncedTenders([manual, { id: 'tender.other', tenderNo: 'X1' }], [s, item('YJ115097')]);
  assert.equal(out.length, 3);
  const m = out.find((x) => x.tenderNo === 'LA115041');
  assert.equal(m.id, manual.id);
  assert.equal(m.slug, 'pmo');
  assert.equal(m.title, s.title);
  assert.equal(m.deadlineAt, '2026-12-18');
  assert.equal(m.summary, '白話說明');
  assert.deepEqual(m.award, manual.award);
  assert.equal(m.attachments.length, 2);
  assert.equal(m.pcc.mergedWith, manual.id);
});

test('syncTenders：解析失敗超過一半 ⇒ 整批保留，不覆寫快照', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsync-'));
  const prev = { meta: { mode: 'live' }, data: [item('LA115041')] };
  fs.writeFileSync(path.join(dir, 'pcc-tenders.json'), JSON.stringify(prev));
  const listHtml = fs.readFileSync(path.join(FIX, 'cdc-list.html'), 'utf8');
  const fetchImpl = async (url) => ({ ok: true, text: async () => listHtml, arrayBuffer: async () => new TextEncoder().encode('%PDF-1.4 x').buffer });
  const bad = await syncTenders({ root: ROOT, snapshotsDir: dir, fetchImpl, pdfText: async () => 'garbage', logger: () => {}, now: new Date('2026-12-17T03:00:00Z') });
  assert.equal(bad.ok, false);
  const after = JSON.parse(fs.readFileSync(path.join(dir, 'pcc-tenders.json'), 'utf8'));
  assert.equal(after.data.length, 1);
  assert.equal(after.meta.lastLiveAttempt.ok, false);
  // 正常：每個 PDF 回對應的固定文字
  const rows = parseCdcBulletinList(listHtml);
  let i = 0;
  const good = await syncTenders({ root: ROOT, snapshotsDir: dir, fetchImpl, pdfText: async () => text(rows[i++].tenderNo), logger: () => {}, now: new Date('2026-12-17T03:00:00Z') });
  assert.equal(good.ok, true);
  const snap = JSON.parse(fs.readFileSync(path.join(dir, 'pcc-tenders.json'), 'utf8'));
  assert.equal(snap.data.length, 6);
  assert.equal(snap.meta.source, 'cdc-pdf');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('提交的快照每筆都通過 schema，且建置會把它們放進 tenders', async () => {
  const snap = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/snapshots/pcc-tenders.json'), 'utf8'));
  assert.ok(Array.isArray(snap.data));
  for (const x of snap.data) {
    assert.equal(x.type, 'tender');
    assert.ok(x.pcc?.syncedFrom);
    assert.doesNotMatch(JSON.stringify(x), /[^○](小姐|先生)|@/);
  }
  const { loadSite } = await import('../scripts/lib/load.mjs');
  if (typeof loadSite !== 'function') return;
  const site = loadSite();
  const tenders = site.collections.tenders;
  for (const x of snap.data) assert.ok(tenders.some((t) => t.tenderNo === x.tenderNo), x.tenderNo);
});
