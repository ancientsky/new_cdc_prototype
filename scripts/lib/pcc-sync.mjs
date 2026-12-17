// 第一百零二輪：採購公告同步的 I/O（抓列表、抓 PDF／文字列印頁、寫快照）。解析規則在 pcc-tenders.mjs（純函式）。
// 由 scripts/fetch-data.mjs（每日重抓）與 `npm run sync:tenders` 呼叫；docs/tender-sync.md。
//
// 來源選擇（TENDER_SYNC_SOURCE）：
//   cdc-pdf（預設）：現行官網採購公告列表的 PDF。過渡期秘書室仍在舊站上架 PDF，這條一定有資料；沙箱與 GitHub Actions 都連得到 www.cdc.gov.tw。
//   pcc：直接查政府電子採購網（機關名稱＋近 N 天公告日）。正式上線後改用這條，秘書室就不必再列印 PDF。解析器相同，但列表頁版面未經實測。
//   auto：先試 pcc，失敗或 0 筆再退回 cdc-pdf。
import fs from 'node:fs';
import path from 'node:path';
import { linesFromItems } from '../../src/client/admin/pdf-manuscript.js';
import { parseTenderText, toTenderItem, parseCdcBulletinList, parsePccList, htmlToText, mergeSnapshot } from './pcc-tenders.mjs';

export const TENDER_SNAPSHOT = 'pcc-tenders.json';
export const CDC_TENDER_LIST = 'https://www.cdc.gov.tw/Bulletin/List/VlzFKm-2NMec6nl5vg0qrw';
export const PCC_ORG_NAME = '衛生福利部疾病管制署';
export const PCC_LOOKBACK_DAYS = 30;
const UA = 'cdc-ai-ready-prototype/0.2 (+github pages build)';
const MAX_ITEMS = 40; // 一次最多處理幾案（官網列表一頁 10 則；採購網近 30 天通常十來案）
const MAX_PDF_BYTES = 8 * 1024 * 1024;

/** 採購網基本查詢網址（與 Yulun 提供的查詢條件相同：機關名稱、招標公告、公告日區間） */
export function pccSearchUrl({ today, days = PCC_LOOKBACK_DAYS, orgName = PCC_ORG_NAME }) {
  const fmt = (iso) => iso.replace(/-/g, '/');
  const start = new Date(Date.parse(`${today}T00:00:00Z`) - days * 86400e3).toISOString().slice(0, 10);
  const q = new URLSearchParams({ pageSize: '100', firstSearch: 'true', searchType: 'basic', isBinding: 'N', isLogIn: 'N', level_1: 'on', orgName, orgId: '', tenderName: '', tenderId: '',
    tenderType: 'TENDER_DECLARATION', tenderWay: 'TENDER_WAY_ALL_DECLARATION', dateType: 'isSpdt', tenderStartDate: fmt(start), tenderEndDate: fmt(today), radProctrgCate: '', policyAdvocacy: '' });
  return `https://web.pcc.gov.tw/prkms/tender/common/basic/readTenderBasic?${q}`;
}

async function get(url, { fetchImpl = fetch, timeoutMs = 30000, binary = false } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal, headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (!binary) return await res.text();
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_PDF_BYTES) throw new Error(`PDF 超過 ${MAX_PDF_BYTES / 1048576} MB`);
    if (buf.subarray(0, 5).toString() !== '%PDF-') throw new Error('不是 PDF');
    return buf;
  } catch (e) {
    throw new Error(e?.cause ? `${e.message}（${e.cause.code ?? e.cause.message ?? e.cause}）` : e.message);
  } finally { clearTimeout(timer); }
}

/** PDF bytes → 每頁「-layout」樣式文字（pdf.js legacy build；字塊 → 行的規則與後台疫情報導 PDF 匯入同一支 linesFromItems） */
export async function pdfToText(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, isEvalSupported: false, disableFontFace: true, verbosity: 0 });
  const doc = await task.promise;
  const pages = [];
  try {
    for (let p = 1; p <= Math.min(doc.numPages, 20); p++) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const items = [];
      for (const t of tc.items) {
        if (!('str' in t) || !t.str) continue;
        const [a, b, , d, e, f] = t.transform;
        const size = Math.hypot(a, b) || Math.abs(d) || t.height || 10;
        items.push({ str: t.str, x: e, y: vp.height - f, w: t.width, h: t.height || size, size });
      }
      pages.push(linesFromItems(items).map((l) => l.text).join('\n'));
    }
  } finally { await task.destroy(); }
  return pages.join('\n\f');
}

function unitsOf(root) {
  try { const j = JSON.parse(fs.readFileSync(path.join(root, 'content/master/units.json'), 'utf8')); return Array.isArray(j) ? j : j.units ?? []; } catch { return []; }
}

/** 來源 cdc-pdf：列表 → 每則 PDF → 文字 → tender */
export async function collectFromCdcPdf({ fetchImpl, units, syncedAt, logger, listUrl = CDC_TENDER_LIST, pdfText = pdfToText }) {
  const list = parseCdcBulletinList(await get(listUrl, { fetchImpl })).slice(0, MAX_ITEMS);
  if (!list.length) throw new Error('官網採購公告列表解析到 0 則（版面可能改了）');
  const items = [];
  const rejected = [];
  for (const row of list) {
    try {
      const text = await pdfText(await get(row.pdfUrl, { fetchImpl, binary: true }));
      const r = toTenderItem(parseTenderText(text), { units, syncedFrom: 'cdc-pdf', syncedAt, pdfUrl: row.pdfUrl, listedAt: row.listedAt });
      if (r.error) { rejected.push({ ref: row.fileName, error: r.error }); continue; }
      if (row.tenderNo && row.tenderNo !== r.item.tenderNo) logger(`    注意：檔名案號 ${row.tenderNo} 與公告內案號 ${r.item.tenderNo} 不同，以公告內為準`);
      items.push(r.item);
    } catch (e) { rejected.push({ ref: row.fileName, error: e.message }); }
  }
  return { items, rejected, listed: list.length, sourceUrl: listUrl };
}

/** 來源 pcc：查詢列表 → 每案文字列印頁 → tender（列表版面未實測，見 docs/tender-sync.md §6） */
export async function collectFromPcc({ fetchImpl, units, syncedAt, today }) {
  const listUrl = pccSearchUrl({ today });
  const list = parsePccList(await get(listUrl, { fetchImpl })).slice(0, MAX_ITEMS);
  const items = [];
  const rejected = [];
  for (const row of list) {
    try {
      const r = toTenderItem(parseTenderText(htmlToText(await get(row.url, { fetchImpl }))), { units, syncedFrom: 'pcc', syncedAt, sourceUrl: row.url.replace(/&method=text$/, '') });
      if (r.error) rejected.push({ ref: row.pkPmsMain, error: r.error }); else items.push(r.item);
    } catch (e) { rejected.push({ ref: row.pkPmsMain, error: e.message }); }
  }
  return { items, rejected, listed: list.length, sourceUrl: listUrl };
}

/**
 * 同步一次：抓 → 解析 → 與舊快照合併 → 寫 data/snapshots/pcc-tenders.json。
 * 把關：列表有資料但一半以上解析失敗 ⇒ 整批不寫（版面或格式可能改了，避免把壞資料上架），只記 lastLiveAttempt。
 * @returns {Promise<{ ok: boolean, wrote: boolean, source?: string, changes?: object, rejected?: object[], error?: string }>}
 */
export async function syncTenders({ root, snapshotsDir = path.join(root, 'data/snapshots'), env = process.env, fetchImpl = fetch, dry = false, now = new Date(), logger = console.log, pdfText = pdfToText } = {}) {
  const syncedAt = now.toISOString();
  const today = syncedAt.slice(0, 10);
  const units = unitsOf(root);
  const mode = String(env.TENDER_SYNC_SOURCE ?? 'cdc-pdf').trim() || 'cdc-pdf';
  const file = path.join(snapshotsDir, TENDER_SNAPSHOT);
  let prev = null;
  try { prev = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const fail = (error) => {
    logger(`✗ 採購公告同步（${mode}）：${error} → 沿用既有快照`);
    if (prev && !dry) { prev.meta = { ...prev.meta, lastLiveAttempt: { at: syncedAt, ok: false, source: mode, reason: error } }; fs.writeFileSync(file, JSON.stringify(prev, null, 2) + '\n'); }
    return { ok: false, wrote: false, error };
  };
  let got = null;
  const errors = [];
  for (const src of mode === 'auto' ? ['pcc', 'cdc-pdf'] : [mode]) {
    try {
      const r = src === 'pcc' ? await collectFromPcc({ fetchImpl, units, syncedAt, today }) : await collectFromCdcPdf({ fetchImpl, units, syncedAt, logger, pdfText });
      if (!r.items.length && mode === 'auto') { errors.push(`${src}：0 筆`); continue; }
      got = { ...r, source: src };
      break;
    } catch (e) { errors.push(`${src}：${e.message}`); }
  }
  if (!got) return fail(errors.join('；') || '沒有可用來源');
  for (const r of got.rejected) logger(`    略過 ${r.ref}：${r.error}`);
  if (got.listed && got.rejected.length * 2 > got.listed) return fail(`${got.listed} 則中 ${got.rejected.length} 則解析失敗（超過一半，整批保留）`);
  const { data, changes } = mergeSnapshot(prev?.data ?? [], got.items, { today });
  const out = {
    meta: { label: '採購公告（政府電子採購網招標公告）', mode: 'live', source: got.source, sourceUrl: got.sourceUrl, fetchedAt: syncedAt, count: data.length, listed: got.listed,
      lastLiveAttempt: { at: syncedAt, ok: true, source: got.source }, lastChanges: { added: changes.added, updated: changes.updated, pruned: changes.pruned }, rejected: got.rejected,
      note: '每日由 scripts/fetch-data.mjs 重抓；建置時與 content/tenders/ 依案號合併（docs/tender-sync.md）。' },
    data,
  };
  logger(`✓ 採購公告同步（${got.source}）：列表 ${got.listed} 則，新增 ${changes.added.length}、更新 ${changes.updated.length}、保留舊案 ${changes.kept}、移除 ${changes.pruned.length}${got.rejected.length ? `、略過 ${got.rejected.length}` : ''}`);
  if (dry) { logger(`(dry) 不寫入 ${TENDER_SNAPSHOT}`); return { ok: true, wrote: false, source: got.source, changes, rejected: got.rejected, data }; }
  fs.mkdirSync(snapshotsDir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
  return { ok: true, wrote: true, source: got.source, changes, rejected: got.rejected, data };
}
