// 「我的縣市」偏好（第八十輪，docs/map-integration.md §2）。
//
// 為什麼：登革熱地圖用 5 碼縣市代碼（county=64000），疫苗地圖用中文縣市名（city=高雄市）；
// 民眾只該選一次縣市，之後本站所有地圖入口、接種點清單、登革熱小卡都帶同一個縣市。
// 只存縣市代碼（5 碼），不存座標、不存行政區：縣市粒度不足以識別個人，可以放 localStorage；
// 「用我的位置」算出的座標只在記憶體裡用來排序，從不寫入、從不送出。
//
// 縣市表在建置時由 content/master/counties.json 注入 window.CDC.counties（見 _partials.mjs）；
// 這支只處理讀寫與事件，不內建縣市表，避免兩份資料。

const KEY = 'cdc.county';
const EVENT = 'cdc:county';

/** @returns {{code:string,name:string,nameEn:string,aliases?:string[]}[]} */
export function counties() {
  const g = /** @type {any} */ (globalThis);
  // ui.js 會先把版面資料島（#cdc-counties）讀進 window.CDC.counties；本模組比 ui.js 早被執行時（測試、獨立頁）自己讀一次
  if (!Array.isArray(g.CDC?.counties) && g.document?.getElementById) {
    try {
      const el = g.document.getElementById('cdc-counties');
      if (el) (g.CDC = g.CDC || {}).counties = JSON.parse(el.textContent || '[]');
    } catch {
      /* 壞資料島：退回全國 */
    }
  }
  const list = g.CDC?.counties;
  return Array.isArray(list) ? list : [];
}

/** 5 碼代碼 → 縣市物件；不認得回 null */
export function countyByCode(code) {
  if (!/^\d{5}$/.test(String(code ?? ''))) return null;
  return counties().find((c) => c.code === code) ?? null;
}

/** 讀偏好；沒有、壞掉或 localStorage 不可用回 null */
export function getCounty() {
  try {
    return countyByCode(globalThis.localStorage?.getItem(KEY));
  } catch {
    return null;
  }
}

/** 寫偏好（null 清除）並廣播 cdc:county 事件，讓同頁所有元件同步 */
export function setCounty(code) {
  const c = code == null ? null : countyByCode(code);
  try {
    if (c) globalThis.localStorage?.setItem(KEY, c.code);
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    /* 私密模式等：只在本頁生效 */
  }
  globalThis.dispatchEvent?.(new CustomEvent(EVENT, { detail: c }));
  return c;
}

/** 訂閱變更；回傳取消函式 */
export function onCountyChange(fn) {
  const h = (e) => fn(e.detail ?? null);
  globalThis.addEventListener?.(EVENT, h);
  // 其他分頁改了也同步
  const s = (e) => {
    if (e.key === KEY) fn(getCounty());
  };
  globalThis.addEventListener?.('storage', s);
  return () => {
    globalThis.removeEventListener?.(EVENT, h);
    globalThis.removeEventListener?.('storage', s);
  };
}
