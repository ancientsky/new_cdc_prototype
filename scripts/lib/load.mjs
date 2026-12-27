// 讀取 content/ 與 data/snapshots/ → site.collections（第七輪加 jobs、tenders；＋ site.migrationLists：content/migration/*.json；
// 底線開頭的 content/migration/_*.json 是模板 → site.migrationTemplates，ARCHITECTURE 14.1；第七十八輪＋ site.shortlinks：content/shortlinks/*.json）
import { mergeSyncedTenders, tenderSyncStatus } from './pcc-tenders.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { normalizeCategory, DEFAULT_CATEGORIES } from '../../src/client/bulletin-rules.js';
import { sourcePickOf } from '../../src/client/source-pick.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const CONTENT = path.join(ROOT, 'content');
export const SNAPSHOTS = path.join(ROOT, 'data', 'snapshots');

export function readJSON(p, fallback = undefined) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {
    if (fallback !== undefined) return fallback;
    throw new Error(`讀取 JSON 失敗 ${path.relative(ROOT, p)}: ${e.message}`);
  }
}

function readDirJSON(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      const item = readJSON(path.join(dir, f));
      item.__file = path.relative(ROOT, path.join(dir, f));
      return item;
    });
}

/**
 * 來源語言正本的內容雜湊（翻譯過期偵測）。只取頂層欄位＝來源語言（item.sourceLang，預設 zh-TW）的文字；
 * i18n（含 sourceLang≠zh-TW 時的 i18n['zh-TW']）不參與，所以譯文更新不會讓其他語言過期（ARCHITECTURE 14.2）。
 */
export function sourceHashOf(item) {
  // 欄位清單在 src/client/source-pick.js（第五十一輪：後台修改已上架內容時也要用同一份判斷「有沒有改到正本」）
  return createHash('sha1').update(JSON.stringify(sourcePickOf(item))).digest('hex').slice(0, 12);
}

export function loadSite(config) {
  const master = {
    units: readJSON(path.join(CONTENT, 'master/units.json')),
    diseases: readJSON(path.join(CONTENT, 'master/diseases.json')),
    vaccines: readJSON(path.join(CONTENT, 'master/vaccines.json'), []),
    // 疫苗接種時程表（時程地圖與答案引擎的年齡查詢用；ARCHITECTURE 18.1）
    immunizationSchedule: readJSON(path.join(CONTENT, 'master/immunization-schedule.json'), []),
    countries: readJSON(path.join(CONTENT, 'master/countries.json'), []),
    // 第九十一輪：旅遊等級後台的區域群組（新南向、申根…）與分區建議用的一級行政區（中國省份、美國州）
    travelRegions: readJSON(path.join(CONTENT, 'master/travel-regions.json'), { version: 1, groups: [], subdivisions: {} }),
    glossary: readJSON(path.join(CONTENT, 'master/glossary.json'), []),
    reviewPeriods: readJSON(path.join(CONTENT, 'master/review-periods.json')),
    // 第三十五輪：疫情報導分類主檔（官網左側分類；後台「分類管理」可加）；沒有檔時用 bulletin-rules 的預設
    bulletinCategories: readJSON(path.join(CONTENT, 'master/bulletin-categories.json'), DEFAULT_CATEGORIES),
    // 第四十九輪：檢驗檢體用語對照（受控詞彙，機器初稿）；/lab/ 的外語頁用，沒有檔就整頁維持中文
    labTerms: readJSON(path.join(CONTENT, 'master/lab-terms.json'), { terms: {} }),
  };
  const tenderSnap = readJSON(path.join(SNAPSHOTS, 'pcc-tenders.json'), { data: [] });
  const collections = {
    diseases: readDirJSON(path.join(CONTENT, 'diseases')),
    faq: readDirJSON(path.join(CONTENT, 'faq')),
    news: readDirJSON(path.join(CONTENT, 'news')),
    documents: readDirJSON(path.join(CONTENT, 'documents')),
    clarifications: readDirJSON(path.join(CONTENT, 'clarifications')),
    vaccines: readDirJSON(path.join(CONTENT, 'vaccines')),
    datasets: readDirJSON(path.join(CONTENT, 'datasets')),
    banners: readDirJSON(path.join(CONTENT, 'banners')),
    pages: readDirJSON(path.join(CONTENT, 'pages')),
    media: readDirJSON(path.join(CONTENT, 'media')),
    topics: readDirJSON(path.join(CONTENT, 'topics')),
    services: readDirJSON(path.join(CONTENT, 'services')),
    publications: readDirJSON(path.join(CONTENT, 'publications')),
    labtests: readDirJSON(path.join(CONTENT, 'labtests')),
    research: readDirJSON(path.join(CONTENT, 'research')),
    // 第二十九輪（ARCHITECTURE 34）：疫情報導文章，一篇一檔；卷期頁由 issueId 相同的文章自動組成
    articles: readDirJSON(path.join(CONTENT, 'articles')).map((a) => (a.articleType ? { ...a, articleType: normalizeCategory(a.articleType) } : a)), // 舊代號（outbreak-report…）對應到分類主檔
    // 第七輪（ARCHITECTURE 15.1）：人才招募（人事室）與採購公告（秘書室）
    jobs: readDirJSON(path.join(CONTENT, 'jobs')),
    // 第一百零二輪：＋ 政府電子採購網同步快照（data/snapshots/pcc-tenders.json），依案號與手動檔合併（scripts/lib/pcc-tenders.mjs、docs/tender-sync.md）
    // 第一百零三輪：示意標案移出 content/（只剩真實同步資料）；測試以 CDC_TEST_TENDERS_DIR（tests/pin-env.mjs 設定）載入 tests/fixtures/tenders-demo/，
    // 保留決標、流標、異動、決標逾期等情境的測試覆蓋。正式建置不設這個變數。
    tenders: mergeSyncedTenders([...readDirJSON(path.join(CONTENT, 'tenders')), ...(process.env.CDC_TEST_TENDERS_DIR ? readDirJSON(path.resolve(ROOT, process.env.CDC_TEST_TENDERS_DIR)) : [])], tenderSnap.data ?? []),
    // 第六十輪（Issue #127）：節慶主題（公關室；有生效區間的頁首裝飾，不是頁面：不進索引、sitemap、目錄。scripts/lib/theme.mjs）
    themes: readDirJSON(path.join(CONTENT, 'themes')),
    // 第六十二輪：互動模組（彩蛋、歷史上的今天、兒童測驗、決策模擬；有 enabled 開關與選填檔期。scripts/lib/interactives.mjs）
    interactives: readDirJSON(path.join(CONTENT, 'interactives')),
    // 第八十八輪：院所名單（一份名單一筆；後台上傳 CSV。src/client/facility-rules.js）
    facilities: readDirJSON(path.join(CONTENT, 'facilities')),
    reports: readDirJSON(path.join(CONTENT, 'reports')), // 第八十九輪：定期報告與公開揭露系列
  };
  for (const list of Object.values(collections)) for (const item of list) item.sourceHash = sourceHashOf(item);

  const situation = readJSON(path.join(CONTENT, 'situation/current.json'));
  situation.history = readDirJSON(path.join(CONTENT, 'situation/history'));
  const governance = {
    aiStatus: readJSON(path.join(CONTENT, 'governance/ai-status.json')),
    whitelist: readJSON(path.join(CONTENT, 'governance/whitelist.json')),
    // 第三十三輪：跨內容說法不一致的判定（scripts/lib/consistency.mjs、guide-staff §37）
    consistency: readJSON(path.join(CONTENT, 'governance/consistency.json'), { version: 1, decisions: [] }),
    evalSet: readJSON(path.join(CONTENT, 'governance/eval-set.json'), { version: '0', questions: [] }),
    // 第九十八輪（#208）：傳染病主題覆蓋清單（現行官網「傳染病介紹」每一頁 → 新站已搬／待搬／刻意不搬；docs/content-governance-r98.md §4）
    diseaseCoverage: readJSON(path.join(CONTENT, 'governance/disease-coverage.json'), null),
  };
  const snapshots = {
    // 第一百一十五輪（issue #277）：採購公告同步狀態（最後成功、最近嘗試、是否過期），頁面／API／RSS 共用
    tenderSync: tenderSyncStatus(tenderSnap.meta),
    travelAlerts: readJSON(path.join(SNAPSHOTS, 'travel-epidemic.json'), { meta: { mode: 'missing' }, data: [] }),
    countryLevels: readJSON(path.join(SNAPSHOTS, 'country-epid-level.json'), { meta: { mode: 'missing' }, data: [] }),
    // 旅遊疫情建議事件流（ARCHITECTURE 12.1；kind：new／raised／lowered／lifted／renewed）
    countryEvents: readJSON(path.join(SNAPSHOTS, 'country-epid-events.json'), { meta: { mode: 'missing' }, data: [] }),
    ckan: readJSON(path.join(SNAPSHOTS, 'ckan-packages.json'), { meta: { mode: 'missing' }, data: [] }),
    // 第四十三輪：國際重要疫情資訊匯入紀錄（scripts/lib/intl-epidemic.mjs；治理引擎據此產生 intl-feed-held／intl-feed-unmapped 待辦）
    intlImport: readJSON(path.join(SNAPSHOTS, 'intl-epidemic-import.json'), { version: 1, lastRun: null, history: [] }),
    // 第九十一輪：旅遊等級調整紀錄與預約中的批次（scripts/lib/travel-level-publish.mjs、travel-level-schedule.mjs）；/admin/travel-levels/ 讀它
    travelLevelRecord: readJSON(path.join(SNAPSHOTS, 'travel-level-changes.json'), { lastRun: null, history: [] }),
    travelLevelScheduled: readJSON(path.join(SNAPSHOTS, 'travel-level-scheduled.json'), { version: 1, pending: [], done: [] }),
    // 第五十七輪：登革熱地圖 summary＋manifest 子集（scripts/fetch-data.mjs 的 importDenguemap；疾病頁疫情小卡讀它，過期規則在 _denguemap.mjs）
    denguemap: readJSON(path.join(SNAPSHOTS, 'denguemap-summary.json'), { mode: 'missing', fetchedAt: null, sourceUrl: null, manifest: null, summary: null }),
    // 第八十輪：疫苗地圖院所＋庫存快照（scripts/lib/vaxmap.mjs 的 importVaxmap）；emitApi 切成 v1/vaccine-sites/，疫苗頁「附近接種點」讀它
    vaccineSites: readJSON(path.join(SNAPSHOTS, 'vaccine-sites.json'), { mode: 'missing', fetchedAt: null, sourceUrl: null, generatedAt: null, count: 0, sites: [] }),
  };
  // 第八十輪：22 縣市主檔（docs/map-integration.md §2「我的縣市」）。版面以 JSON 資料島注入 window.CDC.counties（_partials.mjs countiesIsland）
  const counties = readJSON(path.join(CONTENT, 'master/counties.json'), { counties: [] }).counties ?? [];
  // 移轉清單（ARCHITECTURE 13.1）：舊站專區 → 新站內容的逐頁對照。不是對外內容頁，不放進 collections／all
  // （不進索引、sitemap、白名單、KPI）；治理引擎據此算 site.migration 與 item.gov.legacy。
  // 第六輪（14.1）：底線開頭的檔案是模板（type migration-template），由治理引擎對主檔每種疾病推導清單。
  const migrationFiles = readDirJSON(path.join(CONTENT, 'migration'));
  const isTemplateFile = (x) => path.basename(x.__file ?? '').startsWith('_') || x.type === 'migration-template';
  const migrationLists = migrationFiles.filter((x) => !isTemplateFile(x));
  const migrationTemplates = migrationFiles.filter(isTemplateFile);
  // 第七十八輪：短網址（docs/shortlinks.md）。和移轉清單一樣不是頁面，不放進 collections／all（不進索引、sitemap、白名單、KPI）；
  // 一個碼一個檔，底線開頭的 _retired.json 是退役清單。解析目標（contentId → 現行網址）在治理之後（scripts/lib/shortlinks.mjs）。
  const shortlinkFiles = readDirJSON(path.join(CONTENT, 'shortlinks'));
  const retiredFile = shortlinkFiles.find((x) => path.basename(x.__file ?? '') === '_retired.json');
  const shortlinks = {
    items: shortlinkFiles.filter((x) => !path.basename(x.__file ?? '').startsWith('_')),
    retired: retiredFile ?? { tokens: [], __file: 'content/shortlinks/_retired.json' },
  };
  const all = Object.values(collections).flat();
  const byId = new Map(all.map((i) => [i.id, i]));
  const unitById = new Map(master.units.map((u) => [u.id, u]));
  const diseaseMasterById = new Map(master.diseases.map((d) => [d.id, d]));
  return { config, master, collections, migrationLists, migrationTemplates, shortlinks, situation, governance, snapshots, counties, all, byId, unitById, diseaseMasterById };
}
