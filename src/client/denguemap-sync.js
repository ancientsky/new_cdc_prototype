// 第八十二輪（docs/map-integration.md §2.5）：嵌入的登革熱地圖與「我的縣市」雙向同步（denguemap PR #21 的 postMessage 訊息）。
//
// 為什麼要這支：地圖面板（map-sheet.js）與登革熱專區的內嵌地圖（_denguemap.mjs 的 c-dmembed）的 iframe 網址是建置時產生的，
// county-links.js 只改寫 <a href>，iframe 載入後縣市就跟本站脫鉤。地圖那邊（denguemap src/lib/bridge.ts）提供：
//   本站 → 地圖：{ type: 'denguemap:set', county: '64000' | null }       切換縣市，不重載 iframe
//   地圖 → 本站：{ type: 'denguemap:state', view, county, caseType }    載入後一次、使用者換頁／縣市／病例類別、回覆 set
//   地圖 → 本站：{ type: 'denguemap:height', px }                        只在內容頁送；本站 iframe 高度固定，忽略
// 病例類別欄位叫 caseType（訊息類型已占用 type）。
//
// 同步規則（為什麼這樣定）：
//   - 只認標了 data-dm-sync 的 iframe；訊息必須 event.source === 該 iframe.contentWindow 且 event.origin === 該 iframe 網址的 origin，
//     送出時 targetOrigin 也用該 origin，絕不用 '*'（別的網站或頁面上其他 iframe 不能改本站偏好，也收不到本站的縣市）。
//   - 地圖第一次回報（iframe 剛載入）時：iframe 網址本來沒帶 county、而讀者已選縣市 ⇒ 送 set，讓地圖跟上本站偏好；
//     網址本來就帶 county（例如指定鄉鎮的連結）就尊重那個縣市，不覆蓋。
//   - 之後地圖回報的縣市（使用者在地圖裡換縣市）⇒ 寫入「我的縣市」，本頁小卡、連結、接種點清單透過 cdc:county 事件一起更新。
//     地圖選「全國」（county: null）不清除偏好：「我的縣市」是讀者在本站設定的，看一下全國不代表要取消。
//   - 本站偏好改變（頁首選單、小卡、別的分頁）⇒ 對每個已回報過、且在有縣市篩選視圖（map／vector／trends）的地圖送 set。
//   - 防迴圈：與地圖最後回報的縣市相同就不送；與目前偏好相同就不寫。
//   - 地圖載入完成前送的 set 會被丟掉，所以一律等該 iframe 第一則 state 才送。
import { countyByCode, getCounty, setCounty, onCountyChange } from './county-pref.js';

export const MSG_SET = 'denguemap:set';
export const MSG_STATE = 'denguemap:state';
const COUNTY_VIEWS = new Set(['map', 'vector', 'trends', 'forecast']);
const VIEWS = new Set(['map', 'clusters', 'vector', 'trends', 'imported', 'about', 'forecast']);
const CASE_TYPES = new Set(['local', 'imported', 'all']);
const COUNTY_RE = /^\d{5}$/;

/** 純函式：驗證地圖送來的 state；不合格回 null（多餘欄位忽略，只取需要的三個） */
export function parseState(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.type !== MSG_STATE) return null;
  const { view, county, caseType } = data;
  if (typeof view !== 'string' || !VIEWS.has(view)) return null;
  if (!(county === null || (typeof county === 'string' && COUNTY_RE.test(county)))) return null;
  if (!(caseType === null || (typeof caseType === 'string' && CASE_TYPES.has(caseType)))) return null;
  return { view, county, caseType };
}

/** 純函式：iframe 網址（hash 路由 #/map?county=…）是否本來就指定縣市 */
export function srcHasCounty(src) {
  try {
    const u = new URL(src);
    return /[?&]county=\d{5}(?:&|$)/.test(u.hash) || /^\d{5}$/.test(u.searchParams.get('county') ?? '');
  } catch {
    return false;
  }
}

/**
 * 純函式：收到一則 state 後要做什麼。
 * @param {{view:string,county:string|null}} st 地圖回報
 * @param {{first:boolean, srcCounty:boolean, pref:string|null}} ctx first＝這個 iframe 的第一則；srcCounty＝iframe 網址本來帶 county；pref＝目前偏好
 * @returns {{send?: string|null, adopt?: string}} send＝要送給地圖的縣市；adopt＝要寫入偏好的縣市
 */
export function decide(st, { first, srcCounty, pref }) {
  if (!COUNTY_VIEWS.has(st.view)) return {};
  if (first) return !srcCounty && pref && st.county !== pref ? { send: pref } : {};
  if (st.county && st.county !== pref) return { adopt: st.county };
  return {};
}

/** @type {WeakMap<HTMLIFrameElement, {origin:string, src:string, ready:boolean, last:{view:string,county:string|null}|null}>} */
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
    rec = { origin, src, ready: false, last: null }; // 網址換了（專區分頁切換）⇒ 視為新載入
    frames.set(f, rec);
  }
  return rec;
}

function post(f, rec, county) {
  if (!rec.origin || !f.contentWindow) return;
  try {
    f.contentWindow.postMessage({ type: MSG_SET, county }, rec.origin);
  } catch {
    /* iframe 正在卸載 */
  }
}

function onMessage(ev) {
  if (!ev.source) return;
  const f = [...document.querySelectorAll('iframe[data-dm-sync]')].find((x) => x.contentWindow === ev.source);
  if (!f) return;
  const rec = info(f);
  if (!rec.origin || ev.origin !== rec.origin) return;
  const st = parseState(ev.data);
  if (!st) return;
  const first = !rec.ready;
  rec.ready = true;
  rec.last = st;
  const d = decide(st, { first, srcCounty: srcHasCounty(rec.src), pref: getCounty()?.code ?? null });
  if (d.send) post(f, rec, d.send);
  if (d.adopt && countyByCode(d.adopt)) setCounty(d.adopt);
}

function onPref(c) {
  const code = c?.code ?? null;
  if (!code) return; // 清除偏好不把地圖拉回全國：地圖上正在看的縣市由讀者自己決定
  for (const f of document.querySelectorAll('iframe[data-dm-sync]')) {
    const rec = info(f);
    if (!rec.ready || !rec.last || !COUNTY_VIEWS.has(rec.last.view) || rec.last.county === code) continue;
    post(f, rec, code);
  }
}

export function initDenguemapSync() {
  addEventListener('message', onMessage);
  return onCountyChange(onPref);
}

if (typeof document !== 'undefined' && document.documentElement && !globalThis.__cdcDmSyncNoAuto) initDenguemapSync();
