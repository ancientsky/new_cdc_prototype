// 第八十三輪（docs/map-integration.md §2.6）：嵌入的疫苗地圖與「我的縣市」雙向同步（vaxmap-next PR #17 的 postMessage 訊息）。
//
// 為什麼另寫一支而不併進 denguemap-sync.js：兩張地圖的訊息格式不同——登革熱地圖用 5 碼代碼（county），
// 疫苗地圖用中文縣市名（city，臺字寫法，與 content/master/counties.json 的 name 相同）且以空字串代表全部縣市；
// 硬併成一支要在每個判斷裡分支，反而難讀。兩支的「同步規則」刻意一致，改一邊請對照另一邊。
//   本站 → 地圖：{ type: 'vaxmap:set', city: '高雄市' | '' }                       切換縣市，不重載 iframe
//   地圖 → 本站：{ type: 'vaxmap:state', city, dist, groups, products, today, stock, id }  載入後與每次篩選改變（不含座標）
//
// 同步規則（與 denguemap-sync.js 相同）：
//   - 只認標了 data-vx-sync 的 iframe；event.source 必須是該 iframe、event.origin 必須是該 iframe 網址的 origin；
//     送出時 targetOrigin 也用該 origin，絕不用 '*'。地圖那邊另有白名單（vaxmap public/js/config.js），兩邊都要放行才通。
//   - 地圖第一次回報：iframe 網址本來沒帶 city、而讀者已選縣市 ⇒ 送 set；網址本來帶 city 就尊重它。
//     （county-links.js 通常已經把 city 補進連結，所以多半不必送；這條是給「選縣市前就開面板、之後才選」等情況。）
//   - 之後地圖回報的縣市（使用者在地圖裡換縣市）⇒ 寫入「我的縣市」。地圖選「全部縣市」（city: ''）不清除偏好。
//   - 本站偏好改變 ⇒ 對每個已回報過的地圖送 set；與地圖最後回報的相同就不送（防迴圈）。
//   - 地圖載入完成前送的 set 會被丟掉，所以一律等該 iframe 第一則 state 才送。
import { counties, countyByCode, getCounty, setCounty, onCountyChange } from './county-pref.js';

export const MSG_SET = 'vaxmap:set';
export const MSG_STATE = 'vaxmap:state';

/** 縣市名 → 縣市物件（只認主檔的正式名稱，「台北市」等別名不收：地圖送的一定是正式名稱） */
export function countyByName(name, list = counties()) {
  return typeof name === 'string' && name ? (list.find((c) => c.name === name) ?? null) : null;
}

/** 純函式：驗證地圖送來的 state；只取 city。city 必須是空字串或主檔縣市名，否則整則不收 */
export function parseState(data, list = counties()) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.type !== MSG_STATE) return null;
  const { city } = data;
  if (typeof city !== 'string') return null;
  if (city !== '' && !countyByName(city, list)) return null;
  return { city };
}

/** 純函式：iframe 網址的 hash（#g=flu&city=…）是否本來就指定縣市 */
export function srcHasCity(src) {
  try {
    return !!new URLSearchParams(new URL(src).hash.slice(1)).get('city');
  } catch {
    return false;
  }
}

/**
 * 純函式：收到一則 state 後要做什麼。
 * @param {{city:string}} st 地圖回報（city 已驗證）
 * @param {{first:boolean, srcCity:boolean, pref:{code:string,name:string}|null}} ctx
 * @returns {{send?: string, adopt?: string}} send＝要送給地圖的縣市名；adopt＝要寫入偏好的 5 碼代碼
 */
export function decide(st, { first, srcCity, pref }, list = counties()) {
  if (first) return !srcCity && pref && st.city !== pref.name ? { send: pref.name } : {};
  if (st.city && st.city !== pref?.name) {
    const c = countyByName(st.city, list);
    return c ? { adopt: c.code } : {};
  }
  return {};
}

/** @type {WeakMap<HTMLIFrameElement, {origin:string, src:string, ready:boolean, last:string|null}>} */
const frames = new WeakMap();

function info(f) {
  const src = f.src || f.getAttribute('src') || '';
  let rec = frames.get(f);
  if (!rec || rec.src !== src) {
    let origin = '';
    try {
      const u = new URL(src, location.href);
      if (u.protocol === 'https:' || u.protocol === 'http:') origin = u.origin;
    } catch {
      /* 壞網址：不同步 */
    }
    rec = { origin, src, ready: false, last: null };
    frames.set(f, rec);
  }
  return rec;
}

function post(f, rec, city) {
  if (!rec.origin || !f.contentWindow) return;
  try {
    f.contentWindow.postMessage({ type: MSG_SET, city }, rec.origin);
    rec.last = city; // 地圖收到後會回一則 state；先記下，避免回覆前本站又送一次
  } catch {
    /* iframe 正在卸載 */
  }
}

function onMessage(ev) {
  if (!ev.source) return;
  const f = [...document.querySelectorAll('iframe[data-vx-sync]')].find((x) => x.contentWindow === ev.source);
  if (!f) return;
  const rec = info(f);
  if (!rec.origin || ev.origin !== rec.origin) return;
  const st = parseState(ev.data);
  if (!st) return;
  const first = !rec.ready;
  rec.ready = true;
  rec.last = st.city;
  const d = decide(st, { first, srcCity: srcHasCity(rec.src), pref: getCounty() });
  if (d.send) post(f, rec, d.send);
  if (d.adopt && countyByCode(d.adopt)) setCounty(d.adopt);
}

function onPref(c) {
  if (!c?.name) return; // 清除偏好不把地圖拉回全部縣市
  for (const f of document.querySelectorAll('iframe[data-vx-sync]')) {
    const rec = info(f);
    if (!rec.ready || rec.last === c.name) continue;
    post(f, rec, c.name);
  }
}

export function initVaxmapSync() {
  addEventListener('message', onMessage);
  return onCountyChange(onPref);
}

if (typeof document !== 'undefined' && document.documentElement && !globalThis.__cdcVxSyncNoAuto) initVaxmapSync();
