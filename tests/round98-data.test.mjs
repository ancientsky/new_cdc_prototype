// 第九十八輪（Grokbot 第六批，ARCHITECTURE 99.4；docs/open-data-catalog.md）：資料目錄與兩頁寬表格
//   #203 目錄停在 10/1：抓取失敗要看得見（Actions 摘要＋::warning::＋後台待辦）；API dataFreshness 與 /data/「逾期」同一個函式；/data/ 顯示目錄最後同步日
//   #204 授權：meta.license 指 API 回應本身；授權待確認 ⇒ licenseStatus: pending、頁面「授權待確認，暫不建議再利用」、建置警告
//   #205 資源指向介紹頁：建置警告；API 拆 accessURL／downloadURL（只有真的檔案才給）＋ mediaType；JSON-LD 不再拿介紹頁當 DataDownload
//   #207 /developers/、/transparency/ 的 .pf-table-wrap 可用鍵盤聚焦；a11y 閘門掃這兩頁（含 320 px）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { govern, mk, addItem, DEMO_TODAY } from './helpers.mjs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import { apiItem } from '../scripts/lib/emit-api.mjs';
import { todoList } from '../src/templates/admin/_partials.mjs';
import { unitDigests } from '../scripts/lib/admin-digest.mjs';
import { datasetFreshness, licenseStatus, isDownloadUrl, distributionOf, datasetMetaFindings, catalogSyncStatus } from '../scripts/lib/dataset-meta.mjs';
import { describeFetchError, fetchReportMarkdown, reportFetchResults } from '../scripts/lib/fetch-report.mjs';
import { datasetWarnings, validateSite } from '../scripts/lib/validate.mjs';
import { PAGES, VIEWPORTS } from '../scripts/a11y.mjs';
import { contentVersion, versionOfText } from '../src/client/admin/content-version.js';
import * as dataPage from '../src/templates/public/data.mjs';
import * as developers from '../src/templates/public/developers.mjs';
import * as transparency from '../src/templates/public/transparency.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = govern();
const datasets = site.collections.datasets.filter((d) => d.status === 'published');
const ALLOWED = site.config.licenses.allowed;
const renderData = (s = site, lang = 'zh-TW') => String(dataPage.render(makeCtx(s, lang, { path: '/data/' })));

// ── #203 ─────────────────────────────────────────────
test('#203 datasetFreshness：expectedBy＝lastUpdated＋容許天數；超過才 stale；不定期或無 lastUpdated 不判斷', () => {
  const w = datasetFreshness({ updateFrequency: 'weekly', lastUpdated: '2026-09-29' }, '2026-12-15');
  assert.deepEqual(w, { updateFrequency: 'weekly', lastUpdated: '2026-09-29', allowanceDays: 10, expectedBy: '2026-10-09', lagDays: 77, stale: true });
  assert.equal(datasetFreshness({ updateFrequency: 'weekly', lastUpdated: '2026-12-05' }, '2026-12-15').stale, false, '剛好 10 天不算逾期');
  assert.equal(datasetFreshness({ updateFrequency: 'weekly', lastUpdated: '2026-12-04' }, '2026-12-15').stale, true);
  assert.equal(datasetFreshness({ updateFrequency: 'twice-daily', lastUpdated: '2026-12-14' }, '2026-12-15').expectedBy, '2026-12-15');
  const irr = datasetFreshness({ updateFrequency: 'irregular', lastUpdated: '2020-01-01' }, '2026-12-15');
  assert.equal(irr.stale, false); assert.equal(irr.expectedBy, null); assert.equal(irr.allowanceDays, null);
  assert.equal(datasetFreshness({ updateFrequency: 'daily' }, '2026-12-15').stale, false);
});

test('#203 同一個規則：API governance.dataFreshness.stale ＝ 治理引擎 datasetOverdue ＝ /data/ 的「逾期」標籤數', () => {
  let stale = 0;
  for (const d of datasets) {
    const g = apiItem(d).governance;
    assert.ok(g.dataFreshness, `${d.id} 缺 dataFreshness`);
    assert.equal(g.dataFreshness.stale, d.gov.datasetOverdue, d.id);
    assert.deepEqual(g.dataFreshness, datasetFreshness(d, DEMO_TODAY), d.id);
    if (g.dataFreshness.stale) stale++;
  }
  assert.ok(stale >= 15, `示範日 ${DEMO_TODAY} 應有大量逾期資料集（目錄停在 10/1），實際 ${stale}`);
  const html = renderData();
  const pills = (html.match(/>逾期</g) ?? []).length;
  assert.equal(pills, stale, '/data/ 的「逾期」標籤數要等於 API 的 stale 數');
  // 非資料集不加這兩個欄位（API 形狀不變）
  assert.equal(apiItem(site.collections.faq[0]).governance.dataFreshness, undefined);
});

test('#203 catalogSyncStatus：示意快照＋最近一次失敗 ⇒ live:false、failing:true、syncedAt 是快照日（臺北）', () => {
  const s = catalogSyncStatus({ meta: { mode: 'snapshot', fetchedAt: '2026-10-01T03:00:00Z', sourceUrl: 'https://data.cdc.gov.tw/api/3/action/package_search', lastLiveAttempt: { at: '2026-12-15T17:00:00Z', ok: false, reason: 'fetch failed（ECONNRESET）' } } });
  assert.equal(s.live, false); assert.equal(s.failing, true); assert.equal(s.syncedAt, '2026-10-01');
  assert.equal(s.lastAttempt.date, '2026-12-16', '17:00Z 是臺北 12/16 凌晨');
  const ok = catalogSyncStatus({ meta: { mode: 'live', fetchedAt: '2026-12-15T02:10:00Z', lastLiveAttempt: { at: '2026-12-15T02:10:00Z', ok: true } } });
  assert.equal(ok.live, true); assert.equal(ok.failing, false);
  assert.equal(catalogSyncStatus(undefined).mode, 'missing');
});

test('#203 自動同步失敗 ⇒ 資訊室待辦 catalog-sync-failed（high），也進每日待辦彙整；成功就沒有', () => {
  const failing = govern(DEMO_TODAY, (s) => { s.snapshots.ckan = { meta: { mode: 'snapshot', fetchedAt: '2026-10-01T03:00:00Z', lastLiveAttempt: { at: '2026-12-14T02:12:36Z', ok: false, reason: 'fetch failed（UND_ERR_CONNECT_TIMEOUT）' } }, data: [] }; });
  const t = todoList(failing).find((x) => x.kind === 'catalog-sync-failed');
  assert.ok(t, '要有 catalog-sync-failed 待辦');
  assert.equal(t.owner, 'unit.it'); assert.equal(t.severity, 'high'); assert.equal(t.dueAt, '2026-12-15');
  assert.match(t.text, /UND_ERR_CONNECT_TIMEOUT/); assert.match(t.text, /2026-10-01 的示意快照/);
  const it = unitDigests(failing).find((r) => r.unit === 'unit.it');
  assert.ok(it?.todos.some((x) => x.kind === 'catalog-sync-failed'), '每日待辦彙整（資訊室）要列出');
  const ok = govern(DEMO_TODAY, (s) => { s.snapshots.ckan = { meta: { mode: 'live', fetchedAt: '2026-12-15T02:12:00Z', lastLiveAttempt: { at: '2026-12-15T02:12:00Z', ok: true } }, data: [] }; });
  assert.equal(todoList(ok).some((x) => x.kind === 'catalog-sync-failed'), false);
});

test('#203 /data/ 顯示「目錄最後同步：YYYY-MM-DD」；示意快照註明；失敗時有提示（英文頁也有）', () => {
  const s = govern(DEMO_TODAY, (x) => { x.snapshots.ckan = { meta: { mode: 'snapshot', fetchedAt: '2026-10-01T03:00:00Z', lastLiveAttempt: { at: '2026-12-15T02:12:36Z', ok: false, reason: 'fetch failed' } }, data: [] }; });
  const html = renderData(s);
  assert.match(html, /目錄最後同步：<time datetime="2026-10-01">2026-10-01<\/time>（示意快照/);
  assert.match(html, /最近一次自動同步（2026-12-15）失敗/);
  assert.match(renderData(s, 'en'), /Catalogue last synced: <time datetime="2026-10-01">2026-10-01<\/time>/);
  const live = govern(DEMO_TODAY, (x) => { x.snapshots.ckan = { meta: { mode: 'live', fetchedAt: '2026-12-15T02:12:00Z', lastLiveAttempt: { at: '2026-12-15T02:12:00Z', ok: true } }, data: [] }; });
  const h2 = renderData(live);
  assert.match(h2, /目錄最後同步：<time datetime="2026-12-15">/);
  assert.doesNotMatch(h2, /示意快照|自動同步（[\d-]+）失敗/);
});

test('#203 fetch 報告：fetch failed 補上 cause；GitHub Actions 摘要寫表格、每個失敗來源一則 ::warning::', () => {
  const e = new TypeError('fetch failed', { cause: Object.assign(new Error('connect ETIMEDOUT 1.2.3.4:443'), { code: 'ETIMEDOUT' }) });
  assert.equal(describeFetchError(e), 'fetch failed（ETIMEDOUT connect ETIMEDOUT 1.2.3.4:443）');
  assert.equal(describeFetchError(new Error('HTTP 403')), 'HTTP 403');
  const results = [{ label: '國際旅遊疫情建議等級表', ok: true, detail: '246 筆' }, { label: 'CKAN 資料集目錄', ok: false, detail: 'fetch failed（ECONNRESET）' }];
  const md = fetchReportMarkdown(results, { now: '2026-12-16T02:12:36Z' });
  assert.match(md, /\| CKAN 資料集目錄 \| ❌ 失敗，沿用快照 \| fetch failed（ECONNRESET） \|/);
  assert.match(md, /\[!WARNING\]/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r98-'));
  const file = path.join(dir, 'summary.md');
  const warns = reportFetchResults(results, { env: { GITHUB_STEP_SUMMARY: file, GITHUB_ACTIONS: 'true' }, now: '2026-12-16T02:12:36Z' });
  assert.equal(warns.length, 1);
  assert.match(warns[0], /^::warning title=官方資料抓取失敗::CKAN 資料集目錄：fetch failed（ECONNRESET）/);
  assert.match(fs.readFileSync(file, 'utf8'), /官方資料抓取/);
  assert.deepEqual(reportFetchResults([{ label: 'x', ok: true }], { env: {} }), [], '全部成功不發警告');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('#203 fetch-data：每次執行都報告結果；成功時把舊的 lastLiveAttempt ok:false 換掉（以前會一直帶著）', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts/fetch-data.mjs'), 'utf8');
  assert.match(src, /out\.meta\.lastLiveAttempt = \{ at: out\.meta\.fetchedAt, ok: true \}/);
  assert.match(src, /reportFetchResults\(RESULTS/);
  assert.match(src, /describeFetchError\(e\)/);
  // pages.yml 不必改：npm run fetch 這一步本來就拿得到 GITHUB_STEP_SUMMARY；仍是 continue-on-error（不讓建置停擺）
  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/pages.yml'), 'utf8');
  assert.match(wf, /run: npm run fetch\n\s+continue-on-error: true/);
});

// ── #204 ─────────────────────────────────────────────
test('#204 licenseStatus：標準＝ok；非標準但寫明原因＝nonstandard；未標示／待確認＝pending', () => {
  assert.equal(licenseStatus({ license: 'OGDL-1.0' }, ALLOWED), 'ok');
  assert.equal(licenseStatus({ license: 'CC-BY-3.0-TW', licenseNote: '第三方著作，依原授權' }, ALLOWED), 'nonstandard');
  assert.equal(licenseStatus({ license: 'CC-BY-3.0-TW', licenseNote: '待權責單位確認授權' }, ALLOWED), 'pending');
  assert.equal(licenseStatus({ license: '未標示', licenseNote: '待權責單位確認授權' }, ALLOWED), 'pending');
  assert.equal(licenseStatus({ license: '' }, ALLOWED), 'pending');
  assert.equal(licenseStatus({ license: 'OGDL-1.0', licenseNote: '待資訊室確認' }, ALLOWED), 'pending', '標準授權但註記待確認，也不能當已決定');
});

test('#204 API：meta.license 指回應本身（licenseScope: response）；資料集 licenseStatus；/data/ 標「授權待確認，暫不建議再利用」', () => {
  const pending = datasets.filter((d) => d.gov.licenseStatus === 'pending').map((d) => d.id).sort();
  assert.deepEqual(pending, ['dataset.antimicrobial-resistance', 'dataset.budget-final-accounts', 'dataset.population-reference']);
  for (const id of pending) assert.equal(apiItem(site.byId.get(id)).governance.licenseStatus, 'pending');
  const html = renderData();
  assert.equal((html.match(/授權待確認，暫不建議再利用/g) ?? []).length, pending.length);
  assert.match(html, /API 回應（中繼資料）採政府資料開放授權條款第 1 版；各資料集本身的授權以目錄「授權」欄為準/);
  const emit = fs.readFileSync(path.join(ROOT, 'scripts/lib/emit-api.mjs'), 'utf8');
  assert.match(emit, /licenseScope: 'response'/);
  assert.match(emit, /各資料集本身的授權以 data\[\]\.license 為準/);
});

test('#204 驗證：授權待確認只警告（不擋建置）；已發布資料集 license 空白 ⇒ 錯誤', () => {
  const w = datasetWarnings(site);
  for (const id of ['antimicrobial-resistance', 'budget-final-accounts', 'population-reference']) assert.ok(w.some((x) => x.includes(`${id}.json`) && x.includes('待權責單位確認')), id);
  const s = govern(DEMO_TODAY, (x) => addItem(x, mk({ type: 'dataset', id: 'dataset.test-nolicense', category: 'open-dataset', canonicalUrl: 'https://data.cdc.gov.tw/dataset/x', updateFrequency: 'yearly', license: ' ', licenseNote: '待確認' })));
  assert.ok(validateSite(s).some((e) => e.includes('dataset.test-nolicense') && e.includes('license 不可空白')));
});

// ── #205 ─────────────────────────────────────────────
test('#205 isDownloadUrl／distributionOf：檔案才有 downloadURL 與 mediaType；介紹頁只有 accessURL', () => {
  assert.equal(isDownloadUrl('https://data.cdc.gov.tw/dataset/antimicrobial-resistance-annual'), false);
  assert.equal(isDownloadUrl('https://www.cdc.gov.tw/CountryEpidLevel/ExportJSON'), true);
  assert.equal(isDownloadUrl('https://data.cdc.gov.tw/dataset/x/resource/abc/download/file.csv'), true);
  assert.equal(isDownloadUrl('https://od.cdc.gov.tw/eic/Day_Confirmation_Age_County_Gender_061.csv?x=1'), true);
  assert.equal(isDownloadUrl('/v1/vaccine-sites/summary.json'), true);
  const page = distributionOf({ name: 'X（XLSX）', format: 'XLSX', url: 'https://data.cdc.gov.tw/dataset/x' });
  assert.deepEqual([page.accessURL, page.downloadURL, page.mediaType, page.isLandingPage], ['https://data.cdc.gov.tw/dataset/x', null, null, true]);
  const file = distributionOf({ format: 'xlsx', url: 'https://example.gov.tw/a.xlsx' });
  assert.equal(file.mediaType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(distributionOf({ format: 'PDF', url: 'https://x.tw/a.pdf' }).mediaType, 'application/pdf');
});

test('#205 API resources：介紹頁 downloadURL 為 null；真的檔案（疫苗地圖 JSON、站內 /v1/）有絕對網址的 downloadURL', () => {
  const amr = apiItem(site.byId.get('dataset.antimicrobial-resistance')).resources;
  assert.ok(amr.length && amr.every((r) => r.isLandingPage && r.downloadURL === null && r.accessURL === r.url));
  const vs = apiItem(site.byId.get('dataset.vaccine-sites')).resources;
  assert.ok(vs.every((r) => r.downloadURL && /^https?:\/\//.test(r.downloadURL) && r.mediaType === 'application/json'));
  assert.ok(vs.some((r) => r.url === '/v1/vaccine-sites/summary.json'), 'url 欄位保留原值（向下相容）');
});

test('#205 DCAT 欄位是算出來的：後台以 API 的一筆為底時拿掉（版本碼與檔案一致，不寫回內容檔）', () => {
  for (const d of datasets) assert.equal(contentVersion(apiItem(d)), versionOfText(fs.readFileSync(path.join(ROOT, d.__file), 'utf8')), d.id);
});

test('#205 建置警告：資源網址＝介紹頁、schemaUrl＝介紹頁；官網 ExportJSON 等於 canonicalUrl 但它就是檔案，不警告', () => {
  const f = datasetMetaFindings(datasets, ALLOWED);
  const landing = f.filter((x) => x.kind === 'resource-landing-page');
  const schema = f.filter((x) => x.kind === 'schema-is-landing-page');
  const resCount = landing.reduce((n, x) => n + Number(/^(\d+) 個資源/.exec(x.msg)[1]), 0);
  assert.equal(resCount, 35, '41 個資源中 35 個是介紹頁（另 4 個等於 canonicalUrl 但本身就是檔案）');
  assert.equal(schema.length, 19, 'issue 寫 18 筆，實數 19 筆（含 dengue-daily）');
  for (const id of ['dataset.country-epid-level', 'dataset.travel-epidemic-json', 'dataset.vaccine-sites', 'dataset.denguemap-summary']) assert.ok(!landing.some((x) => x.id === id), id);
  // 頁面上明講「介紹頁，非檔案」
  assert.match(renderData(), /（介紹頁，非檔案）/);
});

test('#205 JSON-LD：DataDownload 只放真的檔案，不再拿介紹頁當 contentUrl', async () => {
  const { jsonLdFor } = await import('../scripts/lib/jsonld.mjs');
  for (const d of datasets) {
    const ld = jsonLdFor(makeCtx(site, 'zh-TW'), d)[0];
    for (const x of ld.distribution ?? []) assert.ok(isDownloadUrl(x.contentUrl), `${d.id}：${x.contentUrl}`);
  }
});

// ── #207 ─────────────────────────────────────────────
test('#207 /developers/、/transparency/：每個 .pf-table-wrap 都有 role=region、tabindex=0 與不重複的 aria-label；焦點樣式由 base.css 的 [tabindex]:focus-visible 提供', () => {
  for (const [name, mod, p] of [['developers', developers, '/developers/'], ['transparency', transparency, '/transparency/']]) {
    const html = String(mod.render(makeCtx(site, 'zh-TW', { path: p }), {}));
    const wraps = html.match(/<div class="pf-table-wrap"[^>]*>/g) ?? [];
    assert.ok(wraps.length >= 3, `${name} 至少 3 個寬表格`);
    const labels = wraps.map((w) => {
      assert.match(w, /role="region"/, `${name}：${w}`);
      assert.match(w, /tabindex="0"/, `${name}：${w}`);
      return /aria-label="([^"]+)"/.exec(w)?.[1];
    });
    assert.ok(labels.every(Boolean), `${name} 每個捲動區都要有 aria-label`);
    assert.equal(new Set(labels).size, labels.length, `${name} aria-label 不重複（axe landmark-unique）`);
  }
  const pro = fs.readFileSync(path.join(ROOT, 'src/client/pro.js'), 'utf8');
  assert.ok(!pro.includes('<div class="pf-table-wrap">'), 'pro.js 動態產生的 openapi 表格也要可聚焦');
  const base = fs.readFileSync(path.join(ROOT, 'src/styles/base.css'), 'utf8');
  assert.match(base, /\[tabindex\]:focus-visible\{outline:var\(--focus\)/);
});

test('#207 /developers/ 320 px 溢出：.pf 允許長字斷行（break-word，不改表格 min-content）；a11y 閘門掃兩頁、含 320 px 視窗', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/templates/pro/_styles.mjs'), 'utf8');
  assert.match(css, /\.pf \{ overflow-wrap: break-word; \}/);
  assert.match(css, /\.pf-bar-row \{ grid-template-columns: minmax\(0, 1fr\) auto; \}/);
  assert.ok(PAGES.includes('/developers/') && PAGES.includes('/transparency/'));
  assert.ok(VIEWPORTS.some((v) => v.width === 320));
});
