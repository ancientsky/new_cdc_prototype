// 「附近接種點」的純函式（第八十輪，docs/map-integration.md §2）。
// 瀏覽器（vaxsites.js）、建置（scripts/lib/vaxmap.mjs 的 summary）與測試共用同一份，避免「今天有沒有看診」「有沒有庫存」兩套判斷。
//
// 規則與 vaxmap-next 的 public/js/logic.js 一致（docs/DATA_SCHEMA.md「前端衍生欄位」）：
//   - hours：週一..週日 7 個位元遮罩，1＝上午 08–12、2＝下午 12–18、4＝晚上 18–22（0＝休診）；一律以 Asia/Taipei 計。
//   - 時段邊界是近似值，所以畫面寫「本時段有看診」並提醒先電洽。
//   - stock：只列「有提供」的品項；1＝有庫存、0＝有提供但目前無庫存。群組（flu／covid／pcv／antiviral）任一品項有庫存即算有庫存。
// 排序：今天有看診且有庫存 > 今天有看診 > 有庫存 > 其他；同級再依距離（使用者按了「用我的位置」）或名稱。
// 座標只在呼叫端記憶體裡傳進來，這裡不保存、不送出。

/** vaxmap 群組 → 品項 id（與 vaxmap hospitals.json 的 vaccines[].group 相同） */
export const GROUP_PRODUCTS = { flu: ['flu'], covid: ['mod_adult', 'mod_child', 'novavax'], pcv: ['pcv20', 'pcv21'], antiviral: ['antiviral'] };
export const GROUPS = Object.keys(GROUP_PRODUCTS);
export const PRODUCTS = Object.values(GROUP_PRODUCTS).flat();
/** 時段：上午 08–12 → 1、下午 12–18 → 2、晚上 18–22 → 4，其餘 0（vaxmap logic.js 的 PERIODS） */
export const BANDS = [
  { bit: 1, from: 8, to: 12 },
  { bit: 2, from: 12, to: 18 },
  { bit: 4, from: 18, to: 22 },
];
const TPE_OFFSET_MS = 8 * 3600e3; // 臺灣沒有日光節約時間，固定 UTC+8

/** 毫秒 → 臺北的 { dow（0＝週一…6＝週日，對應 hours 的索引）, hour } */
export function taipeiParts(nowMs) {
  const d = new Date(Number(nowMs) + TPE_OFFSET_MS);
  return { dow: (d.getUTCDay() + 6) % 7, hour: d.getUTCHours() };
}
/** 目前時段位元（不在任何時段回 0） */
export function bandOf(hour) {
  return BANDS.find((b) => hour >= b.from && hour < b.to)?.bit ?? 0;
}
/** 毫秒 → 臺北時間 'YYYY-MM-DD HH:mm'（資料時間顯示到分鐘） */
export function taipeiMinute(isoOrMs) {
  const t = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(String(isoOrMs ?? ''));
  if (!Number.isFinite(t)) return '';
  return new Date(t + TPE_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ');
}

const productsOf = (group) => GROUP_PRODUCTS[group] ?? [];
/** 院所有沒有提供這個群組的任一品項 */
export const offers = (site, group) => productsOf(group).some((p) => site?.stock?.[p] === 0 || site?.stock?.[p] === 1);
/** 院所這個群組有沒有任一品項有庫存 */
export const inStock = (site, group) => productsOf(group).some((p) => site?.stock?.[p] === 1);

/** 院所在 now（毫秒）的狀態：{ openToday, openNow, inStock } */
export function siteStatus(site, group, nowMs) {
  const { dow, hour } = taipeiParts(nowMs);
  const bits = Array.isArray(site?.hours) ? Number(site.hours[dow]) || 0 : 0;
  const band = bandOf(hour);
  return { openToday: bits !== 0, openNow: band !== 0 && (bits & band) !== 0, inStock: inStock(site, group) };
}

/** 兩點大圓距離（公里）；座標只在記憶體計算 */
export function distanceKm(a, b) {
  const R = 6371.0088;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 排序級距：0 今天有看診且有庫存、1 今天有看診、2 有庫存、3 其他 */
export function tierOf(st) {
  return st.openToday && st.inStock ? 0 : st.openToday ? 1 : st.inStock ? 2 : 3;
}

/**
 * 篩出提供該群組的院所並排序。回傳 [{ site, status, tier, km }]（km：有 pos 才有）。
 * opts: { group, now（毫秒）, pos?: { lat, lng }, limit? }
 */
export function rankSites(sites, { group, now, pos = null, limit = Infinity } = {}) {
  const rows = [];
  for (const site of Array.isArray(sites) ? sites : []) {
    if (!offers(site, group)) continue;
    const status = siteStatus(site, group, now);
    const row = { site, status, tier: tierOf(status), km: null };
    if (pos && Number.isFinite(site.lat) && Number.isFinite(site.lng)) row.km = distanceKm(pos, site);
    rows.push(row);
  }
  rows.sort((a, b) => a.tier - b.tier || (pos ? (a.km ?? Infinity) - (b.km ?? Infinity) : 0) || String(a.site.name).localeCompare(String(b.site.name), 'zh-Hant') || a.site.id - b.site.id);
  return rows.slice(0, limit);
}

/** 該縣市提供群組的院所數，與其中「今天有看診且有庫存」的數目 */
export function countFor(sites, group, now) {
  let all = 0,
    ready = 0;
  for (const s of Array.isArray(sites) ? sites : []) {
    if (!offers(s, group)) continue;
    all++;
    const st = siteStatus(s, group, now);
    if (st.openToday && st.inStock) ready++;
  }
  return { all, ready };
}

/** 資料時間（vaxmap meta.generatedAt）距 now 是否在 maxAgeHours 內；壞時間一律算過期 */
export function isFresh(generatedAt, nowMs, maxAgeHours = 36) {
  const t = Date.parse(String(generatedAt ?? ''));
  if (!Number.isFinite(t)) return false;
  const age = (Number(nowMs) - t) / 3600e3;
  return age <= maxAgeHours && age > -1; // 未來一小時以上也不信（時鐘或資料錯誤）
}

/** 本站語言 → vaxmap 語系（zh-TW 不帶；與 _partials.mjs 的 VAXMAP_LANG 相同） */
export const VAXMAP_LANG = { 'zh-TW': null, en: 'en', ja: 'ja', vi: 'vi', id: 'id', th: 'th', tl: 'tl' };

/**
 * vaxmap 深連結（與 _partials.mjs vaxmapLink 同一套 hash 參數與順序）。base＝vaxmapUrl（伺服器端由 data-vaxmap 給，不在 client 寫死）。
 * opts: { group, city, today, stock, id, lang }；不認得的群組丟棄、id 只收 1–10 位數字。
 */
export function vaxmapHref(base, { group, city, today, stock, id, lang } = {}) {
  const p = [];
  if (GROUPS.includes(group)) p.push(`g=${group}`);
  if (today) p.push('today=1');
  if (stock) p.push('stock=1');
  if (city) p.push(`city=${encodeURIComponent(String(city).slice(0, 20))}`);
  if (id != null && /^\d{1,10}$/.test(String(id))) p.push(`id=${id}`);
  const lg = VAXMAP_LANG[lang] ?? null;
  if (lg) p.push(`lang=${lg}`);
  return String(base) + (p.length ? `#${p.join('&')}` : '');
}

/** 電話字串 → tel: 用的號碼（取第一個號碼的數字；分機、「或」之後丟掉）；沒有數字回 '' */
export function telHref(tel) {
  const main = String(tel ?? '').split(/[#~＃或轉,、]|分機/)[0];
  const digits = main.replace(/[^\d+]/g, '');
  return digits.length >= 6 ? `tel:${digits}` : '';
}
