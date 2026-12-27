// v1/*.json 輸出（ARCHITECTURE.md 4.2、附錄 B）
// 外殼：{ meta: { api, generatedAt, buildDate, license, source, docs, etag, lastModified, count?, ... }, data }
// meta.etag＝data 內容 sha1 前 12 碼（資料指紋，只算 data）；meta.lastModified＝集合最大 reviewedAt。
// 第一百輪 #228：meta.etag 不是 HTTP ETag（GitHub Pages 會依整個檔案另送 ETag 標頭），條件式 GET 要用標頭；說明在 /developers/#cache。
import { classificationText, sitClassification, sitVersion } from './situation-provenance.mjs';
import { createHash } from 'node:crypto';
import { config, siteOrigin } from '../../site.config.mjs';
import { pathOf, mdPathOf, WHITELIST_REASON_LABELS, LIFECYCLE_LABELS, TODO_KIND_LABELS, NOTICE_TYPES, legacyPathOf, isLegacyPattern, JOB_STAGE_LABELS, TENDER_STAGE_LABELS, JOB_TAB_LABELS, TENDER_TAB_LABELS } from './governance.mjs';
import { buildOpenApi } from './openapi.mjs';
import { PRO_DELTA_BASE } from '../../src/client/answer/index-delta.js';
import { buildProDeltaShards } from './index-builder.mjs';
import { citationOf, citationEnOf, doiPath, doiUrl, categoryLabel, authorNotes } from '../../src/client/bulletin-rules.js';
import { assetSummary, assetUrl } from './assets.mjs';
import { scheduleCsv } from '../../src/client/vaxschedule.js';
import { STRINGS, t as i18nT } from '../../src/client/i18n.js';
import { sitMetricValue, sitBasisInfo } from '../../src/client/situation-text.js';
// 第九輪（ARCHITECTURE 17.1）：對外輸出一律經 isPublic()（published［＋archived］且 publishAt 已到）；emitApi 一進來就換成 publicView（排程中內容整筆消失，含治理待辦與版本鏈）
import { isPublic, nowOf, publicView } from './lanes.mjs';
// 第七十八輪：短網址（docs/shortlinks.md）。解析需要本檔的舊網址對照（legacy-map），所以由這裡組 lookup 傳進去（shortlinks.mjs 不回頭 import 本檔）
import { resolveShortlinks, shortlinkTodos, publicRow as shortlinkRow, toAtNginxMap, toAtIisRewriteMap, toAtRedirectsFile, goneHtml, qrSvg, SHORTLINK_STATUS_LABELS } from './shortlinks.mjs';
import { addLateTodos } from './governance.mjs';
// 第八十輪：疫苗地圖院所快照 → v1/vaccine-sites/（docs/map-integration.md §2）
import { buildSiteOutputs } from './vaxmap.mjs';
import { taipeiMinute } from '../../src/client/vaxsites-rules.js';
import { letterPush } from './letter-push.mjs';
import { facilityCsv, FACILITY_KINDS } from '../../src/client/facility-rules.js';
import { levelRows, levelsCsv, eventsCsv } from '../../src/client/travel-matrix-rules.js';
import { REPORT_KINDS, FREQUENCIES, latestIssue, sortIssues } from '../../src/client/report-rules.js';
import { distributionOf, catalogSyncStatus } from './dataset-meta.mjs';
/** 第一百輪：答案引擎（src/client/answer/data.js loadEngine）實際讀的服務欄位 */
export const SERVICE_ANSWER_FIELDS = ['id', 'slug', 'title', 'serviceType', 'steps', 'slaDays', 'fee', 'applyUrl', 'forms'];
/** v1/situation.json 的 classification（答案頁也會下載，只留必要欄位） */
const sitClassApi = (sit) => { const c = sitClassification(sit); return { status: c.status, approvedBy: c.approvedBy, approvedAt: c.approvedAt, text: classificationText(sit) }; };
const taipeiDate = (iso) => taipeiMinute(iso).slice(0, 10);

export const etagOf = (data) => createHash('sha1').update(JSON.stringify(data) ?? 'null').digest('hex').slice(0, 12);
const absUrl = (p) => (p == null ? null : /^https?:/.test(p) ? p : `${siteOrigin()}${p}`);
const maxDate = (dates) => dates.filter(Boolean).sort().at(-1) ?? null;

/** 從資料推算 lastModified：陣列取各筆 reviewedAt／lastUpdated／publishedAt 最大值 */
export function lastModifiedOf(data) {
  const pick = (x) => (x && typeof x === 'object' ? x.reviewedAt ?? x.governance?.reviewedAt ?? x.lastUpdated ?? x.publishedAt ?? x.updatedAt ?? null : null);
  if (Array.isArray(data)) return maxDate(data.map(pick));
  return pick(data);
}

/** { indent }：預設 2（對外 API 好讀）；0 ＝ 精簡（第四十輪：只給程式讀的分片） */
export function wrap(site, data, extra = {}, top = {}, { indent = 2 } = {}) {
  site.generatedAt ??= new Date().toISOString();
  // 第九十八輪（#204）：meta.license 是「這份 API 回應本身」（中繼資料與本站內容）的授權（licenseScope: response）；
  // 資料集本身以 data[].license 為準（見 v1/datasets.json 的 meta.licenseNote）
  const meta = {
    api: 'v1', generatedAt: site.generatedAt, buildDate: site.today, license: 'OGDL-1.0', licenseUrl: 'https://data.gov.tw/license', licenseScope: 'response',
    source: `${siteOrigin()}/`, docs: `${siteOrigin()}/developers/`, openapi: `${siteOrigin()}/openapi.json`,
    etag: etagOf(data), lastModified: lastModifiedOf(data) ?? site.today,
    ...(Array.isArray(data) ? { count: data.length } : {}),
    ...extra,
  };
  return JSON.stringify({ meta, data, ...top }, null, indent || undefined);
}

/** 每筆內容的治理摘要（API、catalog 共用） */
export function govSummary(item) {
  const g = item.gov;
  return {
    owner: item.owner, ownerName: g.ownerName, steward: item.steward ?? null,
    reviewedAt: item.reviewedAt, reviewPeriodMonths: item.reviewPeriodMonths, reviewMode: g.reviewMode, nextReviewAt: g.nextReviewAt, daysToReview: g.daysToReview, overdue: g.overdue, dueSoon: g.dueSoon,
    status: item.status, lifecycle: g.lifecycle, lifecycleLabel: g.lifecycleLabel,
    whitelist: g.whitelist.effective, whitelistTier: g.whitelist.tier, whitelistPublic: g.whitelist.public, whitelistReasons: g.whitelist.reasons, whitelistReasonLabels: g.whitelist.reasonLabels,
    isCurrent: g.isCurrent, superseded: g.superseded, supersededBy: g.supersededBy, currentId: g.currentId, noindex: g.noindex,
    stale: g.stale, basisRevisions: g.basisRevisions, predatesBasis: g.predatesBasis,
    annotations: g.annotations, reverseAuditHits: g.reverseAuditHits.length,
    ...(g.deadlineAt !== undefined ? { deadlineAt: g.deadlineAt, daysToDeadline: g.daysToDeadline, closed: g.closed, closingSoon: g.closingSoon } : {}),
    ...(g.ended !== undefined ? { ended: g.ended, upcoming: g.upcoming } : {}),
    ...(g.mediaOutdated !== undefined ? { mediaOutdated: g.mediaOutdated, hasTranscript: g.hasTranscript } : {}),
    ...(g.campaignStatus ? { campaignStatus: g.campaignStatus } : {}),
    ...(g.linkHealth?.total ? { linkHealth: g.linkHealth } : {}),
    ...(g.labtestCheck ? { labtestCheck: g.labtestCheck } : {}),
    ...(g.jobStage ? { jobStage: g.jobStage, jobStageLabel: g.jobStageLabel, jobTab: g.jobTab, archivedStage: g.archivedStage, resultOverdue: g.resultOverdue, resultDueAt: g.resultDueAt, applyHref: g.applyHref } : {}),
    ...(g.tenderStage ? { tenderStage: g.tenderStage, tenderStageLabel: g.tenderStageLabel, tenderTab: g.tenderTab, awardOverdue: g.awardOverdue, awardDueAt: g.awardDueAt } : {}),
    license: item.license, licenseNote: item.licenseNote ?? null, sensitivity: item.sensitivity, sourceHash: item.sourceHash,
    // 第九十八輪：資料集才有。dataFreshness 與 /data/ 的「逾期」同一個函式（#203）；licenseStatus ok／nonstandard／pending（#204）
    ...(g.dataFreshness ? { dataFreshness: g.dataFreshness, licenseStatus: g.licenseStatus } : {}),
    languages: item.languages, translationStale: g.translationStale, renderableLangs: g.renderableLangs,
  };
}

/** 內容的 API 表示：去掉 __file 與內部 gov；i18n 原文保留；加 governance、url、md */
export function apiItem(item) {
  const { __file, gov, ...rest } = item;
  const path = pathOf(item);
  const md = mdPathOf(item);
  // 第八輪（16.1）：assets 每筆加公開網址（/files/{id}/{file}，不含語言前綴）
  if (Array.isArray(rest.assets)) rest.assets = rest.assets.map((a) => (a?.file ? { ...a, url: absUrl(assetUrl(item, a)) } : a));
  // 第九十八輪（#205）：資料集資源對齊 DCAT——accessURL 一律有、downloadURL 只在確定是檔案時給、mediaType；url 保留（向下相容）
  if (item.type === 'dataset' && Array.isArray(rest.resources)) rest.resources = rest.resources.map((r) => { const d = distributionOf(r); return { ...d, accessURL: absUrl(d.accessURL), downloadURL: absUrl(d.downloadURL) }; });
  return { ...rest, url: absUrl(path), path, md: md ? absUrl(md) : null, governance: govSummary(item) };
}
const strip = apiItem;
/** 疫情態勢項目的外語顯示欄位（第四十輪 #73）：保留疫情中心填的 i18n，補上算出來的 metricValue 與 basis */
function sitI18n(it) {
  const out = {};
  for (const lang of config.langs.map((l) => l.code).filter((l) => l !== 'zh-TW')) {
    const tl = (k, v) => i18nT(lang, k, v);
    const b = sitBasisInfo(it, lang, tl);
    out[lang] = { ...(it.i18n?.[lang] ?? {}), metricValue: sitMetricValue(it, lang, tl), basis: b.text, ...(b.generic ? { basisGeneric: true } : {}) };
  }
  return out;
}
const noFile = (o) => { if (!o || typeof o !== 'object') return o; const { __file, ...r } = o; return r; };
const brief = (i) => ({ id: i.id, type: i.type, title: i.title, summary: i.summary, url: absUrl(pathOf(i)), path: pathOf(i), reviewedAt: i.reviewedAt, owner: i.owner, ownerName: i.gov.ownerName, lifecycle: i.gov.lifecycle, whitelist: i.gov.whitelist.effective });

export const CATEGORY_OF = {
  disease: 'content-page', faq: 'content-page', vaccine: 'content-page', clarification: 'content-page', page: 'content-page', banner: 'content-page',
  news: 'press', letter: 'press', document: 'document-library',
  media: 'media', topic: 'content-page', service: 'content-page', publication: 'document-library', labtest: 'content-page', research: 'document-library',
  job: 'press', tender: 'press',
};
/** 七類資產（7.7 第 1 點：原五類＋新聞稿、影音宣導素材） */
export const ASSET_CATEGORIES = {
  'open-dataset': '開放資料集', 'stats-system': '統計查詢系統', 'structured-table': '結構化表格', 'document-library': '文件庫',
  'content-page': '內容頁', press: '新聞稿／公告', media: '影音宣導素材',
};
/** 內容的關聯疾病（diseases[]、labtest.disease、出版品篇目、專區 contentIds） */
export function diseasesOf(item) {
  const set = new Set(item.diseases ?? []);
  if (item.disease) set.add(item.disease);
  for (const a of item.articles ?? []) for (const d of a.diseases ?? []) set.add(d);
  for (const id of item.contentIds ?? []) if (String(id).startsWith('disease.')) set.add(id);
  return [...set];
}

/**
 * 舊網址正規化 key（v1/legacy-map.json 的 key；/legacy/、404 頁與 analyze-404-log 共用同一規則）：
 * 去網域、去 hash、百分比編碼統一（decodeURI 後 encodeURI，失敗保留原樣）、小寫、去尾斜線（根目錄保留 "/"）、
 * query 去掉 page 參數（其餘參數保留原順序；無剩餘參數則去掉 "?"）。
 *   https://www.cdc.gov.tw/Bulletin/List/AbC/?page=2  →  /bulletin/list/abc
 */
export function legacyKey(input) {
  let s = String(input ?? '').trim().replace(/#.*$/, '').replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '');
  try { s = encodeURI(decodeURI(s)).replace(/%7B/gi, '{').replace(/%7D/gi, '}'); } catch { /* 編碼不完整：保留原字串 */ }
  const i = s.indexOf('?');
  let p = (i < 0 ? s : s.slice(0, i)) || '/';
  if (!p.startsWith('/')) p = `/${p}`;
  p = p.replace(/\/+$/, '') || '/';
  const qs = (i < 0 ? '' : s.slice(i + 1)).split('&').filter((kv) => kv && kv.split('=')[0].toLowerCase() !== 'page');
  return `${p}${qs.length ? `?${qs.join('&')}` : ''}`.toLowerCase();
}

/** 舊網址是否屬現行官網（同網域換站才轉址；其他網域的 legacyUrls 不進伺服器對照檔） */
const isLegacyHost = (url) => {
  const m = String(url ?? '').match(/^https?:\/\/([^/?#]+)/i);
  if (!m) return String(url ?? '').startsWith('/');
  try { return m[1].toLowerCase() === new URL(config.legacyOrigin).host.toLowerCase(); } catch { return false; }
};

/**
 * 新站內部搬家（kind: moved）：內容換型別後的舊新站路徑 → 新路徑（第七輪：recruit／procurement 新聞 → job／tender）。
 * legacyIds 只支援 news.*（validate 檢查）：舊路徑 /news/{slug}/。
 */
export function movedRedirects(site) {
  const out = [];
  const now = nowOf(site);
  for (const item of site.all) {
    if (!isPublic(item, now, { archived: true })) continue;
    for (const old of item.legacyIds ?? []) {
      const from = pathOf({ type: String(old).split('.')[0], id: old });
      if (!from || from === '/' || from === pathOf(item)) continue;
      out.push({ from, fromPath: from, to: pathOf(item), toUrl: absUrl(pathOf(item)), status: 301, kind: 'moved', itemId: item.id, legacyId: old,
        note: '內容換型別搬家（第七輪：人才招募 → /careers/、採購公告 → /procurement/）；舊路徑轉到新路徑' });
    }
  }
  return out;
}

/** 301 對照表：失效版 → 現行版；family 穩定網址 → 現行版；現行官網 legacyUrls → 新路徑；移轉清單（kind: migration）舊頁 → 新頁；新站內部搬家（kind: moved） */
export function buildRedirects(site) {
  const out = [];
  // 移轉清單（ARCHITECTURE 13.1）：from＝舊網址去網域與 hash；to＝target 路徑＋anchor（target 為失效版 ⇒ 現行版；無 target 有 newPath ⇒ newPath，itemId null）。
  // 含 {id} 佔位者 pattern:true（只是 URL 模式），不進伺服器對照檔與 legacy-map，只進文件。dropped／無 target 的 pending 不轉址。
  const migrationKeys = new Set();
  const migration = [];
  for (const list of site.migration?.lists ?? []) {
    for (const it of list.items) {
      if (!it.to || it.status === 'dropped') continue;
      const e = { from: it.fromPath, to: it.to, toUrl: absUrl(it.to), status: 301, kind: 'migration', itemId: it.toId, listId: list.id, key: it.key,
        oldUrl: it.oldUrl, oldTitle: it.oldTitle, migrationStatus: it.status, verified: !!it.verified, pattern: !!it.pattern,
        ...(it.redirectsToCurrent ? { currentId: it.toId, archivedAt: it.targetPath, targetId: it.target } : {}),
        ...(it.newPath && !it.target ? { newPath: it.newPath, targetId: null } : {}) };
      migration.push(e);
      migrationKeys.add(legacyKey(e.from));
    }
  }
  for (const f of site.gov.families) {
    const cur = f.current ? site.byId.get(f.current) : null;
    if (!cur) continue;
    out.push({ from: `/documents/${f.family.replace(/^doc\./, '')}/`, to: pathOf(cur), toUrl: absUrl(pathOf(cur)), status: 302, kind: 'family-latest', itemId: cur.id, note: '版本族穩定網址，永遠指向現行版' });
    for (const v of f.versions) {
      if (!v.superseded) continue;
      out.push({ from: v.href, to: pathOf(cur), toUrl: absUrl(pathOf(cur)), status: 301, kind: 'superseded', itemId: v.id, currentId: cur.id, retained: true,
        note: '失效版：原頁保留存取（noindex＋頁首警示），搜尋與 AI 引用一律以現行版為準；正式站外部舊連結以 301 轉址' });
    }
  }
  const now = nowOf(site);
  for (const item of site.all) {
    if (!isPublic(item, now, { archived: true })) continue;
    const target = item.gov.superseded ? site.byId.get(item.gov.currentId) ?? item : item;
    for (const from of item.legacyUrls ?? []) {
      const fromPath = legacyPathOf(from);
      if (migrationKeys.has(legacyKey(fromPath))) continue; // 已由移轉清單對照（較精確：含錨點、狀態、核對）
      out.push({ from, fromPath, to: pathOf(target), toUrl: absUrl(pathOf(target)), status: 301, kind: 'legacy', itemId: item.id, pattern: isLegacyPattern(from), ...(target !== item ? { currentId: target.id, archivedAt: pathOf(item) } : {}) });
    }
  }
  out.push(...migration);
  out.push(...movedRedirects(site));
  out.push(...doiRedirects(site));
  return out;
}

/**
 * 第三十五輪：DOI 的站內解析網址 /doi/{DOI} → 文章頁（301）。DOI 本身永遠不變；對外 doi.org 的落地網址在登錄機構（華藝）那邊登記，
 * 搬站時有兩條路並行：(1) 登錄機構的落地網址改成新文章頁（批次更新 metadata）；(2) 舊落地網址（legacyDoiUrl／legacyUrls）本來就在 301 對照裡，
 * 所以還沒更新前，點 DOI → 舊網址 → 301 → 新文章頁，一樣到得了。
 */
export function doiRedirects(site) {
  const now = nowOf(site);
  const out = [];
  for (const a of site.collections.articles ?? []) {
    if (!a.doi || !isPublic(a, now, { archived: true })) continue;
    out.push({ from: doiPath(a.doi), to: pathOf(a), toUrl: absUrl(pathOf(a)), status: 301, kind: 'doi', itemId: a.id, doi: a.doi, doiUrl: doiUrl(a.doi), note: 'DOI 站內解析：/doi/{DOI} → 文章頁；DOI 不變，落地網址由這份對照維護' });
    if (a.legacyDoiUrl && !(a.legacyUrls ?? []).includes(a.legacyDoiUrl)) out.push({ from: a.legacyDoiUrl, fromPath: legacyPathOf(a.legacyDoiUrl), to: pathOf(a), toUrl: absUrl(pathOf(a)), status: 301, kind: 'legacy', itemId: a.id, pattern: isLegacyPattern(a.legacyDoiUrl), note: 'DOI 目前登記的落地網址（舊站）→ 新文章頁' });
  }
  return out;
}

/**
 * 伺服器對照檔與 legacy-map 用的轉址清單（純由 redirects.json 推導）：
 * 只取舊網址 → 新網址的 301（kind migration／legacy，第七輪加 moved：新站內部換型別搬家），排除 pattern（{id} 佔位）、非現行官網網域、根目錄 "/"、
 * 轉到自己；同一正規化 key 有多個不同目的地 ⇒ 移轉清單優先，否則列為 ambiguous 不輸出（避免把舊總覽頁導到任一子頁）。
 * 不含 superseded（失效版頁面保留存取）與 family-latest（新站內部 302，由部署設定另處理）。
 */
export function serverRedirects(redirects) {
  const groups = new Map();
  for (const r of redirects) {
    if (r.status !== 301 || !['migration', 'legacy', 'moved', 'doi'].includes(r.kind) || r.pattern) continue;
    const src = r.kind === 'migration' ? r.oldUrl ?? r.from : r.from;
    if (!isLegacyHost(src)) continue;
    const from = r.fromPath ?? legacyPathOf(r.from);
    const key = legacyKey(from);
    if (key === '/' || key === legacyKey(r.to)) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...r, from, key });
  }
  const entries = [], ambiguous = [];
  for (const [key, rs] of groups) {
    const mig = rs.filter((r) => r.kind === 'migration');
    const pool = mig.length ? mig : rs;
    const tos = [...new Set(pool.map((r) => r.to))];
    if (tos.length > 1) { ambiguous.push({ key, from: pool[0].from, candidates: tos, itemIds: [...new Set(pool.map((r) => r.itemId))] }); continue; }
    const r = pool[0];
    entries.push({ key, from: r.from, to: r.to, status: 301, kind: r.kind, itemId: r.itemId, verified: r.kind === 'migration' ? !!r.verified : null, listId: r.listId ?? null });
  }
  entries.sort((a, b) => a.key.localeCompare(b.key));
  ambiguous.sort((a, b) => a.key.localeCompare(b.key));
  return { entries, ambiguous };
}

const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const xmlEscape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const splitQuery = (from) => { const i = from.indexOf('?'); return i < 0 ? [from, ''] : [from.slice(0, i), from.slice(i + 1)]; };
function serverHeader(site, entries, ambiguous, comment, extra = []) {
  const unverified = entries.filter((e) => e.verified === false).length;
  return [
    `${comment} 舊網址 → 新網址 301 對照（由 v1/redirects.json 自動產生，請勿手改；ARCHITECTURE 13.1）`,
    `${comment} 產生日：${site.today}；${entries.length} 筆（其中移轉清單未核對 verified:false ${unverified} 筆，上線前請權責單位確認）`,
    `${comment} 不含：{id} 佔位的 URL 模式、失效版文件頁（原頁保留）、版本族穩定網址（302）；同一舊網址對到多個新頁者 ${ambiguous.length} 筆不輸出`,
    `${comment} 目標路徑不含 basePath（正式站部署於網域根）；比對不分大小寫`,
    ...extra.map((x) => `${comment} ${x}`),
  ];
}

/** Nginx：map $request_uri → 新網址（引號包住，避免 # 被當成註解） */
export function toNginxMap(site, { entries, ambiguous }, gone = []) {
  const lines = serverHeader(site, entries, ambiguous, '#', [
    '用法（http 區塊）：map $request_uri $cdc_new_uri { default ""; include /etc/nginx/redirects/nginx.map; }',
    '        （server 區塊）：if ($cdc_new_uri = "410") { return 410; } if ($cdc_new_uri) { return 301 $cdc_new_uri; }',
    `值為 "410" 者＝已移除、不轉址（移轉清單 status: dropped），共 ${(gone ?? []).filter((g) => !g.pattern).length} 筆`,
  ]);
  const nginxRe = (from) => { const [p, q] = splitQuery(from); return q ? `^${reEscape(p)}/?\\?${reEscape(q)}(?:&.*)?$` : `^${reEscape(p.replace(/\/+$/, ''))}/?(?:\\?.*)?$`; };
  for (const e of entries) lines.push(`"~*${nginxRe(e.from)}" "${e.to}";${e.verified === false ? ' # unverified' : ''}`);
  for (const g of (gone ?? []).filter((x) => !x.pattern)) lines.push(`"~*${nginxRe(g.from)}" "410"; # gone: ${g.oldTitle ?? g.migrationKey}`);
  return `${lines.join('\n')}\n`;
}

/** IIS URL Rewrite：rewriteMap（key＝REQUEST_URI，含 query）＋一條套用規則；貼進 web.config 的 <system.webServer> */
export function toIisRewriteMap(site, { entries, ambiguous }, gone = []) {
  const head = serverHeader(site, entries, ambiguous, '', ['用法：把 <rewrite> 內容併入 web.config 的 <system.webServer>；rewriteMap 比對 {REQUEST_URI}（含 query）。', `value 為 410 者＝已移除、回 410 不轉址，共 ${(gone ?? []).filter((g) => !g.pattern).length} 筆`]);
  const adds = [];
  for (const e of entries) {
    const keys = new Set([e.from]);
    const [p, q] = splitQuery(e.from);
    keys.add(`${p.endsWith('/') ? p.replace(/\/+$/, '') : `${p}/`}${q ? `?${q}` : ''}`);
    for (const k of keys) if (k && k !== '/') adds.push(`      <add key="${xmlEscape(k)}" value="${xmlEscape(e.to)}" />${e.verified === false ? ' <!-- unverified -->' : ''}`);
  }
  for (const g of (gone ?? []).filter((x) => !x.pattern)) adds.push(`      <add key="${xmlEscape(g.from)}" value="410" /> <!-- gone: ${xmlEscape(g.oldTitle ?? g.migrationKey)} -->`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<!--\n${head.map((l) => `  ${l.trim()}`).join('\n')}\n-->`,
    '<rewrite>',
    '  <rewriteMaps>',
    '    <rewriteMap name="CdcLegacyRedirects" defaultValue="" ignoreCase="true">',
    ...adds,
    '    </rewriteMap>',
    '  </rewriteMaps>',
    '  <rules>',
    '    <rule name="CdcLegacyGone" stopProcessing="true">',
    '      <match url=".*" />',
    '      <conditions><add input="{CdcLegacyRedirects:{REQUEST_URI}}" pattern="^410$" /></conditions>',
    '      <action type="CustomResponse" statusCode="410" statusReason="Gone" statusDescription="此內容已移除" />',
    '    </rule>',
    '    <rule name="CdcLegacyRedirect" stopProcessing="true">',
    '      <match url=".*" />',
    '      <conditions><add input="{CdcLegacyRedirects:{REQUEST_URI}}" pattern="(.+)" /></conditions>',
    '      <action type="Redirect" url="{C:1}" redirectType="Permanent" appendQueryString="false" />',
    '    </rule>',
    '  </rules>',
    '</rewrite>',
    '',
  ].join('\n');
}

/** Netlify／Cloudflare Pages _redirects：`from to 301`；含 query 的舊網址以 Netlify 參數比對語法（Cloudflare 不支援 query 比對，會比對路徑） */
export function toRedirectsFile(site, { entries, ambiguous }, gone = []) {
  const lines = serverHeader(site, entries, ambiguous, '#');
  for (const e of entries) {
    const [p, q] = splitQuery(e.from);
    const params = q ? ` ${q.split('&').filter(Boolean).join(' ')}` : '';
    lines.push(`${p}${params}  ${e.to}  301`);
  }
  for (const g of (gone ?? []).filter((x) => !x.pattern)) lines.push(`${splitQuery(g.from)[0]}  /410.html  410  # gone: ${g.oldTitle ?? g.migrationKey}`);
  return `${lines.join('\n')}\n`;
}

/** v1/legacy-map.json：{ "<正規化舊網址>": "<新路徑>" }＋patterns（{id} 佔位，只供說明，不可自動轉址）＋gone（不移轉，建議 410） */
export function buildLegacyMap(site, redirects, server = serverRedirects(redirects)) {
  const map = {};
  for (const e of server.entries) map[e.key] = e.to;
  const patterns = redirects.filter((r) => r.pattern && (r.kind === 'migration' || r.kind === 'legacy'))
    .map((r) => ({ pattern: legacyKey(r.fromPath ?? r.from), from: r.fromPath ?? legacyPathOf(r.from), to: r.to, kind: r.kind, itemId: r.itemId, listId: r.listId ?? null, key: r.key ?? null, oldTitle: r.oldTitle ?? null }))
    .filter((x, i, a) => a.findIndex((y) => y.pattern === x.pattern && y.to === x.to) === i);
  return { map, patterns, gone: goneEntries(site), ambiguous: server.ambiguous };
}

/** v1/migration/index.json 的一列 */
export function migrationSummary(l) {
  return {
    id: l.id, slug: l.slug, title: l.title, scope: l.scope, disease: l.disease ?? null, diseaseName: l.diseaseName ?? null, legalCategory: l.legalCategory ?? null,
    hasPage: l.hasPage ?? null, pagePath: l.pagePath ?? null, derived: !!l.derived, curated: !!l.curated, status: l.status, site: l.site ?? 'zh-TW',
    owner: l.owner, ownerName: l.ownerName, reviewedAt: l.reviewedAt ?? null, showLegacyUntil: l.showLegacyUntil ?? null, show: l.show,
    stats: l.stats, derivedItems: l.derivedItems ?? 0, curatedItems: l.curatedItems ?? l.items.length, todoId: l.todoId ?? null,
    url: absUrl(l.apiPath ?? `/v1/migration/${l.slug}.json`), path: l.apiPath ?? `/v1/migration/${l.slug}.json`,
  };
}
/** v1/migration/{slug}.json 的 data：清單欄位＋逐筆（去掉建置期欄位以外原樣保留） */
export function migrationDetail(l) {
  const items = l.items.map(({ listId, show, ...it }) => it);
  return {
    ...migrationSummary(l), legacyRoot: l.legacyRoot ?? null, sourceNote: l.sourceNote ?? null, summary: l.summary ?? null, file: l.file ?? null,
    extends: l.extends ?? null, templateId: l.templateId ?? null, items,
  };
}

/** 不移轉（status: dropped）的舊頁 → 建議回 410（內容已移除，不轉址）；{id} 佔位者 pattern:true 不進伺服器檔 */
export function goneEntries(site) {
  const gone = [];
  for (const list of site.migration?.lists ?? []) for (const it of list.items) {
    if (it.status !== 'dropped' || !it.fromPath) continue;
    gone.push({ key: legacyKey(it.fromPath), from: it.fromPath, pattern: !!it.pattern, listId: list.id, migrationKey: it.key, oldTitle: it.oldTitle, note: it.note ?? null, status: 410 });
  }
  return gone;
}

/**
 * 第七十八輪：短網址解析結果（快取在 site.shortlinkState）。legacy 碼沒有 contentId 時，用與伺服器對照檔同一份 legacy-map 把舊目標
 * 直接換成新路徑（一跳到位，不經過舊網址再 301 一次）；移轉清單標 dropped 的舊目標視為失效。
 */
export function shortlinkState(site) {
  const full = site.fullSite ?? site;
  if (full.shortlinkState) return full.shortlinkState;
  return resolveShortlinks(full, { lookup: legacyLookup(full) });
}
/**
 * 舊網址 → { to, itemId, listId }（與伺服器對照檔、v1/legacy-map.json 同一份規則）；移轉清單標 dropped ⇒ { gone: true }；對不到或不是現行官網網址 ⇒ null。
 * 短網址解析與 scripts/import-shortlinks.mjs 共用。
 */
export function legacyLookup(site) {
  const full = site.fullSite ?? site;
  const server = serverRedirects(buildRedirects(publicView(full)));
  const byKey = new Map(server.entries.map((e) => [e.key, e]));
  const gone = new Set(goneEntries(full).filter((g) => !g.pattern).map((g) => g.key));
  return (oldUrl) => {
    if (!isLegacyHost(oldUrl)) return null;
    const key = legacyKey(oldUrl);
    if (gone.has(key)) return { gone: true };
    const e = byKey.get(key);
    return e ? { to: e.to, itemId: e.itemId ?? null, listId: e.listId ?? null } : null;
  };
}
/** build.mjs 在 applyGovernance 之後呼叫：解析一次、快取，並把目標失效／對不到的待辦併進治理待辦（不擋建置） */
export function applyShortlinks(site) {
  const st = shortlinkState(site);
  site.shortlinkState = st;
  const todos = shortlinkTodos(st, site);
  if (todos.length) addLateTodos(site, todos);
  return st;
}

export function emitApi(fullSite, write) {
  const site = publicView(fullSite);
  const now = nowOf(site);
  const c = site.collections;
  const manifest = [];
  const put = (file, data, extra, top, description) => {
    write(file, wrap(site, data, extra, top));
    manifest.push({ path: `/${file}`, url: absUrl(`/${file}`), description: description ?? '', count: Array.isArray(data) ? data.length : null });
  };
  const published = (arr) => (arr ?? []).filter((i) => isPublic(i, now, { archived: true }));

  // 疾病：主檔 + 疾病頁
  const pageById = new Map(c.diseases.map((p) => [p.id, p]));
  const related = new Map(); // disease id → { faq, news, documents, vaccines, datasets, clarifications, media, labtests, services, publications, topics }
  const RELATED_KEY = { faq: 'faq', news: 'news', letter: 'news', document: 'documents', vaccine: 'vaccines', dataset: 'datasets', clarification: 'clarifications', media: 'media', labtest: 'labtests', service: 'services', publication: 'publications', topic: 'topics' };
  for (const item of site.all) {
    if (!isPublic(item, now) || item.gov.superseded) continue;
    for (const d of diseasesOf(item)) {
      if (!related.has(d)) related.set(d, { faq: [], news: [], documents: [], vaccines: [], datasets: [], clarifications: [], media: [], labtests: [], services: [], publications: [], topics: [] });
      const key = RELATED_KEY[item.type];
      if (key) related.get(d)[key].push(brief(item));
    }
  }
  put('v1/diseases.json', site.master.diseases.map((d) => {
    const p = pageById.get(d.id);
    return { ...d, page: p && isPublic(p, now) ? absUrl(pathOf(p)) : null, path: p ? pathOf(p) : null, api: p ? absUrl(`/v1/diseases/${p.slug}.json`) : null, governance: p ? govSummary(p) : null };
  }), {}, {}, '傳染病主檔（含疾病頁連結與治理摘要）');
  for (const d of c.diseases) {
    put(`v1/diseases/${d.slug}.json`, { ...strip(d), master: site.diseaseMasterById.get(d.id) ?? null, related: related.get(d.id) ?? null }, {}, {}, `疾病頁：${d.title}`);
  }
  put('v1/vaccines.json', published(c.vaccines).map(strip), {}, {}, '疫苗頁');
  // 第四十八輪（issue #95）：疫苗主檔（含還沒有疫苗頁的帶狀疱疹、卡介苗…）。答案引擎要認得「皮蛇疫苗」才能說「本站尚無這支疫苗的專頁」，
  // 而不是把它當成沒有疫苗名的問句、答成同一疾病的水痘疫苗；建置期評估（engineFromSite）本來就用主檔，前端補上同一份才一致
  put('v1/vaccine-master.json', (site.master.vaccines ?? []).map((v) => ({ id: v.id, slug: v.slug, name: v.name, nameEn: v.nameEn, aliases: v.aliases ?? [], diseases: v.diseases ?? [], hasPage: !!v.hasPage })), {}, {}, '疫苗主檔');
  // 疫苗接種時程表（主檔；時程地圖與答案引擎的年齡查詢用）
  put('v1/immunization-schedule.json', site.master.immunizationSchedule ?? [], {}, {}, '疫苗接種時程表');
  // 第三十六輪：同一份主檔的 CSV（Excel 直接開；與地圖頁「下載 CSV」按鈕同函式、同欄位）。
  // 放在 /vaccines/schedule.csv（與 .md 機讀版同處）而不是 v1/：v1 下一律是 JSON 外殼（meta.etag／lastModified）且每個檔都要在 OpenAPI 描述，CSV 不適用那套契約。
  write('vaccines/schedule.csv', scheduleCsv(site.master.immunizationSchedule ?? [], (id) => site.master.vaccines.find((m) => m.id === id)?.name ?? id, (k) => STRINGS['zh-TW'][k] ?? k));
  put('v1/faq.json', published(c.faq).map(strip), {}, {}, 'Q&A');
  put('v1/news.json', [...published(c.news)].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id)).slice(0, 200).map(strip), {}, {}, '新聞稿／通函（近 200 則，含自動加註）');
  // 第八十六輪（INT-05）：致醫界通函推播清單（LINE 疾管家用）。近 30 則、新到舊；push 為承辦人寫的短版或自動截短（pushSource 區分）
  put('v1/letters-push.json', [...published(c.news)].filter((n) => n.newsType === 'letter').sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id)).slice(0, 30)
    .map((n) => ({ id: n.id, letterNo: n.letterNo ?? null, title: n.title, publishedAt: n.publishedAt, effectiveAt: n.effectiveAt ?? null, diseases: n.diseases ?? [], owner: n.owner, url: absUrl(pathOf(n)), push: letterPush(n) })),
  {}, {}, '致醫界通函推播清單（近 30 則；push.title ≤ 40 字、push.body ≤ 200 字，pushSource：editor／auto）');
  // 第八十八輪（FE-31、FE-36）：院所名單。清單一支、每份名單一支（含全部列），CSV 與後台上傳同格式（下載、改、再上傳）
  const facs = published(c.facilities).sort((a, b) => a.id.localeCompare(b.id));
  put('v1/facilities.json', facs.map((f) => ({ id: f.id, slug: f.slug, kind: f.kind, kindLabel: FACILITY_KINDS[f.kind] ?? f.kind, title: f.title, owner: f.owner, dataDate: f.dataDate, count: f.rows.length, verification: f.verification?.status ?? null, url: absUrl(pathOf(f)), api: absUrl(`/v1/facilities/${f.slug}.json`), csv: absUrl(`/facilities/${f.slug}.csv`) })), {}, {}, '院所名單目錄（旅遊醫學門診、愛滋指定醫事機構等；每份名單另有完整 JSON 與 CSV）');
  for (const f of facs) {
    put(`v1/facilities/${f.slug}.json`, { ...strip(f), kindLabel: FACILITY_KINDS[f.kind] ?? f.kind, csv: absUrl(`/facilities/${f.slug}.csv`) }, {}, {}, `院所名單：${f.title}`);
    write(`facilities/${f.slug}.csv`, facilityCsv(f));
  }
  // 第八十九輪（FE-35、FE-37）：定期報告與公開揭露。目錄一支（含最新一期）、每個系列一支（全部期別，新到舊）
  const reps = published(c.reports).sort((a, b) => a.id.localeCompare(b.id));
  put('v1/reports.json', reps.map((r) => ({ id: r.id, slug: r.slug, kind: r.kind, kindLabel: REPORT_KINDS[r.kind] ?? r.kind, title: r.title, owner: r.owner, frequency: r.frequency, frequencyLabel: FREQUENCIES[r.frequency] ?? r.frequency, seriesState: r.seriesState ?? 'active', count: r.issues.length, latest: latestIssue(r), url: absUrl(pathOf(r)), api: absUrl(`/v1/reports/${r.slug}.json`), feed: absUrl(`/feeds/reports/${r.slug}.xml`) })), {}, {}, '定期報告與公開揭露目錄（腸病毒疫情週報、疫情監測速訊、捐款徵信、基金出國計畫執行情形等；latest 為最新一期）');
  for (const r of reps) put(`v1/reports/${r.slug}.json`, { ...strip(r), issues: sortIssues(r.issues), kindLabel: REPORT_KINDS[r.kind] ?? r.kind, feed: absUrl(`/feeds/reports/${r.slug}.xml`) }, {}, {}, `定期報告：${r.title}`);
  put('v1/documents.json', [...published(c.documents)].sort((a, b) => (a.family ?? '').localeCompare(b.family ?? '') || (a.effectiveAt ?? '').localeCompare(b.effectiveAt ?? '')).map(strip), {}, { families: site.gov.families }, '文件全部版本（isCurrent、supersedes、supersededBy）；families 為版本鏈');
  put('v1/clarifications.json', published(c.clarifications).map(strip), {}, {}, '謠言澄清');

  // 態勢層
  const sit = site.situation ?? {};
  put('v1/situation.json', {
    // 第一百輪（#219、#221）：classification 一律輸出算過的結果（未核定就沒有 approvedBy）；version＝本次發行的版本 id（同 RSS guid），history 每筆也帶版本
    ...noFile(sit), classification: sitClassApi(sit), version: sitVersion(sit),
    history: (sit.history ?? []).map((h) => ({ publishedAt: h.publishedAt, dataDate: h.dataDate, version: sitVersion(h).id, items: (h.items ?? []).map((it) => ({ disease: it.disease, status: it.status })) })),
    // 第四十輪（#73）：外語的 metricValue（數字＋單位樣板）與 basis（譯文或通用說明，basisGeneric 標示）在這裡算好放進 i18n[lang]，
    // 答案頁等前端只要讀 i18n[LANG]，不必各自實作單位樣板，也不會退回中文正本
    items: (sit.items ?? []).map((it) => ({ ...it, i18n: sitI18n(it), diseaseName: site.diseaseMasterById.get(it.disease)?.name, slug: site.diseaseMasterById.get(it.disease)?.slug, page: pageById.has(it.disease) ? absUrl(pathOf(pageById.get(it.disease))) : null })),
    governance: site.gov.situation,
  }, { lastModified: sit.publishedAt ?? site.today }, {}, '疫情態勢層（四級狀態；classification 標明是否經疫情中心核定，version 為發行版本 id）');
  const snap = (s) => s ?? { meta: { mode: 'missing' }, data: [] };
  const ta = snap(site.snapshots?.travelAlerts), cl = snap(site.snapshots?.countryLevels);
  put('v1/travel-alerts.json', ta.data ?? [], { provenance: ta.meta, lastModified: ta.meta?.fetchedAt?.slice?.(0, 10) ?? site.today }, {}, '國際旅遊疫情建議（快照或每日抓取）');
  put('v1/country-levels.json', cl.data ?? [], { provenance: cl.meta, lastModified: cl.meta?.fetchedAt?.slice?.(0, 10) ?? site.today }, {}, '各國疫情等級');
  // ARCHITECTURE 12.1：事件流（近 400 天，kind＝new／raised／lowered／lifted／renewed）與全球背景提醒
  const ce = snap(site.snapshots?.countryEvents);
  // 第九十一輪（INT-08）：等級表的開放資料 CSV（現行建議一列一項＋近 400 天變化事件）。放在 /travel/ 底下而不是 v1/：理由同 vaccines/schedule.csv
  write('travel/levels.csv', levelsCsv(levelRows(cl, site.master.countries)));
  write('travel/level-changes.csv', eventsCsv(ce));
  put('v1/country-changes.json', ce.data ?? [], { provenance: ce.meta, changeSummary30: cl.meta?.changeSummary30 ?? null, lastModified: ce.meta?.fetchedAt?.slice?.(0, 10) ?? site.today }, {}, '旅遊疫情建議變化事件（新增、調升、調降、解除、重發；依日期降冪）');
  put('v1/country-background.json', cl.meta?.background ?? [], { backgroundRule: cl.meta?.backgroundRule ?? null, provenance: { mode: cl.meta?.mode ?? 'missing', fetchedAt: cl.meta?.fetchedAt ?? null, dataDate: cl.meta?.dataDate ?? null, sourceUrl: cl.meta?.sourceUrl ?? null }, lastModified: cl.meta?.fetchedAt?.slice?.(0, 10) ?? site.today }, {}, '全球背景提醒（同一疾病同一等級涵蓋 ≥ 50% 國家者，不逐國列出）');
  // 第九十八輪（#203／#204）：meta 加目錄同步狀態與授權範圍說明
  const datasetsMeta = {
    licenseNote: 'meta.license 是本回應（中繼資料）的授權；各資料集本身的授權以 data[].license 為準。governance.licenseStatus 為 pending 者授權待權責單位確認，暫不建議再利用。',
    catalogSync: catalogSyncStatus(site.snapshots?.ckan),
  };
  put('v1/datasets.json', published(c.datasets).map(strip), datasetsMeta, {}, '資料目錄（CKAN 快照＋治理欄位）');
  // 第八十輪：疫苗地圖院所＋庫存（唯讀切片，正本在 vaxmap；docs/map-integration.md §2）。summary 一份、每縣市一檔（精簡 JSON，只給程式讀）。
  // 快照不存在 ⇒ summary.state＝missing、count 0、不輸出縣市檔，疫苗頁元件只留地圖按鈕。
  if (site.counties?.length) {
    const vs = buildSiteOutputs(site.snapshots?.vaccineSites, { counties: site.counties, now, maxAgeHours: site.config?.vaxmapMaxAgeHours ?? 36 });
    const vsMeta = { provenance: { mode: vs.summary.mode, fetchedAt: vs.summary.fetchedAt, dataDate: vs.summary.generatedAt, sourceUrl: vs.summary.sourceUrl, source: vs.summary.source, owner: 'unit.acute-infectious' }, lastModified: vs.summary.generatedAt ? taipeiDate(vs.summary.generatedAt) : site.today };
    put('v1/vaccine-sites/summary.json', vs.summary, vsMeta, {}, '疫苗地圖接種點摘要：資料時間、各縣市提供／有庫存院所數（每日兩次快照；超過 maxAgeHours 不應顯示庫存）');
    for (const [code, data] of Object.entries(vs.files)) {
      const file = `v1/vaccine-sites/${code}.json`;
      write(file, wrap(site, data, { ...vsMeta, count: data.count }, {}, { indent: 0 }));
      manifest.push({ path: `/${file}`, url: absUrl(`/${file}`), description: `疫苗地圖接種點：${data.name}（院所、看診時段、有／無庫存）`, count: data.count });
    }
  }
  put('v1/glossary.json', site.master.glossary ?? [], { lastModified: site.today }, {}, '七語詞彙主檔');
  put('v1/units.json', site.master.units ?? [], { lastModified: site.today }, {}, '權責單位');
  put('v1/countries.json', site.master.countries ?? [], { lastModified: site.today }, {}, '國家主檔');
  // ── 第二輪：影音、專區、申請服務、出版品、檢驗、研究、公告、通報時限、宣導檔期 ──
  const byPubDesc = (a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') || a.id.localeCompare(b.id);
  put('v1/media.json', [...published(c.media)].sort(byPubDesc).map(strip), {}, {}, '影音宣導素材（含逐字稿、章節、依據正本與是否過時）');
  put('v1/topics.json', [...published(c.topics)].sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99) || a.id.localeCompare(b.id)).map(strip), {}, {}, '專區／專題（ended＝已結束；links 含外部連結檢查狀態）');
  put('v1/pages.json', [...published(c.pages)].sort((a, b) => a.id.localeCompare(b.id)).map(strip), {}, {}, '政策／機關頁（第四十四輪：含首長簡介 profile，供後台「同事修改這頁」載入現行版）');
  put('v1/services.json', [...published(c.services)].sort((a, b) => a.id.localeCompare(b.id)).map(strip), {}, {}, '申請／服務（步驟、應備文件、處理天數、表單）');
  // 第四十九輪：答案引擎專用的精簡副本（v1/answer/*.json）。完整的 v1/services.json 等是給外部系統的 API，含七語譯文；
  // 第四十九輪替服務、影音、資料集補了機器翻譯後，整份 gzip 多了約 25 KB，而答案頁其實不讀這些譯文（引擎只用中文欄位組句、
  // 譯文只在各自頁面顯示）。所以另出一份去掉 i18n／languages 的副本給答案頁下載；公開 API 契約不變。清單見 deps-manifest.js。
  const forAnswer = (arr) => arr.map((x) => { const { i18n: _i, languages: _l, ...rest } = x; return rest; });
  // 第九十八輪：答案引擎用不到 DCAT 欄位與 dataFreshness／licenseStatus（引擎讀 lastUpdated、license、formats），答案頁資料預算很緊（en 455/460 KB），這裡拿掉
  const forAnswerDataset = (x) => {
    const r = forAnswer([x])[0];
    // 第一百輪（#241）：統計答案要標「下載」只能用驗證過的檔案網址（downloadURL），介紹頁不算；所以只留 downloads[]（通常是空的），resources 整個拿掉（引擎從沒讀過）。
    //   新鮮度只帶 expectedBy（最晚應更新日），引擎以當天日期判斷逾期——建置後隔幾週才看，也不會一直顯示建置當天的「未逾期」
    const downloads = (r.resources ?? []).filter((d) => d.downloadURL).map((d) => ({ format: d.format, url: d.downloadURL }));
    delete r.resources;
    if (downloads.length) r.downloads = downloads;
    if (r.governance) { const { dataFreshness: f, licenseStatus: _s, ...g } = r.governance; r.governance = g; if (f?.expectedBy) r.expectedBy = f.expectedBy; }
    return r;
  };
  put('v1/answer/datasets.json', published(c.datasets).map(strip).map(forAnswerDataset), {}, {}, '答案引擎用：資料集（不含譯文；完整版見 datasets.json）');
  put('v1/answer/media.json', forAnswer([...published(c.media)].sort(byPubDesc).map(strip)), {}, {}, '答案引擎用：影音（不含譯文；完整版見 media.json）');
  // 第一百輪（ARCHITECTURE 101.3）：答案頁只用到 data.js 對 services 取的九個欄位（loadEngine 的 services: …map），
  // 以前整筆服務（introMarkdown、faq、verification…）都下載後再丟掉；只留這九欄，en 答案頁資料少約 15 KB（gzip），
  // 讓本輪補內容（#223 備援流程）不必再放寬 ASK_DATA_BUDGET_KB。欄位清單與 data.js 的對應由 tests/round100-situation.test.mjs 檢查。
  put('v1/answer/services.json', [...published(c.services)].sort((a, b) => a.id.localeCompare(b.id)).map((x) => Object.fromEntries(SERVICE_ANSWER_FIELDS.filter((k) => x[k] !== undefined).map((k) => [k, x[k]]))), {}, {}, '答案引擎用：申請服務（只含引擎用到的欄位；完整版見 services.json）');
  // 第五十輪：補譯後 FAQ、疫苗、澄清也帶了大量機器譯文。FAQ 與疫苗在 data.js 只取引擎欄位，整份去掉譯文；
  // 澄清的譯文引擎真的會用（謠言查證分支顯示外語澄清），所以只留「已審閱」語言的譯文——澄清是一級內容，機器初稿不得顯示（i18n.md §8）。
  const reviewedOnly = (x) => {
    if (!x.i18n) return x;
    const i18n = Object.fromEntries(Object.entries(x.i18n).filter(([l]) => x.languages?.[l]?.status === 'reviewed'));
    const { i18n: _i, ...rest } = x;
    return Object.keys(i18n).length ? { ...rest, i18n } : rest;
  };
  put('v1/answer/faq.json', forAnswer(published(c.faq).map(strip)), {}, {}, '答案引擎用：Q&A（不含譯文；完整版見 faq.json）');
  put('v1/answer/vaccines.json', forAnswer(published(c.vaccines).map(strip)), {}, {}, '答案引擎用：疫苗頁（不含譯文；完整版見 vaccines.json）');
  put('v1/answer/clarifications.json', published(c.clarifications).map(strip).map(reviewedOnly), {}, {}, '答案引擎用：謠言澄清（只含已審閱語言的譯文；完整版見 clarifications.json）');
  const pubs = [...published(c.publications)].sort((a, b) => (a.series ?? '').localeCompare(b.series ?? '') || String(b.volume ?? '').localeCompare(String(a.volume ?? ''), undefined, { numeric: true }) || String(b.issue ?? '').localeCompare(String(a.issue ?? ''), undefined, { numeric: true }) || byPubDesc(a, b));
  const seriesMap = new Map();
  for (const p of pubs) {
    const k = p.series ?? '其他';
    if (!seriesMap.has(k)) seriesMap.set(k, { series: k, seriesEn: p.seriesEn ?? null, pubType: p.pubType ?? null, issn: p.issn ?? null, count: 0, latest: null, items: [] });
    const g = seriesMap.get(k);
    g.count++; g.items.push(p.id);
    if (!g.latest || (p.publishedAt ?? '') > (site.byId.get(g.latest)?.publishedAt ?? '')) g.latest = p.id;
  }
  put('v1/publications.json', pubs.map(strip), {}, { series: [...seriesMap.values()] }, '出版品（書目完整；series 為系列分組）');
  // 第二十九輪（ARCHITECTURE 34）：疫情報導文章（全文 sections、作者單位、頁碼、引用格式）；依卷期倒序、篇次正序
  const issueOf = (a) => site.byId.get(a.issueId);
  const arts = [...published(c.articles)].sort((a, b) => String(issueOf(b)?.publishedAt ?? '').localeCompare(String(issueOf(a)?.publishedAt ?? '')) || (a.articleNo ?? 0) - (b.articleNo ?? 0));
  const cats = site.master.bulletinCategories;
  put('v1/articles.json', arts.map((a) => ({ ...strip(a), issue: issueOf(a) ? { id: a.issueId, volume: issueOf(a).volume ?? null, issue: issueOf(a).issue ?? null, publishedAt: issueOf(a).publishedAt ?? null, pdfUrl: issueOf(a).pdfUrl ?? null } : null, category: a.articleType ? { key: a.articleType, label: categoryLabel(cats, a.articleType), labelEn: categoryLabel(cats, a.articleType, 'en') } : null, affiliations: authorNotes(a).affiliations, doiUrl: a.doi ? doiUrl(a.doi) : null, citation: citationOf(a, issueOf(a)), citationEn: citationEnOf(a, issueOf(a)) })), {}, {}, '疫情報導文章（全文 sections、作者與單位註記、頁碼、圖表說明、DOI、分類、引用格式；issue 為所屬卷期）');
  put('v1/bulletin-categories.json', (cats ?? []).map((c) => ({ ...c, count: arts.filter((a) => a.articleType === c.key).length })), {}, {}, '疫情報導分類主檔（官網左側分類；count 為已上架全文篇數）');
  put('v1/doi.json', arts.filter((a) => a.doi).map((a) => ({ doi: a.doi, doiUrl: doiUrl(a.doi), path: pathOf(a), url: absUrl(pathOf(a)), resolver: doiPath(a.doi), legacyDoiUrl: a.legacyDoiUrl ?? null, id: a.id, title: a.title })), {}, {}, 'DOI → 文章頁對照（給登錄機構批次更新落地網址、給 /doi/{DOI} 轉址）');
  put('v1/labtests.json', [...published(c.labtests)].sort((a, b) => a.id.localeCompare(b.id)).map((l) => ({ ...strip(l), master: noFile(site.diseaseMasterById.get(l.disease)) ?? null })), {}, {}, '檢驗項目（疾病 × 檢體 × 容器 × 保存運送 × 時限；含與通報時限一致性）');
  put('v1/research.json', [...published(c.research)].sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.id.localeCompare(b.id)).map(strip), {}, {}, '研究計畫（年度、狀態、成果報告、資料集）');
  const notices = published(c.news).filter((n) => NOTICE_TYPES.has(n.newsType))
    .sort((a, b) => (a.gov.closed - b.gov.closed) || (a.gov.closed ? (b.deadlineAt ?? '').localeCompare(a.deadlineAt ?? '') : (a.deadlineAt ?? '9999').localeCompare(b.deadlineAt ?? '9999')) || byPubDesc(a, b))
    .map((n) => ({ ...strip(n), closed: !!n.gov.closed, closingSoon: !!n.gov.closingSoon, daysToDeadline: n.gov.daysToDeadline ?? null }));
  put('v1/notices.json', notices, { open: notices.filter((n) => !n.closed).length, closed: notices.filter((n) => n.closed).length }, {}, '機關公告：其他訊息（closed＝已截止；進行中依截止日排序）；人才招募見 jobs.json、採購公告見 tenders.json');
  // 第七輪（ARCHITECTURE 15.1）：人才招募、採購公告（stage 由治理引擎推導）
  const JOB_TAB_ORDER = Object.keys(JOB_TAB_LABELS);
  const jobs = published(c.jobs)
    .sort((a, b) => JOB_TAB_ORDER.indexOf(a.gov.jobTab) - JOB_TAB_ORDER.indexOf(b.gov.jobTab) || (a.gov.jobTab === 'open' || a.gov.jobTab === 'upcoming' ? (a.deadlineAt ?? '').localeCompare(b.deadlineAt ?? '') : byPubDesc(a, b)) || a.id.localeCompare(b.id))
    .map((j) => ({ ...strip(j), stage: j.gov.jobStage, stageLabel: j.gov.jobStageLabel, tab: j.gov.jobTab, tabLabel: j.gov.jobTabLabel, archivedStage: j.gov.archivedStage,
      hiringUnitName: site.unitById.get(j.hiringUnit)?.name ?? j.hiringUnit, applyHref: j.gov.applyHref, applyOnSite: j.gov.applyOnSite, daysToDeadline: j.gov.daysToDeadline, closingSoon: j.gov.closingSoon,
      resultUrl: j.result ? absUrl(`${pathOf(j)}#result`) : null, timeline: j.gov.timeline }));
  // 備取有效期已過者不輸出（與頁面一致）
  for (const j of jobs) if (j.result?.waitlist) j.result = { ...j.result, waitlist: j.result.waitlist.filter((w) => !w.validUntil || String(w.validUntil) >= String(site.today)) };
  put('v1/jobs.json', jobs, { stageLabels: JOB_STAGE_LABELS, tabLabels: JOB_TAB_LABELS, byStage: site.gov.jobs?.byStage ?? {}, byTab: site.gov.jobs?.byTab ?? {}, owner: 'unit.personnel',
    privacy: '甄選結果（result）只公布序號與報名編號，不公布姓名（第三十輪起連遮罩姓名都不公布，建置時個資閘門檢查，有姓名欄即建置失敗）；result.unpublishAt（下架日）起名單不再輸出（result 只剩 publishedAt／unpublishAt／refNo）；result.externalUrl＝名單在人事系統，本站不存名單。result 與 waitlistUpdates 不進 AI 答案索引。' }, {},
    '人才招募職缺（stage：upcoming／open／closed／screening／result／filled／cancelled；tab：open／upcoming／review／result／history）');
  const TENDER_TAB_ORDER = Object.keys(TENDER_TAB_LABELS);
  const tenders = published(c.tenders)
    .sort((a, b) => TENDER_TAB_ORDER.indexOf(a.gov.tenderTab) - TENDER_TAB_ORDER.indexOf(b.gov.tenderTab) || (a.gov.tenderStage === 'open' ? (a.deadlineAt ?? '').localeCompare(b.deadlineAt ?? '') : (b.deadlineAt ?? '').localeCompare(a.deadlineAt ?? '')) || a.id.localeCompare(b.id))
    .map((x) => ({ ...strip(x), stage: x.gov.tenderStage, stageLabel: x.gov.tenderStageLabel, tab: x.gov.tenderTab, tabLabel: x.gov.tenderTabLabel,
      requestingUnitName: site.unitById.get(x.requestingUnit)?.name ?? x.requestingUnit, daysToDeadline: x.gov.daysToDeadline, closingSoon: x.gov.closingSoon, awardOverdue: x.gov.awardOverdue, timeline: x.gov.timeline }));
  put('v1/tenders.json', tenders, { stageLabels: TENDER_STAGE_LABELS, tabLabels: TENDER_TAB_LABELS, byStage: site.gov.tenders?.byStage ?? {}, byTab: site.gov.tenders?.byTab ?? {}, owner: 'unit.secretariat',
    note: '正式招標文件、投標與決標公告以政府電子採購網為準',
    // 第一百一十五輪（issue #277）：同步狀態。sync.stale＝最近一次同步失敗，資料停在 sync.lastSuccessAt（不是 generatedAt：建置時間不代表資料時間）
    sync: site.snapshots?.tenderSync ?? null }, {},
    '採購公告（stage：open／closed／opened／awarded／failed／cancelled）');
  const nt = site.gov.notifyTable ?? [];
  put('v1/notify-table.json', nt, { lastModified: site.today, diseases: nt.reduce((n, g) => n + g.diseases.length, 0), source: `${siteOrigin()}/report/` }, {}, '法定傳染病通報時限表（由傳染病主檔自動產生）');
  const STATUS_ORDER = { active: 0, upcoming: 1, ended: 2 };
  const campaigns = published(c.banners)
    .sort((a, b) => STATUS_ORDER[a.gov.campaignStatus] - STATUS_ORDER[b.gov.campaignStatus] || (a.priority ?? 99) - (b.priority ?? 99) || (b.startAt ?? '').localeCompare(a.startAt ?? ''))
    .map((b) => ({ ...strip(b), campaignStatus: b.gov.campaignStatus }));
  put('v1/campaigns.json', campaigns, { active: campaigns.filter((x) => x.campaignStatus === 'active').length, upcoming: campaigns.filter((x) => x.campaignStatus === 'upcoming').length, ended: campaigns.filter((x) => x.campaignStatus === 'ended').length }, {}, '全部宣導 Banner（campaignStatus：active／upcoming／ended）');

  put('v1/banners.json', (c.banners ?? []).filter((b) => isPublic(b, now) && b.startAt <= site.today && b.endAt >= site.today).sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99)).map(strip), {}, {}, '目前上架中的首頁 Banner');

  // 五類資產總目錄
  // 第六十輪：節慶主題不是資產（沒有頁面、只是頁首裝飾），不進總目錄
  const catalog = site.all.filter((i) => isPublic(i, now) && i.type !== 'theme').map((i) => ({
    // tender.category（財物／勞務／工程）不是資產類別 ⇒ 只採用七類資產內的 category
    id: i.id, type: i.type, category: (ASSET_CATEGORIES[i.category] ? i.category : null) ?? CATEGORY_OF[i.type] ?? 'content-page', title: i.title, owner: i.owner, ownerName: i.gov.ownerName,
    canonicalUrl: i.canonicalUrl ?? absUrl(pathOf(i)), page: absUrl(pathOf(i)), md: mdPathOf(i) ? absUrl(mdPathOf(i)) : null,
    license: i.license, sensitivity: i.sensitivity, reviewedAt: i.reviewedAt, nextReviewAt: i.gov.nextReviewAt, lifecycle: i.gov.lifecycle,
    isCurrent: i.gov.isCurrent, whitelist: i.gov.whitelist.effective, languages: i.gov.renderableLangs, legacyUrls: i.legacyUrls ?? [],
    // 第八輪（16.1）：檔案資產摘要（file、kind、label、url、bytes、mime、machineReadable；圖片含 alt）
    assets: assetSummary(i, absUrl),
  }));
  const categories = Object.entries(ASSET_CATEGORIES).map(([key, label]) => ({ key, label, count: catalog.filter((x) => x.category === key).length }));
  put('v1/catalog.json', catalog, { categories }, {}, '七類資產總目錄（開放資料集、統計查詢系統、結構化表格、文件庫、內容頁、新聞稿／公告、影音宣導素材）');

  // 搜尋（靜態版＝答案單元索引）
  const si = site.searchIndex ?? { public: [], pro: [] };
  // 第四十輪（Issue #80）：依語言分片。答案頁只下載「當頁語言＋中文正本」兩片（引擎查不到該語言的審閱譯文時退回中文，所以中文片一定要有），
  // 不再整包下載七語（zh-TW 頁原本 1.9 MB 裡有 0.3 MB 是用不到的外語片段）。分片是精簡 JSON（不縮排）：只給程式讀，省傳輸也省解析。
  // 原本的 search-index.json／-pro.json 照舊輸出、內容不變（對外 API 相容）；meta.shards 列出各分片網址。
  const shardsOf = (base, chunks) => {
    const out = {};
    for (const { code } of config.langs) {
      const part = chunks.filter((ch) => (ch.lang ?? 'zh-TW') === code);
      const file = `v1/${base}.${code}.json`;
      write(file, wrap(site, part, { lastModified: lastModifiedOf(part) ?? site.today, lang: code, shardOf: `/v1/${base}.json` }, {}, { indent: 0 }));
      manifest.push({ path: `/${file}`, url: absUrl(`/${file}`), description: `${base} 的 ${code} 分片（答案頁只載入當頁語言＋中文）`, count: part.length });
      out[code] = absUrl(`/${file}`);
    }
    return out;
  };
  const shards = shardsOf('search-index', si.public);
  const shardsPro = shardsOf('search-index-pro', si.pro);
  // 第四十九輪（Issue #103）：專業版差異分片＝專業版多出來的片段＋插回原位置的資訊。專業版頁面下載「民眾版分片＋差異分片」（與民眾版共用 HTTP 快取），
  // 前端在記憶體合回與完整 -pro 分片逐位元相同的陣列（建置時已驗證）。完整的 -pro 檔照舊輸出，外部 API 使用者與舊快取不受影響。
  const shardsProDelta = {};
  for (const [code, delta] of Object.entries(buildProDeltaShards(si, config.langs.map((l) => l.code)))) {
    const file = `v1/${PRO_DELTA_BASE}.${code}.json`;
    write(file, wrap(site, delta, { lang: code, deltaOf: `/v1/search-index.${code}.json`, shardOf: '/v1/search-index-pro.json', count: delta.chunks.length }, {}, { indent: 0 }));
    manifest.push({ path: `/${file}`, url: absUrl(`/${file}`), description: `專業版索引的 ${code} 差異分片（專業版 = 民眾版分片 + 本檔；格式見 src/client/answer/index-delta.js）`, count: delta.chunks.length });
    shardsProDelta[code] = absUrl(`/${file}`);
  }
  put('v1/search-index.json', si.public, { lastModified: lastModifiedOf(si.public) ?? site.today, shards }, {}, '答案單元索引（民眾，只含白名單；meta.shards 是依語言的分片）');
  put('v1/search-index-pro.json', si.pro, { lastModified: lastModifiedOf(si.pro) ?? site.today, shards: shardsPro }, {}, '答案單元索引（專業，只含現行版；meta.shards 是依語言的分片）');
  put('v1/search.json', {
    endpoint: absUrl('/v1/search-index.json'), proEndpoint: absUrl('/v1/search-index-pro.json'), shards, proShards: shardsPro, proDeltaShards: shardsProDelta,
    description: '靜態站沒有伺服器端搜尋：/v1/search 即答案單元索引（search-index.json）。下載後於用戶端以 bigram＋詞彙主檔同義詞＋BM25 檢索；只含 AI 白名單內容，失效版本不在索引中。',
    chunks: si.public.length, chunksPro: si.pro.length,
    chunkFields: ['id', 'contentId', 'type', 'lang', 'title', 'text', 'sentences', 'url', 'owner', 'ownerName', 'reviewedAt', 'nextReviewAt', 'audience', 'tasks', 'diseases', 'vaccines', 'countries', 'version', 'effectiveAt', 'isCurrent', 'whitelist', 'terms'],
    glossary: absUrl('/v1/glossary.json'), ui: absUrl('/ask/'),
  }, { aliasOf: '/v1/search-index.json', lastModified: site.today }, {}, '搜尋端點說明（＝search-index 別名）');

  // 六任務入口聚合
  for (const task of config.tasks) {
    const items = site.all.filter((i) => isPublic(i, now) && !i.gov.superseded && (i.tasks ?? []).includes(task.key) && i.type !== 'banner')
      .sort((a, b) => (b.reviewedAt ?? '').localeCompare(a.reviewedAt ?? '') || a.id.localeCompare(b.id));
    const byType = {};
    for (const i of items) (byType[i.type] ??= []).push(brief(i));
    const extra = task.key === 'situation' ? { situation: (sit.items ?? []).map((it) => ({ disease: it.disease, diseaseName: site.diseaseMasterById.get(it.disease)?.name, status: it.status, metricLabel: it.metricLabel, metricValue: it.metricValue })) } : {};
    put(`v1/tasks/${task.key}.json`, { key: task.key, label: task.label, sub: task.sub, page: absUrl(`/tasks/${task.key}/`), count: items.length, items: items.map(brief), byType, ...extra },
      { lastModified: lastModifiedOf(items) ?? site.today }, {}, `任務入口：${task.label}`);
  }

  // 301 對照（含移轉清單）＋伺服器對照檔三格式＋精簡 legacy-map（ARCHITECTURE 13.1）
  const redirects = buildRedirects(site);
  const byKind = redirects.reduce((o, r) => ({ ...o, [r.kind]: (o[r.kind] ?? 0) + 1 }), {});
  put('v1/redirects.json', redirects, { lastModified: site.today, byKind, patterns: redirects.filter((r) => r.pattern).length, unverified: redirects.filter((r) => r.verified === false).length }, {}, '舊版／舊網址 → 正本對照（301；kind：superseded／family-latest／legacy／migration／moved；pattern＝{id} 佔位的 URL 模式，不進伺服器對照檔；moved＝新站內部換型別搬家）');
  const server = serverRedirects(redirects);
  const gone = goneEntries(site);
  for (const [file, text, description] of [
    ['redirects/nginx.map', toNginxMap(site, server, gone), 'Nginx map（$request_uri → 新網址；410 為已移除）'],
    ['redirects/web.config.rewritemap.xml', toIisRewriteMap(site, server, gone), 'IIS URL Rewrite rewriteMap＋301／410 規則'],
    ['redirects/_redirects', toRedirectsFile(site, server, gone), 'Netlify／Cloudflare Pages _redirects（含 410）'],
  ]) {
    write(file, text);
    manifest.push({ path: `/${file}`, url: absUrl(`/${file}`), description: `${description}：舊網址 → 新網址 301（由 redirects.json 產生，不含 pattern 項）`, count: server.entries.length });
  }
  // 第七十八輪：短網址（docs/shortlinks.md）——at 網域專用的轉址對照（302／410）、公開清單、每個碼一個 QR code
  const sl = shortlinkState(fullSite);
  for (const [file, text, description] of [
    ['redirects/at/nginx.map', toAtNginxMap(sl, site), 'at.cdc.gov.tw 短網址 nginx map（分大小寫；302 轉址、其餘 410）'],
    ['redirects/at/web.config.rewritemap.xml', toAtIisRewriteMap(sl, site), 'at.cdc.gov.tw 短網址 IIS rewriteMap（ignoreCase=false；302／410）'],
    ['redirects/at/_redirects', toAtRedirectsFile(sl, site), 'at.cdc.gov.tw 短網址 Netlify／Cloudflare Pages 格式（測試站用）'],
  ]) {
    write(file, text);
    manifest.push({ path: `/${file}`, url: absUrl(`/${file}`), description, count: sl.active.length });
  }
  write('redirects/at/gone.html', goneHtml());
  for (const r of sl.active) write(r.qrPath.slice(1), qrSvg(r.shortUrl));
  put('v1/shortlinks.json', sl.active.map(shortlinkRow), {
    lastModified: site.today, host: sl.host, retired: sl.retired.map((t) => t.token), counts: sl.counts, statusLabels: SHORTLINK_STATUS_LABELS,
    rule: '只列轉址中的碼；target＝新站路徑（站外網址則為完整網址）、targetUrl＝實際轉址目標；碼分大小寫；retired 為永不重用的碼（回 410）',
  }, {}, `${sl.host} 短網址清單（轉址中的碼、目標、權責單位、用途；QR code 在 /qr/{token}.svg）`);

  // 移轉清單（ARCHITECTURE 14.1）：各清單摘要＋每份完整清單（含 derived 標記，可下載當人工清單起點）
  const mig = site.migration;
  if (mig?.lists) {
    const summaries = mig.lists.map((l) => migrationSummary(l));
    put('v1/migration/index.json', summaries, { lastModified: site.today, stats: mig.stats, template: mig.template ?? null, statusLabels: mig.statusLabels }, {},
      '移轉清單摘要：主檔每種疾病一份（derived＝模板推導、curated＝有人工清單；status no-page＝疾病頁尚未建立）＋欄目清單；stats 為全站統計');
    for (const l of mig.lists) write(`v1/migration/${l.slug}.json`, wrap(site, migrationDetail(l), { lastModified: l.reviewedAt ?? site.today, count: l.items.length }));
    manifest.push({ path: '/v1/migration/{slug}.json', url: absUrl('/v1/migration/{slug}.json'), description: `單一移轉清單完整內容（${mig.lists.length} 份；items[].derived＝由模板推導；可下載後改寫成 content/migration/{slug}.json 人工清單，只留例外）`, count: mig.lists.length });
  }
  const lm = buildLegacyMap(site, redirects, server);
  put('v1/legacy-map.json', lm.map, {
    lastModified: site.today, count: Object.keys(lm.map).length,
    keyRule: '去網域、去 hash、百分比編碼統一、小寫、去尾斜線（根目錄保留 /）、query 去掉 page 參數（其餘保留原順序）',
    valueRule: '新站路徑（不含 basePath 與語言前綴；可含 #錨點）',
  }, { patterns: lm.patterns, gone: lm.gone, ambiguous: lm.ambiguous }, '舊網址精簡對照 { 正規化舊網址: 新路徑 }（404 頁與 /legacy/ 查詢用）；patterns 為 {id} 佔位的 URL 模式（不可自動轉址）、gone 為不移轉（建議 410）');

  // 治理
  // 第七十三輪：治理端點也是公開檔——草稿、審核中、排程中的內容不能把 id／標題／權責單位帶出去（只留 isPublic 的；不指向內容的待辦照留）
  const pubGov = (i) => isPublic(i, now, { archived: true });
  const todos = site.gov.todos.filter((t) => { const it = t.itemId ? site.byId.get(t.itemId) : null; return !it || pubGov(it); });
  put('v1/governance/kpi.json', site.gov.kpi, { lastModified: site.today, quarter: quarterOf(site.today) }, {}, '品質指標（7.5 全列）');
  put('v1/governance/todos.json', todos, { lastModified: site.today, overdue: todos.filter((t) => t.overdue).length, kindLabels: TODO_KIND_LABELS }, {}, '治理待辦');
  put('v1/governance/summary.json', site.gov.summary, { lastModified: site.today }, {}, '治理儀表板數字');
  put('v1/governance/consistency.json', site.gov.consistency ?? { candidates: 0, confirmed: 0, dismissed: 0, list: [] }, { lastModified: site.today, decisions: (site.governance.consistency?.decisions ?? []).length }, {}, '跨內容說法不一致：候選與已判定（第三十三輪）');
  put('v1/governance/by-owner.json', site.gov.byOwner, { lastModified: site.today }, {}, '各權責單位待辦／逾期／白名單／內容數');
  const lh = site.gov.linkHealth ?? {};
  put('v1/governance/links.json', site.gov.externalLinks ?? [], { lastModified: lh.lastCheckedAt ?? site.today, ok: lh.ok ?? 0, broken: lh.broken ?? 0, unchecked: lh.unchecked ?? 0, checker: 'node scripts/fetch-data.mjs --check-links' }, {}, '外部連結健康（status：ok／broken／unchecked）');
  put('v1/governance/ai-status.json', site.governance.aiStatus, { lastModified: site.governance.aiStatus?.updatedAt?.slice?.(0, 10) ?? site.today }, {}, 'AI 問答開關');
  put('v1/governance/whitelist.json', {
    policy: site.governance.whitelist, reasonLabels: WHITELIST_REASON_LABELS, lifecycleLabels: LIFECYCLE_LABELS,
    effective: site.gov.whitelistCount, totalPublished: site.gov.totalPublished,
    items: site.all.filter(pubGov).map((i) => ({ id: i.id, type: i.type, title: i.title, owner: i.owner, tier: i.gov.whitelist.tier, requested: i.gov.whitelist.requested, effective: i.gov.whitelist.effective, public: i.gov.whitelist.public, reasons: i.gov.whitelist.reasons, reasonLabels: i.gov.whitelist.reasonLabels, lifecycle: i.gov.lifecycle })),
  }, { lastModified: site.governance.whitelist?.approvedAt ?? site.today }, {}, 'AI 白名單政策與每筆狀態');
  put('v1/governance/eval-set.json', site.governance.evalSet, { lastModified: site.today }, {}, '評估集');
  put('v1/governance/eval-report.json', site.evalReport ?? null, { lastModified: site.today }, {}, '評估報告');

  // 端點索引 + OpenAPI
  put('v1/index.json', manifest.slice(), { lastModified: site.today }, {}, '端點清單');
  write('openapi.json', JSON.stringify(buildOpenApi(site), null, 2));
  return manifest;
}

function quarterOf(iso) { const [y, m] = iso.split('-').map(Number); return `${y}Q${Math.ceil(m / 3)}`; }
