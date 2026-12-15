// 第八十輪（docs/map-integration.md §2）：疫苗地圖（ancientsky/vaxmap-next）的院所＋庫存快照 hospitals.json。
//
// 為什麼在建置時抓、切成每縣市小檔，而不是讓瀏覽器直接抓 hospitals.json：整份約 2.1 MB（gzip 約 400 KB），
// 每個疫苗頁都載入不合理（docs/vaxmap-integration.md 3.1 方案 B 的顧慮）；切成每縣市一檔後，最大的新北市約 150 KB、gzip 後約 25 KB，
// 而且只在使用者選了縣市才抓。驗證、白名單、時效判斷都在這裡一次做完，瀏覽器只讀結果。
//
// 為什麼本站可以列院所（不違反 vaxmap 方案「本站不自己列院所」）：那條原則擔心的是把庫存寫死在內容裡（審閱、翻譯、快取會固化舊庫存）。
// 這份快照不進內容檔、不進答案引擎索引，是 vaxmap 正本的唯讀切片，帶資料時間、超過 36 小時就收起來；院所與庫存的正本仍只有 vaxmap 一份。
//
// 流程（scripts/fetch-data.mjs 呼叫 importVaxmap）：
//   1. 先抓 Pages 版（config.vaxmapDataUrl），失敗（連線、HTTP、超過大小上限、驗證不過）再抓 data 分支 raw 版（config.vaxmapRawDataUrl，同一份檔）。
//   2. 嚴格白名單驗證（validateHospitals）：欄位型別、座標在臺澎金馬範圍內、縣市必須是 22 縣市主檔的名稱、品項 id 白名單、
//      apptUrl 只收 https；不合格的「列」丟掉，整份有效列少於 MIN_COUNT（4,000）⇒ 整份拒收（多半是上游出錯，不是院所真的少了）。
//   3. 全部失敗 ⇒ 保留既有快照（只記 lastLiveAttempt），exit 0；從沒有快照 ⇒ 寫 mode:'missing' 的空殼，元件退回只顯示地圖按鈕。
//
// 快照檔 data/snapshots/vaccine-sites.json 與 denguemap 快照同一規則：進版控（02 UTC 完整 fetch 回寫），每次建置前重抓但不 commit。
// 為了讓 git diff 看得懂，sites 一列一行（writeSnapshotFile）。
import fs from 'node:fs';
import path from 'node:path';
import { fetchTextCapped } from './denguemap.mjs';
import { GROUP_PRODUCTS, GROUPS, PRODUCTS, isFresh, offers, inStock } from '../../src/client/vaxsites-rules.js';

export const SNAPSHOT_FILE = 'vaccine-sites.json';
export const LABEL = '疫苗地圖院所與庫存快照（hospitals.json）';
/** hospitals.json 現約 2.1 MB；上限給一倍成長空間，又擋得住被換成大檔（串流計數，不整個讀進記憶體） */
export const MAX_BYTES = 4 * 1024 * 1024;
/** 有效院所少於此數 ⇒ 整份拒收（2026-12 約 5,100 家；流感開打前後提供品項的院所數會變，但院所總數不會掉到 4,000 以下） */
export const MIN_COUNT = 4000;
export const MAX_ROWS = 20000;
/** 臺澎金馬（含連江、蘭嶼、彭佳嶼）的經緯度外框 */
export const TW_BOUNDS = { latMin: 21.7, latMax: 26.5, lngMin: 118.0, lngMax: 122.4 };
const TIMEOUT_MS = 30000;

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
// 醫事機構代碼 10 碼；同一代碼的分院區在 vaxmap 現站另加 1 個英文字母（0101090517a 松德院區、0433050018B 竹東院區），2026-12-14 實測 10 家
const CODE_RE = /^[0-9A-Z]{10}[A-Za-z]?$/;
const TEL_RE = /^[0-9()\-#~＃ ,、或轉分機]{6,40}$/;
const LATIN_RE = /^[A-Za-z0-9 '.,()-]+$/;
// eslint-disable-next-line no-control-regex
const CTRL_RE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;

/** 中文欄位正規化：NFKC 以外不改字（院所名稱有全形括號等，NFKC 會改成半形，可接受）；去控制／零寬字元、收空白；空、超長、含 <> 回 null */
export function cleanText(v, max) {
  if (typeof v !== 'string') return null;
  const c = v.normalize('NFKC').replace(CTRL_RE, '').replace(/\s+/g, ' ').trim();
  if (!c || [...c].length > max || /[<>]/.test(c)) return null;
  return c;
}
/** 英文轉寫欄位：與 vaxmap sanitize.mjs 同一白名單（ASCII 字母數字、空白與 ' . , - ( )） */
export function cleanLatin(v, max) {
  if (typeof v !== 'string') return null;
  const c = v.replace(/\s+/g, ' ').trim();
  return c && c.length <= max && LATIN_RE.test(c) ? c : null;
}
function cleanTel(v) {
  const c = cleanText(v, 40);
  return c && TEL_RE.test(c) && /\d{6,}/.test(c.replace(/[^\d]/g, '')) ? c : null;
}
/** 預約網址：只收 https、沒有帳密、≤ 300 字 */
export function cleanHttpsUrl(v) {
  if (typeof v !== 'string' || v.length > 300) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    return u.href;
  } catch {
    return null;
  }
}
export function isIsoTime(s) {
  return typeof s === 'string' && ISO_TIME.test(s) && !Number.isNaN(Date.parse(s));
}

/**
 * 驗證一列院所；合格回傳白名單後的精簡列，不合格回傳 { error }。
 * 精簡列欄位（snapshot 與 v1/vaccine-sites/{縣市}.json 共用）：
 *   id, code, name, nameEn?, city, dist, distEn?, addr, tel, lat, lng, hours[7], stock{productId:0|1}, apptTel?, apptUrl?
 * note、addrEn、cityEn 不收（cityEn 由縣市主檔給；addrEn 與 note 在清單用不到，要看完整資訊就開地圖）。
 */
export function validateSite(h, cityNames) {
  if (!h || typeof h !== 'object' || Array.isArray(h)) return { error: '不是物件' };
  if (!Number.isSafeInteger(h.id) || h.id <= 0 || h.id > 9999999999) return { error: 'id 不是 1–10 位正整數' };
  if (typeof h.code !== 'string' || !CODE_RE.test(h.code)) return { error: 'code 不是 10 碼醫事機構代碼（分院區可加 1 個英文字母）' };
  const name = cleanText(h.name, 80);
  if (!name) return { error: 'name 不合法' };
  if (typeof h.city !== 'string' || !cityNames.has(h.city)) return { error: `city 不是 22 縣市之一：${String(h.city).slice(0, 10)}` };
  const dist = cleanText(h.dist, 20);
  if (!dist) return { error: 'dist 不合法' };
  const addr = cleanText(h.addr, 160);
  if (!addr) return { error: 'addr 不合法' };
  const tel = cleanTel(h.tel);
  if (!tel) return { error: 'tel 不合法' };
  const { latMin, latMax, lngMin, lngMax } = TW_BOUNDS;
  if (typeof h.lat !== 'number' || !Number.isFinite(h.lat) || h.lat < latMin || h.lat > latMax) return { error: 'lat 不在臺灣範圍' };
  if (typeof h.lng !== 'number' || !Number.isFinite(h.lng) || h.lng < lngMin || h.lng > lngMax) return { error: 'lng 不在臺灣範圍' };
  if (!Array.isArray(h.hours) || h.hours.length !== 7 || !h.hours.every((x) => Number.isInteger(x) && x >= 0 && x <= 7)) return { error: 'hours 不是 7 個 0–7 的整數' };
  if (!h.stock || typeof h.stock !== 'object' || Array.isArray(h.stock)) return { error: 'stock 不是物件' };
  const stock = {};
  for (const [k, v] of Object.entries(h.stock)) {
    if (!PRODUCTS.includes(k)) return { error: `stock 有未知品項：${k.slice(0, 20)}` };
    if (v !== 0 && v !== 1) return { error: `stock.${k} 不是 0 或 1` };
    stock[k] = v;
  }
  if (!Object.keys(stock).length) return { error: 'stock 沒有任何品項' };
  const out = { id: h.id, code: h.code, name, city: h.city, dist, addr, tel, lat: Math.round(h.lat * 1e6) / 1e6, lng: Math.round(h.lng * 1e6) / 1e6, hours: [...h.hours], stock };
  // 選填：不合格就丟掉該欄位（與 vaxmap sanitize.mjs 相同），不拒收整列
  const nameEn = cleanLatin(h.nameEn, 160);
  if (nameEn) out.nameEn = nameEn;
  const distEn = cleanLatin(h.distEn, 40);
  if (distEn) out.distEn = distEn;
  if (h.apptTel != null) {
    const t = cleanTel(h.apptTel);
    if (t && t !== tel) out.apptTel = t;
  }
  if (h.apptUrl != null) {
    const u = cleanHttpsUrl(h.apptUrl);
    if (u) out.apptUrl = u;
  }
  return { value: out };
}

/**
 * 驗證整份 hospitals.json。回傳 { ok, errors, value: { generatedAt, source, sites, dropped, droppedSample } }。
 * 列層級的問題只丟掉該列（dropped 計數、droppedSample 前 10 個原因）；整份層級的問題（meta、筆數不足）⇒ ok:false。
 */
export function validateHospitals(raw, { cityNames, minCount = MIN_COUNT } = {}) {
  const errors = [];
  const names = cityNames instanceof Set ? cityNames : new Set(cityNames ?? []);
  if (names.size !== 22) errors.push(`縣市主檔應有 22 個縣市（現在 ${names.size}）`);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, errors: ['hospitals.json 不是物件'], value: null };
  const meta = raw.meta;
  if (!meta || typeof meta !== 'object') errors.push('meta 不是物件');
  else if (!isIsoTime(meta.generatedAt)) errors.push(`meta.generatedAt 不是 ISO 時間：${String(meta.generatedAt).slice(0, 40)}`);
  const source = typeof meta?.source === 'string' && /^https:\/\/[\w.-]+(\/[\w./-]*)?$/.test(meta.source) ? meta.source : null;
  if (!Array.isArray(raw.hospitals)) errors.push('hospitals 不是陣列');
  else if (raw.hospitals.length > MAX_ROWS) errors.push(`hospitals 有 ${raw.hospitals.length} 筆，超過 ${MAX_ROWS}`);
  if (errors.length) return { ok: false, errors, value: null };
  const sites = [];
  const seen = new Set();
  let dropped = 0;
  const droppedSample = [];
  for (const [i, h] of raw.hospitals.entries()) {
    const r = validateSite(h, names);
    if (r.value && seen.has(r.value.id)) r.error = `id 重複：${r.value.id}`;
    if (r.error) {
      dropped++;
      if (droppedSample.length < 10) droppedSample.push(`#${i}：${r.error}`);
      continue;
    }
    seen.add(r.value.id);
    sites.push(r.value);
  }
  if (sites.length < minCount) errors.push(`有效院所 ${sites.length} 家，少於下限 ${minCount}（丟棄 ${dropped} 列）`);
  const value = { generatedAt: new Date(Date.parse(meta.generatedAt)).toISOString(), source, sites, dropped, droppedSample };
  return { ok: errors.length === 0, errors, value: errors.length ? null : value };
}

/** 驗證後組快照；不合格丟出 Error */
export function buildSnapshot({ raw, cityNames, sourceUrl, fetchedAt, minCount }) {
  const v = validateHospitals(raw, { cityNames, minCount });
  if (!v.ok) {
    const e = new Error(`驗證失敗：${v.errors.slice(0, 5).join('；')}`);
    e.errors = v.errors;
    throw e;
  }
  if (Date.parse(v.value.generatedAt) > Date.parse(fetchedAt) + 3600e3) throw new Error(`meta.generatedAt ${v.value.generatedAt} 晚於抓取時間 ${fetchedAt}`);
  const { generatedAt, source, sites, dropped, droppedSample } = v.value;
  sites.sort((a, b) => a.id - b.id); // 穩定順序：git diff 只顯示真的變動的列
  return { schema: 1, label: LABEL, mode: 'live', fetchedAt, sourceUrl, generatedAt, source, count: sites.length, dropped, droppedSample, sites };
}

/** 依序嘗試每個網址，第一個抓得到且驗證通過的就回傳；全部失敗丟出 Error（err.attempts） */
export async function fetchVaxmap({ urls, cityNames, fetchImpl = fetch, now = () => new Date().toISOString(), timeoutMs = TIMEOUT_MS, minCount } = {}) {
  const attempts = [];
  for (const url of urls.filter(Boolean)) {
    try {
      const text = await fetchTextCapped(url, MAX_BYTES, { fetchImpl, timeoutMs });
      let raw;
      try {
        raw = JSON.parse(text.replace(/^\uFEFF/, ''));
      } catch (e) {
        throw new Error(`不是 JSON（${e.message}）`);
      }
      return { snapshot: buildSnapshot({ raw, cityNames, sourceUrl: url, fetchedAt: now(), minCount }), attempts };
    } catch (e) {
      attempts.push({ url, error: String(e?.name === 'AbortError' ? '逾時' : (e?.message ?? e)).slice(0, 300) });
    }
  }
  const err = new Error(attempts.map((a) => `${a.url}：${a.error}`).join('；') || '沒有可用的資料網址');
  err.attempts = attempts;
  throw err;
}

export function readSnapshot(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, SNAPSHOT_FILE), 'utf8'));
  } catch {
    return null;
  }
}

/** 寫快照：外層欄位照常縮排，sites 一列一行（5,000 列的檔案 diff 才看得懂、也比縮排版小一半） */
export function writeSnapshotFile(file, snap) {
  const { sites = [], ...head } = snap;
  const body = JSON.stringify({ ...head, sites: [] }, null, 2).replace(/"sites": \[\]\n\}$/, '');
  const rows = sites.map((s) => `    ${JSON.stringify(s)}`).join(',\n');
  fs.writeFileSync(file, `${body}"sites": [${rows ? `\n${rows}\n  ` : ''}]\n}\n`);
}

/** fetch-data 的進入點：成功寫快照；失敗保留既有快照＋lastLiveAttempt；從沒有快照寫 mode:'missing'。一律不丟例外 */
export async function importVaxmap({ config, counties, snapshotsDir, dry = false, fetchImpl = fetch, now = () => new Date().toISOString(), logger = console.log, timeoutMs = TIMEOUT_MS, minCount } = {}) {
  const urls = [config.vaxmapDataUrl, config.vaxmapRawDataUrl];
  const file = path.join(snapshotsDir, SNAPSHOT_FILE);
  const cityNames = new Set((counties ?? []).map((c) => c.name));
  try {
    const { snapshot, attempts } = await fetchVaxmap({ urls, cityNames, fetchImpl, now, timeoutMs, minCount });
    for (const a of attempts) logger(`  ${a.url} 失敗（${a.error}），改用下一個來源`);
    logger(`✓ ${LABEL}：${snapshot.count} 家（丟棄 ${snapshot.dropped} 列），資料時間 ${snapshot.generatedAt} ← ${snapshot.sourceUrl}`);
    for (const d of snapshot.droppedSample.slice(0, 3)) logger(`  丟棄 ${d}`);
    if (dry) {
      logger(`(dry) 不寫入 ${SNAPSHOT_FILE}`);
      return { ok: true, snapshot };
    }
    fs.mkdirSync(snapshotsDir, { recursive: true });
    writeSnapshotFile(file, snapshot);
    return { ok: true, snapshot };
  } catch (e) {
    const prev = readSnapshot(snapshotsDir);
    logger(`✗ ${LABEL}（${e.message}）→ ${prev ? '沿用既有快照' : '建立空快照'}`);
    if (!dry) {
      fs.mkdirSync(snapshotsDir, { recursive: true });
      const attempt = { at: now(), ok: false, reason: String(e.message).slice(0, 600) };
      const out = prev
        ? { ...prev, lastLiveAttempt: attempt }
        : { schema: 1, label: LABEL, mode: 'missing', fetchedAt: null, sourceUrl: null, generatedAt: null, source: null, count: 0, dropped: 0, droppedSample: [], lastLiveAttempt: attempt, note: '尚無快照；請在可連外環境執行 node scripts/fetch-data.mjs --vaxmap', sites: [] };
      writeSnapshotFile(file, out);
    }
    return { ok: false, error: e.message };
  }
}

/**
 * 建置時的狀態（資料目錄、開發者頁用；元件本身在瀏覽器以真實時間再判一次）。
 * 回傳 { state: 'ok'|'stale'|'missing', ageHours }；now 用 site.now（真實時間，不受 BUILD_TODAY 影響）。
 */
export function vaccineSitesState(snap, { now, maxAgeHours = 36 } = {}) {
  if (!snap || !Array.isArray(snap.sites) || !snap.sites.length || !snap.generatedAt) return { state: 'missing', ageHours: null };
  const ageHours = Math.round(((Number(now) - Date.parse(snap.generatedAt)) / 3600e3) * 10) / 10;
  return { state: isFresh(snap.generatedAt, now, maxAgeHours) ? 'ok' : 'stale', ageHours };
}

/** 縣市檔的一列（不含 city：檔案本身就是一個縣市） */
const rowOf = (s) => {
  const { city: _city, ...rest } = s;
  void _city;
  return rest;
};

/**
 * 快照 → v1/vaccine-sites/ 的輸出：{ summary, files: { [code]: data } }。
 * summary 與縣市檔的 data 契約見 scripts/lib/openapi.mjs 的 VaccineSitesSummary／VaccineSitesCounty。
 * 計數用的「現在」是 now（建置時間）；但「今天有看診」會隨時間變，元件在瀏覽器以真實時間重算，summary 只放與時間無關的計數。
 */
export function buildSiteOutputs(snap, { counties, now, maxAgeHours = 36 } = {}) {
  const st = vaccineSitesState(snap, { now, maxAgeHours });
  const sites = st.state === 'missing' ? [] : snap.sites;
  const byCity = new Map();
  for (const s of sites) {
    if (!byCity.has(s.city)) byCity.set(s.city, []);
    byCity.get(s.city).push(s);
  }
  const zero = () => Object.fromEntries(GROUPS.map((g) => [g, 0]));
  const offer = zero(),
    stocked = zero();
  const byCounty = {};
  const files = {};
  for (const c of counties ?? []) {
    const list = (byCity.get(c.name) ?? []).slice().sort((a, b) => a.id - b.id);
    const o = zero(),
      k = zero();
    for (const s of list)
      for (const g of GROUPS) {
        if (offers(s, g)) o[g]++;
        if (inStock(s, g)) k[g]++;
      }
    for (const g of GROUPS) {
      offer[g] += o[g];
      stocked[g] += k[g];
    }
    // center：該縣市院所座標平均（小數 3 位≈100 公尺）。「用我的位置」但還沒選縣市時，瀏覽器用它挑最近的縣市（座標不離開瀏覽器）
    const center = list.length ? [Math.round((list.reduce((a, s) => a + s.lat, 0) / list.length) * 1e3) / 1e3, Math.round((list.reduce((a, s) => a + s.lng, 0) / list.length) * 1e3) / 1e3] : null;
    byCounty[c.code] = { name: c.name, nameEn: c.nameEn, count: list.length, offer: o, inStock: k, center, path: list.length ? `/v1/vaccine-sites/${c.code}.json` : null };
    if (list.length) files[c.code] = { code: c.code, name: c.name, nameEn: c.nameEn, generatedAt: snap.generatedAt, count: list.length, sites: list.map(rowOf) };
  }
  const summary = {
    mode: st.state === 'missing' ? 'missing' : snap.mode === 'live' && !snap.lastLiveAttempt ? 'live' : 'kept',
    state: st.state,
    generatedAt: st.state === 'missing' ? null : snap.generatedAt,
    fetchedAt: snap?.fetchedAt ?? null,
    maxAgeHours,
    source: snap?.source ?? null,
    sourceUrl: snap?.sourceUrl ?? null,
    count: sites.length,
    groups: GROUP_PRODUCTS,
    offer,
    inStock: stocked,
    byCounty,
  };
  return { summary, files, state: st };
}
