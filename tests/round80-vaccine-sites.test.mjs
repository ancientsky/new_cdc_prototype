// 第八十輪：疫苗地圖院所快照 → v1/vaccine-sites/、疫苗頁「附近接種點」、縣市選單、地圖滑出面板（docs/map-integration.md §2）。
//   一、快照驗證：白名單輸出、惡意列丟棄、筆數不足整份拒收、先 Pages 再 raw、大小上限、失敗保留前次／從無快照寫 missing。
//   二、純函式：臺北時段、今日看診、庫存、排序（今日＋庫存 > 今日 > 庫存，再依距離或名稱）、深連結、tel:、新鮮度。
//   三、建置輸出：summary 計數、每縣市檔、OpenAPI 描述、資料目錄 twice-daily、個資掃描欄位白名單。
//   四、模板：縣市選單、vaxmapButton／denguemapButton 的 data-map-sheet（保留 target=_blank）、元件資料島、版面只在需要時載入模組。
//   五、端到端（需要 BASE_PATH='' 的 dist 與 Chromium，沒有就 skip）：選縣市出清單、過期收起、面板 Esc／返回鍵關閉、焦點回到連結、Ctrl 點擊不攔。
import './helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { config } from '../site.config.mjs';
import { loadSite } from '../scripts/lib/load.mjs';
import { applyGovernance, DATASET_FREQ_DAYS } from '../scripts/lib/governance.mjs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import { STRINGS } from '../src/client/i18n.js';
import { vaxmapButton, denguemapButton, countyPicker, countiesIsland, vaxSites } from '../src/templates/public/_partials.mjs';
import { autoScripts } from '../src/templates/layout.mjs';
import { validateSite, validateHospitals, buildSnapshot, fetchVaxmap, importVaxmap, readSnapshot, writeSnapshotFile, vaccineSitesState, buildSiteOutputs, cleanHttpsUrl, SNAPSHOT_FILE, MAX_BYTES, MIN_COUNT } from '../scripts/lib/vaxmap.mjs';
import { taipeiParts, bandOf, siteStatus, rankSites, countFor, isFresh, vaxmapHref, telHref, offers, inStock, tierOf, taipeiMinute } from '../src/client/vaxsites-rules.js';
import { syncVaxmapDataset } from '../scripts/fetch-data.mjs';
import { securityHeaders } from '../scripts/lib/emit-headers.mjs';
import { ENDPOINTS } from '../scripts/lib/openapi.mjs';
import { loadAllowlist, scanFile } from '../scripts/lib/pii-scan.mjs';
import { distBasePath, distEnv } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'r80-'));
const COUNTIES = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/master/counties.json'), 'utf8')).counties;
const CITY = new Set(COUNTIES.map((c) => c.name));
const VAX = 'https://ancientsky.github.io/vaxmap-next/';

/** 一列合格院所（vaxmap hospitals.json 的格式） */
const H = (over = {}) => ({
  id: 2050,
  code: '0102020011',
  name: '高雄市立聯合醫院',
  city: '高雄市',
  dist: '鼓山區',
  addr: '高雄市鼓山區中華一路976號',
  tel: '07-5552565',
  lat: 22.654924,
  lng: 120.291698,
  hours: [7, 7, 7, 7, 7, 1, 0],
  stock: { pcv20: 1, antiviral: 1, flu: 1 },
  nameEn: 'Kaohsiung Municipal United Hospital',
  addrEn: 'No. 976, Zhonghua 1st Rd., Gushan District, Kaohsiung City',
  cityEn: 'Kaohsiung City',
  distEn: 'Gushan District',
  ...over,
});
/** n 列合格院所的整份 hospitals.json */
const RAW = (n = 5, extra = []) => ({
  meta: { generatedAt: '2026-12-14T21:42:19.978Z', source: 'https://vaxmap.cdc.gov.tw', count: n },
  vaccines: [],
  groups: [],
  hospitals: [...Array.from({ length: n }, (_, i) => H({ id: 1000 + i, code: String(3500000000 + i), name: `診所${i}` })), ...extra],
});
const FETCHED = '2026-12-14T22:00:00.000Z';

// ───────── 一、快照驗證 ─────────
test('validateSite：白名單輸出（note／addrEn／cityEn／未知欄位丟掉；選填欄位不合格只丟該欄）', () => {
  const r = validateSite(H({ note: '<b>x</b>', evil: 1, apptTel: '(07)7816819', apptUrl: 'https://booking.example.gov.tw/a?b=1' }), CITY);
  assert.ok(r.value, r.error);
  assert.deepEqual(Object.keys(r.value).sort(), ['addr', 'apptTel', 'apptUrl', 'city', 'code', 'dist', 'distEn', 'hours', 'id', 'lat', 'lng', 'name', 'nameEn', 'stock', 'tel'].sort());
  // 不合格的選填欄位：丟欄位、不丟整列
  const v = validateSite(H({ nameEn: 'Clinic<script>', apptUrl: 'javascript:alert(1)' }), CITY).value;
  assert.ok(v && !('nameEn' in v) && !('apptUrl' in v));
  assert.equal(validateSite(H({ apptUrl: 'http://insecure.example/' }), CITY).value.apptUrl, undefined, 'apptUrl 只收 https');
  assert.equal(cleanHttpsUrl('https://user:pw@x.example/'), null, '帶帳密的網址不收');
  assert.equal(validateSite(H({ apptTel: '07-5552565' }), CITY).value.apptTel, undefined, '與 tel 相同的預約電話不重複');
  // 分院區代碼（0101090517a、0433050018B）要收
  assert.ok(validateSite(H({ code: '0101090517a' }), CITY).value);
  assert.ok(validateSite(H({ code: '0433050018B' }), CITY).value);
});

test('validateSite：惡意或壞掉的列一律丟棄', () => {
  const bad = {
    'name 含 HTML': H({ name: '<img src=x onerror=alert(1)>' }),
    'name 太長': H({ name: '院'.repeat(81) }),
    '縣市不是 22 縣市之一': H({ city: '台北市' }),
    '緯度在臺灣外': H({ lat: 35.6 }),
    '經度在臺灣外': H({ lng: 139.7 }),
    '座標是字串': H({ lat: '22.6' }),
    '未知品項': H({ stock: { flu: 1, measles: 1 } }),
    '庫存值不是 0／1': H({ stock: { flu: 2 } }),
    '沒有任何品項': H({ stock: {} }),
    'hours 長度不對': H({ hours: [7, 7, 7, 7, 7, 7] }),
    'hours 超出位元': H({ hours: [8, 0, 0, 0, 0, 0, 0] }),
    'id 不是正整數': H({ id: -1 }),
    'code 不是 10 碼': H({ code: '12345' }),
    '電話含字母': H({ tel: 'call-me-maybe' }),
    '原型鏈污染': JSON.parse('{"__proto__":{"x":1},"id":1}'),
    '陣列': [1, 2],
  };
  for (const [why, row] of Object.entries(bad)) assert.ok(validateSite(row, CITY).error, `應丟棄：${why}`);
});

test('validateHospitals：列層級丟棄並計數；重複 id 丟後者；筆數不足 MIN_COUNT 整份拒收；meta 壞掉整份拒收', () => {
  const raw = RAW(6, [H({ id: 1000 }), H({ id: 99, city: 'Atlantis' })]);
  const v = validateHospitals(raw, { cityNames: CITY, minCount: 5 });
  assert.ok(v.ok, v.errors.join('；'));
  assert.equal(v.value.sites.length, 6);
  assert.equal(v.value.dropped, 2);
  assert.match(v.value.droppedSample.join(' '), /id 重複/);
  assert.equal(validateHospitals(RAW(3), { cityNames: CITY, minCount: 5 }).ok, false, '筆數不足');
  assert.match(validateHospitals(RAW(3), { cityNames: CITY }).errors[0], new RegExp(`少於下限 ${MIN_COUNT}`));
  assert.equal(validateHospitals({ ...RAW(6), meta: { generatedAt: 'yesterday' } }, { cityNames: CITY, minCount: 5 }).ok, false);
  assert.equal(validateHospitals({ meta: RAW().meta, hospitals: 'x' }, { cityNames: CITY, minCount: 0 }).ok, false);
  assert.equal(validateHospitals(RAW(6), { cityNames: new Set(['臺北市']), minCount: 5 }).ok, false, '縣市主檔不是 22 個 ⇒ 拒收（避免主檔壞掉時全部被丟）');
  // generatedAt 晚於抓取時間一小時以上 ⇒ 不信
  assert.throws(() => buildSnapshot({ raw: { ...RAW(6), meta: { generatedAt: '2026-12-15T05:00:00Z' } }, cityNames: CITY, sourceUrl: 'x', fetchedAt: FETCHED, minCount: 5 }), /晚於抓取時間/);
  // 時區寫法正規化成 UTC
  const s = buildSnapshot({ raw: { ...RAW(6), meta: { generatedAt: '2026-12-15T05:42:00+08:00' } }, cityNames: CITY, sourceUrl: 'x', fetchedAt: FETCHED, minCount: 5 });
  assert.equal(s.generatedAt, '2026-12-14T21:42:00.000Z');
});

const res = (body, { status = 200, len } = {}) => ({ ok: status < 400, status, headers: { get: (k) => (k === 'content-length' && len != null ? String(len) : null) }, text: async () => body, body: null });

test('fetchVaxmap：Pages 失敗改抓 raw；超過大小上限、不是 JSON、驗證不過都換下一個', async () => {
  const urls = ['https://pages.example/hospitals.json', 'https://raw.example/hospitals.json'];
  const ok = JSON.stringify(RAW(6));
  const calls = [];
  const fx = (seq) => async (u) => {
    calls.push(u);
    return seq.shift()(u);
  };
  let r = await fetchVaxmap({ urls, cityNames: CITY, minCount: 5, now: () => FETCHED, fetchImpl: fx([() => res('', { status: 503 }), () => res(ok)]) });
  assert.equal(r.snapshot.sourceUrl, urls[1]);
  assert.match(r.attempts[0].error, /HTTP 503/);
  r = await fetchVaxmap({ urls, cityNames: CITY, minCount: 5, now: () => FETCHED, fetchImpl: fx([() => res(ok, { len: MAX_BYTES + 1 }), () => res(ok)]) });
  assert.match(r.attempts[0].error, /超過上限/);
  await assert.rejects(fetchVaxmap({ urls, cityNames: CITY, minCount: 5, now: () => FETCHED, fetchImpl: fx([() => res('<html>'), () => res(JSON.stringify(RAW(2)))]) }), (e) => /不是 JSON/.test(e.message) && /少於下限/.test(e.message));
});

test('importVaxmap：成功寫快照（sites 一列一行、可解析）；失敗保留前次＋lastLiveAttempt；從無快照寫 mode:missing', async () => {
  const dir = tmpDir();
  const cfg = { vaxmapDataUrl: 'https://a.example/h.json', vaxmapRawDataUrl: 'https://b.example/h.json' };
  const logs = [];
  const ok = await importVaxmap({ config: cfg, counties: COUNTIES, snapshotsDir: dir, minCount: 5, now: () => FETCHED, logger: (m) => logs.push(m), fetchImpl: async () => res(JSON.stringify(RAW(6))) });
  assert.equal(ok.ok, true);
  const text = fs.readFileSync(path.join(dir, SNAPSHOT_FILE), 'utf8');
  assert.equal(text.split('\n').filter((l) => l.startsWith('    {"id":')).length, 6, '一列一行');
  const snap = readSnapshot(dir);
  assert.equal(snap.count, 6);
  assert.equal(snap.mode, 'live');
  // 失敗：保留前次
  const bad = await importVaxmap({ config: cfg, counties: COUNTIES, snapshotsDir: dir, minCount: 5, now: () => '2026-12-15T00:00:00.000Z', logger: () => {}, fetchImpl: async () => res('', { status: 500 }) });
  assert.equal(bad.ok, false);
  const kept = readSnapshot(dir);
  assert.equal(kept.count, 6);
  assert.equal(kept.lastLiveAttempt.ok, false);
  assert.equal(buildSiteOutputs(kept, { counties: COUNTIES, now: Date.parse('2026-12-15T00:00:00Z') }).summary.mode, 'kept');
  // 從無快照
  const dir2 = tmpDir();
  await importVaxmap({ config: cfg, counties: COUNTIES, snapshotsDir: dir2, logger: () => {}, fetchImpl: async () => { throw new Error('offline'); } });
  const miss = readSnapshot(dir2);
  assert.equal(miss.mode, 'missing');
  assert.deepEqual(miss.sites, []);
  // 空 sites 也寫得出合法 JSON
  writeSnapshotFile(path.join(dir2, 'x.json'), { a: 1, sites: [] });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir2, 'x.json'), 'utf8')), { a: 1, sites: [] });
});

test('已提交的快照：通過同一套驗證、≥ 4,000 家、縣市都在主檔、欄位只在白名單內', () => {
  const snap = readSnapshot(path.join(ROOT, 'data/snapshots'));
  assert.ok(snap, '有快照');
  assert.equal(snap.mode, 'live');
  assert.ok(snap.count >= MIN_COUNT && snap.sites.length === snap.count);
  const allowed = new Set(['id', 'code', 'name', 'nameEn', 'city', 'dist', 'distEn', 'addr', 'tel', 'lat', 'lng', 'hours', 'stock', 'apptTel', 'apptUrl']);
  for (const s of snap.sites) {
    assert.ok(CITY.has(s.city));
    for (const k of Object.keys(s)) assert.ok(allowed.has(k), `多出欄位 ${k}`);
    assert.ok(validateSite(s, CITY).value, `快照列 ${s.id} 應能再次通過驗證`);
  }
});

// ───────── 二、純函式 ─────────
test('臺北時段：週一＝0、上午 08–12／下午 12–18／晚上 18–22，其餘不算任何時段', () => {
  assert.deepEqual(taipeiParts(Date.parse('2026-12-14T22:30:00Z')), { dow: 1, hour: 6 }, 'UTC 週一 22:30 ＝ 臺北週二 06:30');
  assert.deepEqual(taipeiParts(Date.parse('2026-12-20T15:59:00Z')), { dow: 6, hour: 23 }, '週日');
  assert.deepEqual([7, 8, 11, 12, 17, 18, 21, 22].map(bandOf), [0, 1, 1, 2, 2, 4, 4, 0]);
  assert.equal(taipeiMinute('2026-12-14T21:42:19.978Z'), '2026-12-15 05:42');
});

test('siteStatus／offers／inStock：群組任一品項有庫存即有庫存；看診依今天的位元與目前時段', () => {
  const s = H({ hours: [0, 3, 0, 0, 0, 0, 0], stock: { pcv20: 0, pcv21: 1, flu: 0 } });
  const tueMorning = Date.parse('2026-12-15T01:00:00Z'); // 臺北週二 09:00
  const tueNight = Date.parse('2026-12-15T11:00:00Z'); // 臺北週二 19:00
  const mon = Date.parse('2026-12-14T03:00:00Z');
  assert.deepEqual(siteStatus(s, 'pcv', tueMorning), { openToday: true, openNow: true, inStock: true });
  assert.deepEqual(siteStatus(s, 'pcv', tueNight), { openToday: true, openNow: false, inStock: true });
  assert.deepEqual(siteStatus(s, 'flu', mon), { openToday: false, openNow: false, inStock: false });
  assert.equal(offers(s, 'flu'), true, 'stock 0 也是「有提供」');
  assert.equal(offers(s, 'covid'), false);
  assert.equal(inStock(s, 'flu'), false);
  assert.deepEqual([tierOf({ openToday: true, inStock: true }), tierOf({ openToday: true, inStock: false }), tierOf({ openToday: false, inStock: true }), tierOf({ openToday: false, inStock: false })], [0, 1, 2, 3]);
});

test('rankSites：今天看診＋有庫存 > 今天看診 > 有庫存 > 其他；同級依距離（有位置）或名稱；不提供的不列；limit', () => {
  const now = Date.parse('2026-12-15T01:00:00Z'); // 週二 09:00
  const open = [7, 7, 7, 7, 7, 7, 7];
  const shut = [0, 0, 0, 0, 0, 0, 0];
  const sites = [
    H({ id: 1, name: '乙', hours: shut, stock: { flu: 1 }, lat: 25.03, lng: 121.5 }),
    H({ id: 2, name: '甲', hours: open, stock: { flu: 0 }, lat: 25.03, lng: 121.5 }),
    H({ id: 3, name: '丙', hours: open, stock: { flu: 1 }, lat: 25.2, lng: 121.6 }),
    H({ id: 4, name: '丁', hours: open, stock: { flu: 1 }, lat: 25.04, lng: 121.53 }),
    H({ id: 5, name: '戊', hours: shut, stock: { flu: 0 } }),
    H({ id: 6, name: '己', hours: open, stock: { pcv20: 1 } }),
  ];
  const byName = rankSites(sites, { group: 'flu', now }).map((r) => r.site.id);
  assert.deepEqual(byName.slice(0, 2).sort(), [3, 4], '前兩名是今天看診且有庫存');
  assert.deepEqual(byName.slice(2), [2, 1, 5]);
  assert.ok(!byName.includes(6), '沒提供流感疫苗的不列');
  const pos = { lat: 25.0418, lng: 121.5437 };
  const byDist = rankSites(sites, { group: 'flu', now, pos });
  assert.deepEqual(byDist.slice(0, 2).map((r) => r.site.id), [4, 3], '同級依距離');
  assert.ok(byDist[0].km < 2 && byDist[1].km > 10, `${byDist[0].km}／${byDist[1].km}`);
  assert.equal(rankSites(sites, { group: 'flu', now, limit: 2 }).length, 2);
  assert.deepEqual(countFor(sites, 'flu', now), { all: 5, ready: 2 });
});

test('isFresh：36 小時內才算新；壞時間、未來一小時以上一律不信', () => {
  const g = '2026-12-14T00:00:00Z';
  assert.equal(isFresh(g, Date.parse('2026-12-15T11:59:00Z'), 36), true);
  assert.equal(isFresh(g, Date.parse('2026-12-15T12:01:00Z'), 36), false);
  assert.equal(isFresh('nope', Date.now(), 36), false);
  assert.equal(isFresh(null, Date.now(), 36), false);
  assert.equal(isFresh('2026-12-14T03:00:00Z', Date.parse(g), 36), false, '資料時間在未來 3 小時');
  assert.deepEqual(vaccineSitesState({ sites: [], generatedAt: g }, { now: Date.parse(g) }).state, 'missing');
  assert.equal(vaccineSitesState({ sites: [H()], generatedAt: g }, { now: Date.parse('2026-12-16T00:00:00Z'), maxAgeHours: 36 }).state, 'stale');
});

test('vaxmapHref／telHref：與 vaxmapLink 同一套 hash 參數；不認得的群組、壞 id 丟棄；tel 只取第一個號碼的數字', () => {
  assert.equal(vaxmapHref(VAX, { group: 'flu', city: '臺北市', today: true, stock: true, lang: 'en' }), `${VAX}#g=flu&today=1&stock=1&city=%E8%87%BA%E5%8C%97%E5%B8%82&lang=en`);
  assert.equal(vaxmapHref(VAX, { group: 'antiviral', id: 2050, lang: 'zh-TW' }), `${VAX}#g=antiviral&id=2050`);
  assert.equal(vaxmapHref(VAX, { group: 'measles', id: '1;alert(1)' }), VAX);
  assert.equal(telHref('07-5552565'), 'tel:075552565');
  assert.equal(telHref('02-2345-6789#1234或5678'), 'tel:0223456789');
  assert.equal(telHref('(02)2777-5868'), 'tel:0227775868');
  assert.equal(telHref('無'), '');
});

// ───────── 三、建置輸出 ─────────
test('buildSiteOutputs：summary 依縣市計數（提供／有庫存）、每縣市一檔且列不含 city；沒有快照 ⇒ missing、不出縣市檔', () => {
  const snap = buildSnapshot({ raw: RAW(6, [H({ id: 9, city: '臺北市', code: '0101090517', stock: { mod_adult: 0, antiviral: 1 } })]), cityNames: CITY, sourceUrl: 'x', fetchedAt: FETCHED, minCount: 5 });
  const now = Date.parse('2026-12-15T00:00:00Z');
  const { summary, files } = buildSiteOutputs(snap, { counties: COUNTIES, now });
  assert.equal(summary.state, 'ok');
  assert.equal(summary.count, 7);
  assert.deepEqual(summary.byCounty['64000'].offer, { flu: 6, covid: 0, pcv: 6, antiviral: 6 });
  assert.deepEqual(summary.byCounty['63000'].offer, { flu: 0, covid: 1, pcv: 0, antiviral: 1 });
  assert.deepEqual(summary.byCounty['63000'].inStock, { flu: 0, covid: 0, pcv: 0, antiviral: 1 });
  assert.equal(summary.byCounty['10017'].path, null, '沒有院所的縣市不出檔');
  assert.equal(summary.byCounty['64000'].path, '/v1/vaccine-sites/64000.json');
  assert.equal(summary.byCounty['64000'].center.length, 2);
  assert.deepEqual(Object.keys(files).sort(), ['63000', '64000']);
  assert.equal(files['64000'].sites.length, 6);
  assert.ok(files['64000'].sites.every((s) => !('city' in s)));
  assert.equal(files['64000'].generatedAt, snap.generatedAt);
  const miss = buildSiteOutputs({ mode: 'missing', sites: [] }, { counties: COUNTIES, now });
  assert.equal(miss.summary.state, 'missing');
  assert.equal(miss.summary.generatedAt, null);
  assert.deepEqual(miss.files, {});
});

test('OpenAPI 描述 v1/vaccine-sites/summary.json 與 {county}.json；CSP frame-src 涵蓋兩個地圖來源', () => {
  const paths = ENDPOINTS.map(([p]) => p);
  assert.ok(paths.includes('/v1/vaccine-sites/summary.json'));
  assert.ok(paths.includes('/v1/vaccine-sites/{county}.json'));
  const csp = securityHeaders({ vaxmapOrigin: 'https://vaxmap.example.gov.tw', denguemapOrigin: 'https://dengue.example.gov.tw' })['Content-Security-Policy'];
  assert.match(csp, /frame-src https:\/\/vaxmap\.example\.gov\.tw https:\/\/dengue\.example\.gov\.tw /);
  assert.match(securityHeaders()['Content-Security-Policy'], new RegExp(`frame-src ${new URL(config.vaxmapUrl).origin}`));
});

test('設定與管線：site.config 三個鍵、pages.yml 每次建置前 --vaxmap（continue-on-error、不 commit）', () => {
  assert.equal(config.vaxmapDataUrl, 'https://ancientsky.github.io/vaxmap-next/data/hospitals.json');
  assert.equal(config.vaxmapRawDataUrl, 'https://raw.githubusercontent.com/ancientsky/vaxmap-next/data/hospitals.json');
  assert.equal(config.vaxmapMaxAgeHours, 36);
  const y = fs.readFileSync(path.join(ROOT, '.github/workflows/pages.yml'), 'utf8');
  const step = y.slice(y.indexOf('Refresh vaccine map sites'));
  assert.match(step.slice(0, 300), /run: node scripts\/fetch-data\.mjs --vaxmap\n\s+continue-on-error: true/);
  assert.match(step.slice(0, 300), /if: steps\.refresh\.outputs\.refresh != 'true'/);
});

test('資料目錄：dataset.vaccine-sites（急性傳染病組、twice-daily＝36 小時）；--vaxmap 同步 lastUpdated（臺北日期）與 provenance.fetchedAt', () => {
  assert.equal(DATASET_FREQ_DAYS['twice-daily'], 1.5);
  const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'schemas/dataset.json'), 'utf8'));
  assert.ok(schema.properties.updateFrequency.enum.includes('twice-daily'));
  const ds = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/datasets/vaccine-sites.json'), 'utf8'));
  assert.equal(ds.id, 'dataset.vaccine-sites');
  assert.equal(ds.owner, 'unit.acute-infectious');
  assert.equal(ds.updateFrequency, 'twice-daily');
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'vaccine-sites.json'), JSON.stringify({ ...ds, lastUpdated: '2026-12-01', provenance: { ...ds.provenance, fetchedAt: '2026-12-01' } }));
  const diff = syncVaxmapDataset({ generatedAt: '2026-12-14T21:42:19.978Z', fetchedAt: '2026-12-14T22:22:00.000Z' }, { datasetsDir: dir });
  assert.deepEqual(diff, ['lastUpdated', 'provenance']);
  const after = JSON.parse(fs.readFileSync(path.join(dir, 'vaccine-sites.json'), 'utf8'));
  assert.equal(after.lastUpdated, '2026-12-15', '臺北日期');
  assert.equal(after.provenance.fetchedAt, '2026-12-14');
  // 治理：落後 2 個日曆日才逾期
  // 固定 lastUpdated：每日資料快照會把正式檔的 lastUpdated 改成當天，測試不能依賴它（2026-12-16 曾因此失敗）
  const s = loadSite(config);
  s.collections.datasets.find((d) => d.id === 'dataset.vaccine-sites').lastUpdated = '2026-12-15';
  s.today = '2026-12-17';
  applyGovernance(s);
  const g = s.collections.datasets.find((d) => d.id === 'dataset.vaccine-sites');
  assert.equal(g.gov.datasetOverdue, true);
  assert.equal(g.gov.datasetDueAt, '2026-12-16');
});

test('個資掃描：醫事機構代碼（09 開頭形似手機）以欄位白名單放行；同一檔其他欄位的手機號碼照樣擋', () => {
  const allow = loadAllowlist(ROOT);
  assert.deepEqual(allow.errors, []);
  assert.deepEqual(scanFile(path.join(ROOT, 'data/snapshots/vaccine-sites.json'), 'data/snapshots/vaccine-sites.json', allow), []);
  const dir = tmpDir();
  const f = path.join(dir, 'v.json');
  fs.writeFileSync(f, JSON.stringify({ sites: [{ code: '0936050029', tel: '0912-345-679' }] }));
  const hits = scanFile(f, 'data/snapshots/vaccine-sites.json', allow);
  assert.equal(hits.length, 1);
  assert.match(hits[0].where, /\.tel$/);
});

// ───────── 四、模板 ─────────
let _site;
function site() {
  if (!_site) {
    _site = loadSite(config);
    _site.today = '2026-12-14';
    applyGovernance(_site);
  }
  return _site;
}
const S = (x) => x.toString();

test('load：site.counties 22 筆、site.snapshots.vaccineSites；版面資料島 #cdc-counties 是 JSON（不執行，CSP 不需雜湊）', () => {
  const s = site();
  assert.equal(s.counties.length, 22);
  assert.ok(s.snapshots.vaccineSites.sites.length >= MIN_COUNT);
  const island = S(countiesIsland(makeCtx(s, 'zh-TW')));
  assert.match(island, /^<script type="application\/json" id="cdc-counties">\[/);
  const list = JSON.parse(island.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''));
  assert.equal(list.length, 22);
  assert.deepEqual(Object.keys(list[0]), ['code', 'name', 'nameEn', 'aliases']);
  assert.equal(S(countiesIsland(makeCtx({ ...s, counties: undefined }, 'zh-TW'))), '');
});

test('countyPicker：有標籤的 select、22 縣市＋全國；外語頁用英文名並標 lang="en"', () => {
  const zh = S(countyPicker(makeCtx(site(), 'zh-TW'), { id: 'cp1', hint: true }));
  assert.match(zh, /<label for="cp1">我的縣市<\/label>/);
  assert.match(zh, /<select id="cp1" name="county" data-county-picker aria-describedby="cp1-hint">/);
  assert.equal((zh.match(/<option /g) ?? []).length, 23);
  assert.match(zh, /<option value="">全國／不指定<\/option>/);
  assert.match(zh, /<option value="64000">高雄市<\/option>/);
  for (const l of ['en', 'ja', 'tl', 'vi', 'id', 'th']) {
    const h = S(countyPicker(makeCtx(site(), l), { id: 'cp2' }));
    assert.match(h, /<option value="64000" lang="en">Kaohsiung City<\/option>/, l);
    assert.ok(!h.includes('county.picker'), `${l} 沒有漏翻的 key`);
  }
});

test('vaxmapButton／denguemapButton：data-map-sheet＋標題＋關閉字（面板）；仍是 target=_blank（無 JS／修飾鍵後備）；接種資訊專區不進面板', () => {
  const zh = makeCtx(site(), 'zh-TW');
  const v = S(vaxmapButton(zh, { group: 'flu' }));
  assert.match(v, /data-map-sheet="vaxmap" data-map-title="疫苗及流感藥劑地圖" data-map-close="關閉地圖" target="_blank" rel="noopener" title="開新視窗">/);
  assert.ok(!S(vaxmapButton(zh, { info: true, anchor: 'where' })).includes('data-map-sheet'));
  const d = S(denguemapButton(zh, { view: 'map', county: '64000', label: '登革熱地圖' }));
  assert.match(d, /href="https:\/\/ancientsky\.github\.io\/denguemap\/#\/map\?county=64000"/);
  assert.match(d, /data-map-src="https:\/\/ancientsky\.github\.io\/denguemap\/\?embed=1&amp;lang=zh#\/map\?county=64000"/);
  assert.match(S(denguemapButton(makeCtx(site(), 'en'), { label: 'Dengue map' })), /data-map-title="Dengue map" data-map-close="Close map" data-map-src="[^"]*\?embed=1&amp;lang=en#\/map"/);
});

test('vaxSites：容器、選單、status（aria-live）、免責；資料島保留佔位；流感頁多一個抗病毒藥劑切換；七語都有字串', () => {
  const h = S(vaxSites(makeCtx(site(), 'zh-TW'), { groups: ['flu', 'antiviral'] }));
  assert.match(h, /<section class="c-vaxsites" id="vaxsites" aria-labelledby="vaxsites-h" data-vaxsites>/);
  assert.match(h, /role="status" aria-live="polite" data-vaxsites-status/);
  assert.match(h, /<input type="radio" name="vaxsites-g" value="antiviral">/);
  assert.match(h, /data-county-picker/);
  assert.ok(h.includes(STRINGS['zh-TW']['vaxsites.disclaimer']));
  assert.match(h, /庫存與看診時段為定時快照（每日兩次），僅顯示「有／無庫存」，不代表現場即時情形。出發前請先電話確認。/, '與 vaxmap-integration.md §4.3 統一免責句相同');
  const cfg = JSON.parse(/<script type="application\/json" data-vaxsites-cfg>(.*?)<\/script>/s.exec(h)[1]);
  assert.equal(cfg.api, `${config.basePath}/v1/vaccine-sites/`);
  assert.equal(cfg.vaxmap, config.vaxmapUrl);
  assert.equal(cfg.maxAgeHours, 36);
  assert.equal(cfg.S.shown, '{county}共 {n} 家提供{group}，其中 {ready} 家今天有看診且有庫存；以下列出 {shown} 家。');
  assert.equal(cfg.S.km, '約 {km} 公里');
  assert.ok(!S(vaxSites(makeCtx(site(), 'zh-TW'), { groups: ['measles'] })), '不認得的群組不輸出');
  const keys = Object.keys(STRINGS['zh-TW']).filter((k) => /^(vaxsites|mapsheet|county\.picker)\./.test(k));
  assert.ok(keys.length >= 40);
  for (const l of ['en', 'ja', 'tl', 'vi', 'id', 'th']) for (const k of keys) assert.ok(STRINGS[l][k], `${l} 缺 ${k}`);
});

test('疫苗頁：流感／新冠／肺鏈頁有元件並載入 vaxsites.js＋maps.css；MMR 頁沒有；版面只在頁面有選單／地圖連結時載入模組', async () => {
  const s = site();
  const mod = await import('../src/templates/public/vaccines.mjs');
  const byId = (id) => s.collections.vaccines.find((v) => v.id === id);
  const zh = makeCtx(s, 'zh-TW');
  for (const id of ['vaccine.influenza', 'vaccine.covid-19', 'vaccine.pneumococcal']) {
    const v = byId(id);
    const m = mod.meta(zh, { item: v });
    assert.deepEqual(m.scripts, ['/assets/js/vaxsites.js'], id);
    assert.deepEqual(m.styles, ['/assets/styles/maps.css'], id);
    assert.match(S(mod.render(zh, { item: v })), /data-vaxsites/);
  }
  const mmr = byId('vaccine.mmr');
  if (mmr) {
    assert.equal(mod.meta(zh, { item: mmr }).scripts, undefined);
    assert.ok(!S(mod.render(zh, { item: mmr })).includes('data-vaxsites'));
  }
  assert.deepEqual(autoScripts('<a data-map-sheet="vaxmap">'), ['/assets/js/map-sheet.js']);
  assert.deepEqual(autoScripts('<select data-county-picker>', ['/assets/js/county-picker.js']), []);
  assert.deepEqual(autoScripts('<p>nothing</p>'), []);
});

test('client 模組：answer/ 與 ui.js 不 import 新模組（答案引擎頁 JS 預算）；map-sheet 的 sandbox 與 denguemapEmbed 相同、只有疫苗地圖給 geolocation', () => {
  const ui = fs.readFileSync(path.join(ROOT, 'src/client/ui.js'), 'utf8');
  assert.ok(!/map-sheet|county-picker|vaxsites/.test(ui.replace(/\/\/.*$/gm, '')), 'ui.js 沒有載入第八十輪模組（只讀縣市資料島）');
  for (const f of fs.readdirSync(path.join(ROOT, 'src/client/answer'))) {
    const t = fs.readFileSync(path.join(ROOT, 'src/client/answer', f), 'utf8');
    assert.ok(!/vaxsites|map-sheet/.test(t), `answer/${f}`);
  }
  const ms = fs.readFileSync(path.join(ROOT, 'src/client/map-sheet.js'), 'utf8');
  assert.match(ms, /const SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads';/);
  assert.match(ms, /kind === 'vaxmap' \? 'geolocation; fullscreen' : 'fullscreen'/);
  const dm = fs.readFileSync(path.join(ROOT, 'src/templates/public/_denguemap.mjs'), 'utf8');
  assert.ok(dm.includes('sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads"'));
  const vs = fs.readFileSync(path.join(ROOT, 'src/client/vaxsites.js'), 'utf8');
  assert.ok(!/localStorage|sessionStorage|sendBeacon/.test(vs), '座標不寫入、不送出');
});

// ───────── 五、端到端 ─────────
const DIST = path.join(ROOT, 'dist');
const PW = process.env.PW_MODULE || '/opt/node22/lib/node_modules/playwright/index.mjs';
const CHROME = process.env.CHROME_BIN || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const freePort = () =>
  new Promise((r) => {
    const s = net.createServer();
    s.listen(0, () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });

test('端到端：選縣市列出 5 家與深連結；超過 36 小時收起清單只留按鈕；面板 Esc／返回鍵關閉、焦點回來、Ctrl 點擊不攔；375 px 無橫向捲動', async (tc) => {
  if (!fs.existsSync(path.join(DIST, 'vaccines/influenza/index.html'))) return tc.skip('dist 尚未建置');
  if (distBasePath(DIST) !== '') return tc.skip("需要 BASE_PATH='' 的 dist");
  if (!fs.existsSync(path.join(DIST, 'v1/vaccine-sites/summary.json'))) return tc.skip('dist 沒有 v1/vaccine-sites');
  if (!fs.existsSync(PW) || !fs.existsSync(CHROME)) return tc.skip('沒有 Playwright／Chromium');
  const { chromium } = await import(pathToFileURL(PW).href);
  const port = await freePort();
  const srv = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { cwd: ROOT, stdio: 'ignore', env: distEnv(DIST) });
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    const base = `http://localhost:${port}`;
    for (let i = 0; i < 50; i++) {
      try {
        if ((await fetch(`${base}/`)).ok) break;
      } catch {
        /* wait */
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    // 地圖本身（*.github.io）在測試不需要：iframe 一律回空白頁
    await ctx.route('https://ancientsky.github.io/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title><p>map</p>' }));
    // 把快照的資料時間改成「現在」，測試不受快照年齡影響
    const fresh = new Date(Date.now() - 3600e3).toISOString();
    await ctx.route('**/v1/vaccine-sites/*.json', async (r) => {
      const resp = await r.fetch();
      const j = await resp.json();
      j.data.generatedAt = fresh;
      return r.fulfill({ response: resp, body: JSON.stringify(j), contentType: 'application/json' });
    });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(`${base}/vaccines/influenza/`, { waitUntil: 'networkidle' });
    assert.equal(await p.locator('[data-vaxsites-ui]').isVisible(), true);
    assert.match(await p.locator('[data-vaxsites-status]').textContent(), /請先選擇縣市/);
    await p.selectOption('#vaxsites-county', '64000');
    await p.waitForSelector('.c-vaxsites__item');
    assert.equal(await p.locator('.c-vaxsites__item').count(), 5);
    assert.match(await p.locator('[data-vaxsites-status]').textContent(), /高雄市共 \d+ 家提供流感疫苗/);
    assert.match(await p.locator('.c-vaxsites__more a').getAttribute('href'), /#g=flu&(today=1&stock=1&)?city=%E9%AB%98%E9%9B%84%E5%B8%82$/);
    assert.match(await p.locator('.c-vaxsites__map').first().getAttribute('href'), /#g=flu&id=\d+$/);
    assert.match(await p.locator('[data-vaxsites-time]').textContent(), /資料時間 \d{4}-\d{2}-\d{2} \d{2}:\d{2}（臺北時間）/);
    assert.equal(await p.evaluate(() => localStorage.getItem('cdc.county')), '64000', '只存縣市代碼');
    // 抗病毒藥劑切換
    await p.check('input[value="antiviral"]');
    await p.waitForFunction(() => /流感抗病毒藥劑/.test(document.querySelector('[data-vaxsites-status]').textContent));
    // 面板：開、Esc 關、焦點回來、捲動位置不變
    const link = p.locator('.c-vaxsites__map').first();
    await link.scrollIntoViewIfNeeded();
    const y0 = await p.evaluate(() => scrollY);
    await link.click();
    await p.waitForSelector('dialog.c-mapsheet[open]');
    assert.equal(await p.locator('dialog.c-mapsheet iframe').getAttribute('allow'), 'geolocation; fullscreen');
    assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).overflow), 'hidden', '背景不能捲');
    assert.equal(await p.evaluate(() => document.activeElement?.className), 'c-mapsheet__close');
    await p.keyboard.press('Escape');
    await p.waitForSelector('dialog.c-mapsheet[open]', { state: 'detached', timeout: 2000 }).catch(() => {});
    assert.equal(await p.locator('dialog.c-mapsheet[open]').count(), 0, 'Esc 關閉');
    assert.equal(await p.evaluate(() => document.activeElement?.classList.contains('c-vaxsites__map')), true, '焦點回到連結');
    assert.ok(Math.abs((await p.evaluate(() => scrollY)) - y0) < 5, '捲動位置還原');
    // 返回鍵關閉
    await link.click();
    await p.waitForSelector('dialog.c-mapsheet[open]');
    await p.goBack();
    await p.waitForFunction(() => !document.querySelector('dialog.c-mapsheet[open]'));
    assert.match(p.url(), /\/vaccines\/influenza\/$/, '返回鍵只關面板、不離開本頁');
    // Ctrl 點擊：不開面板，交給瀏覽器開新分頁
    const [popup] = await Promise.all([ctx.waitForEvent('page', { timeout: 5000 }), link.click({ modifiers: ['Control'] })]);
    assert.ok(popup);
    assert.equal(await p.locator('dialog.c-mapsheet[open]').count(), 0);
    await popup.close();
    // 登革熱地圖連結（首頁態勢卡）用嵌入網址
    assert.deepEqual(errors, []);

    // 375 px：無橫向捲動
    const m = await browser.newContext({ viewport: { width: 375, height: 812 } });
    await m.addInitScript(() => localStorage.setItem('cdc.county', '63000'));
    await m.route('**/v1/vaccine-sites/*.json', async (r) => {
      const resp = await r.fetch();
      const j = await resp.json();
      j.data.generatedAt = fresh;
      return r.fulfill({ response: resp, body: JSON.stringify(j), contentType: 'application/json' });
    });
    const mp = await m.newPage();
    await mp.goto(`${base}/en/vaccines/influenza/`, { waitUntil: 'networkidle' });
    await mp.waitForSelector('.c-vaxsites__item');
    assert.equal(await mp.locator('#vaxsites-county').inputValue(), '63000', '偏好帶進選單');
    assert.match(await mp.locator('.c-vaxsites__name strong').first().getAttribute('lang'), /^en$/, '英文頁英文名為主');
    assert.equal(await mp.locator('.c-vaxsites__name .c-vaxsites__sub').first().getAttribute('lang'), 'zh-TW');
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 0, `375px 橫向溢出 ${overflow}px`);
    await m.close();

    // 過期：資料時間 40 小時前 ⇒ 清單收起、只留地圖按鈕
    const st = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await st.addInitScript(() => localStorage.setItem('cdc.county', '64000'));
    const old = new Date(Date.now() - 40 * 3600e3).toISOString();
    await st.route('**/v1/vaccine-sites/*.json', async (r) => {
      const resp = await r.fetch();
      const j = await resp.json();
      j.data.generatedAt = old;
      return r.fulfill({ response: resp, body: JSON.stringify(j), contentType: 'application/json' });
    });
    const sp = await st.newPage();
    await sp.goto(`${base}/vaccines/influenza/`, { waitUntil: 'networkidle' });
    await sp.waitForFunction(() => /資料更新中/.test(document.querySelector('[data-vaxsites-status]')?.textContent ?? ''));
    assert.equal(await sp.locator('.c-vaxsites__item').count(), 0);
    assert.equal(await sp.locator('[data-vaxsites-note]').isHidden(), true);
    assert.ok(await sp.locator('#where a[data-map-sheet="vaxmap"]').first().isVisible(), '地圖按鈕還在');
    await st.close();
  } finally {
    await browser.close();
    srv.kill();
  }
});
