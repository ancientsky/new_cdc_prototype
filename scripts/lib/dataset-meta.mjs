// @ts-check
// 資料目錄的中繼資料規則（第九十八輪 #203／#204／#205，docs/open-data-catalog.md）。
// 一個地方算「資料是否過時」「授權是否確定」「資源是檔案還是介紹頁」，網頁（/data/）、API（/v1/datasets.json）、
// 後台待辦與建置警告都呼叫這裡，不各寫一份。以前 /data/ 的「逾期」看 updateFrequency，API 的 governance.overdue 只看審閱週期，
// 兩邊對同一筆資料給出相反答案（#203），就是因為規則各寫各的。
import { daysBetween } from './render.mjs';

/** 更新頻率的容許天數（超過才算逾期；留緩衝，例如每日 2 天、每週 10 天） */
export const DATASET_FREQ_DAYS = { 'twice-daily': 1.5, daily: 2, weekly: 10, monthly: 40, quarterly: 100, yearly: 380, irregular: Infinity };

const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * 資料新鮮度：/data/ 的「逾期」標籤、API governance.dataFreshness、後台 dataset-overdue 待辦共用。
 * expectedBy ＝ lastUpdated ＋ 容許天數（無條件捨去）；today 晚於 expectedBy ⇒ stale。不定期（irregular）或沒有 lastUpdated ⇒ 不判斷（stale:false、expectedBy:null）。
 * @param {{ updateFrequency?: string, lastUpdated?: string }} ds
 * @param {string} today YYYY-MM-DD（建置日／示範日）
 */
export function datasetFreshness(ds, today) {
  const allowance = DATASET_FREQ_DAYS[ds.updateFrequency ?? ''] ?? Infinity;
  const lastUpdated = ds.lastUpdated ?? null;
  const lagDays = lastUpdated ? daysBetween(lastUpdated, today) : null;
  const judged = lagDays != null && allowance !== Infinity;
  return {
    updateFrequency: ds.updateFrequency ?? null,
    lastUpdated,
    allowanceDays: allowance === Infinity ? null : allowance,
    expectedBy: judged && lastUpdated ? addDays(lastUpdated, Math.floor(allowance)) : null,
    lagDays,
    stale: judged ? /** @type {number} */ (lagDays) > allowance : false,
  };
}

/**
 * 授權狀態（#204）：
 *   ok          標準授權（site.config licenses.allowed），且 licenseNote 沒有寫「待確認」
 *   nonstandard 非標準授權，但 licenseNote 已寫明原因（例：第三方著作）——可以再利用，依該授權
 *   pending     沒有授權、「未標示」，或 licenseNote 寫「待…確認」——權責單位還沒決定，頁面顯示「授權待確認，暫不建議再利用」
 * 這裡只判斷「有沒有決定」，不替機關決定該用哪一種授權。
 * @param {{ license?: string, licenseNote?: string }} ds
 * @param {string[]} allowed
 */
export function licenseStatus(ds, allowed) {
  const lic = String(ds.license ?? '').trim();
  const note = String(ds.licenseNote ?? '');
  if (!lic || /^(未標示|not ?specified|unknown|notspecified)$/i.test(lic) || /待.{0,8}確認|待確認|未確認|pending/i.test(note)) return 'pending';
  return allowed.includes(lic) ? 'ok' : 'nonstandard';
}

/** 常見格式 → IANA media type（DCAT dcat:mediaType）。只在確定是檔案（downloadURL）時輸出 */
export const MEDIA_TYPES = {
  CSV: 'text/csv',
  JSON: 'application/json',
  GEOJSON: 'application/geo+json',
  XML: 'application/xml',
  RSS: 'application/rss+xml',
  XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  XLS: 'application/vnd.ms-excel',
  ODS: 'application/vnd.oasis.opendocument.spreadsheet',
  PDF: 'application/pdf',
  ZIP: 'application/zip',
  TXT: 'text/plain',
};
const FILE_EXT_RE = /\.(csv|json|geojson|xml|rss|xlsx|xls|ods|pdf|zip|txt)$/i;

/**
 * 網址是不是「直接下載的檔案」（而不是介紹頁）：路徑以已知副檔名結尾、官網 ExportJSON／ExportCSV 端點、
 * CKAN 的 /resource/{id}/download/ 下載網址、或本站 /v1/*.json。其他（例：data.cdc.gov.tw/dataset/xxx）一律當介紹頁。
 * 寧可把檔案誤判成介紹頁（少給 downloadURL），也不把介紹頁標成檔案（自動化工具會下載到一頁 HTML）。
 * @param {unknown} url
 */
export function isDownloadUrl(url) {
  if (typeof url !== 'string' || !url) return false;
  const p = url.replace(/[?#].*$/, '');
  return FILE_EXT_RE.test(p) || /\/Export(JSON|CSV|XML)$/i.test(p) || /\/resource\/[^/]+\/download\//i.test(p);
}

/**
 * 一個 resources[] 項目的 DCAT 表示（#205）：accessURL 一律有（可能只是介紹頁）；downloadURL 只在確定是檔案時給；
 * mediaType：依 format 對照，且只在有 downloadURL 時給。isLandingPage：網址其實是資料集介紹頁。
 * 這四個欄位都是算出來的，不寫進內容檔（後台 preprocess.js 的 liveItem 會拿掉，版本碼才與檔案一致）。
 * @param {{ name?: string, format?: string, url?: string }} r
 */
export function distributionOf(r) {
  const download = isDownloadUrl(r.url);
  const fmt = String(r.format ?? '').toUpperCase();
  return {
    ...r,
    accessURL: r.url ?? null,
    downloadURL: download ? (r.url ?? null) : null,
    mediaType: download ? (MEDIA_TYPES[fmt] ?? null) : null,
    isLandingPage: !download,
  };
}

/**
 * 建置警告（不擋建置）：資源網址就是介紹頁、schemaUrl 就是介紹頁、授權待確認。
 * 回傳 [{ id, file, kind, msg }]；kind：resource-landing-page／schema-is-landing-page／license-pending。
 * @param {any[]} datasets
 * @param {string[]} allowed
 */
export function datasetMetaFindings(datasets, allowed) {
  const out = [];
  for (const ds of datasets) {
    if (ds.status !== 'published') continue;
    const landing = new Set([ds.canonicalUrl, ds.portalUrl].filter(Boolean));
    const pages = (ds.resources ?? []).filter((r) => landing.has(r.url) && !isDownloadUrl(r.url));
    if (pages.length) out.push({ id: ds.id, file: ds.__file, kind: 'resource-landing-page', msg: `${pages.length} 個資源的網址就是資料集介紹頁（${pages.map((r) => r.format || r.name).join('、')}），請改成實際檔案或 CKAN resource 下載網址` });
    if (ds.schemaUrl && landing.has(ds.schemaUrl) && !isDownloadUrl(ds.schemaUrl)) out.push({ id: ds.id, file: ds.__file, kind: 'schema-is-landing-page', msg: 'schemaUrl 就是資料集介紹頁，不是資料字典；建議改指機讀的 Frictionless Table Schema（或 CSVW）' });
    if (licenseStatus(ds, allowed) === 'pending') out.push({ id: ds.id, file: ds.__file, kind: 'license-pending', msg: `授權「${ds.license ?? '未標示'}」待權責單位確認${ds.licenseNote ? `（${ds.licenseNote}）` : ''}；頁面顯示「授權待確認，暫不建議再利用」` });
  }
  return out;
}

/**
 * CKAN 目錄最後同步狀態（#203）：/data/ 頁首、API meta.catalogSync、後台 catalog-sync-failed 待辦共用。
 *   syncedAt      最後一次「成功」取得目錄的日期（快照 fetchedAt 的臺北日期）；mode 不是 live 時仍給 fetchedAt，但 live:false 表示那是示意快照
 *   lastAttempt   最近一次自動抓取（npm run fetch）的時間（at；date＝臺北日期）、成功與否、失敗原因
 *   failing       最近一次自動抓取失敗
 * @param {any} snap data/snapshots/ckan-packages.json（site.snapshots.ckan）
 */
export function catalogSyncStatus(snap) {
  const meta = snap?.meta ?? {};
  const taipeiDate = (iso) => (iso ? new Date(Date.parse(iso) + 8 * 3600e3).toISOString().slice(0, 10) : null);
  const attempt = meta.lastLiveAttempt ?? null;
  return {
    source: meta.sourceUrl ?? null,
    mode: meta.mode ?? 'missing',
    live: meta.mode === 'live',
    syncedAt: meta.fetchedAt && !Number.isNaN(Date.parse(meta.fetchedAt)) ? taipeiDate(meta.fetchedAt) : null,
    lastAttempt: attempt ? { at: attempt.at ?? null, date: attempt.at && !Number.isNaN(Date.parse(attempt.at)) ? taipeiDate(attempt.at) : null, ok: attempt.ok !== false, reason: attempt.reason ?? null } : null,
    failing: !!attempt && attempt.ok === false,
  };
}
