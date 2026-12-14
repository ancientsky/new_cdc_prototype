// 第八十輪（docs/map-integration.md §2）：把「我的縣市」帶進頁面上既有的地圖深連結。
//
// 為什麼在 client 改 href：疫苗頁、登革熱頁、答案頁、導覽選單的地圖連結都是建置時產生的靜態 HTML（沒有 JS 也能點），
// 但縣市是使用者在瀏覽器選的（localStorage），建置時不可能知道；載入後與縣市變更時才補上 city= / county=，
// 沒有 JS 或沒選縣市時連結維持原樣（全國視圖）。
//
// 規則：
//   - 疫苗地圖（狀態在 hash，例 #g=flu&lang=en）：沒有 city 才加 city=<縣市名>；資訊頁 info.html 不加。
//   - 登革熱地圖（hash 路由 #/map?lang=en）：只有 map／vector／trends 三種視圖加 county=<5 碼>；已有 county 不動。
//   - 冪等：第一次改寫時把原始 href 存在 data-county-orig；之後縣市改變一律從原始 href 重算（不會越疊越長），清除縣市就還原。
//   - 絕不覆寫連結本來就帶的 city／county（例：登革熱小卡的「高雄市本土病例」鄉鎮連結）。
import { getCounty, onCountyChange } from './county-pref.js';
import { withCity, withCounty } from './answer/route-county.js';

// client 讀不到 site.config；與 answer/structured.js 同值（tests/round80-county.test.mjs 逐一比對），頁面可用 window.CDC.config 覆寫
export const VAXMAP_BASE = 'https://ancientsky.github.io/vaxmap-next/';
export const DENGUEMAP_BASE = 'https://ancientsky.github.io/denguemap/';
const DENGUE_VIEWS = /^#\/(?:map|vector|trends)(?:\?|$)/;

const cfg = () => globalThis.CDC?.config ?? {};

/**
 * 純函式：某個連結在某縣市下應該長怎樣。不是地圖連結或不適用就原樣回傳。
 * @param {string} href 原始 href
 * @param {{code:string,name:string}|null} county
 */
export function countyHref(href, county) {
  if (!county || typeof href !== 'string') return href;
  const vax = cfg().vaxmapUrl || VAXMAP_BASE;
  const dm = cfg().denguemapUrl || DENGUEMAP_BASE;
  if (href.startsWith(vax)) {
    const rest = href.slice(vax.length);
    return rest === '' || rest.startsWith('#') ? withCity(href, county) : href;
  }
  if (href.startsWith(dm)) {
    const rest = href.slice(dm.length);
    return DENGUE_VIEWS.test(rest.replace(/^\?[^#]*/, '')) ? withCounty(href, county) : href;
  }
  return href;
}

/** 改寫 root 底下所有地圖連結；county 為 null 時還原。回傳被改動的連結數 */
export function rewriteLinks(root, county) {
  let n = 0;
  for (const a of root.querySelectorAll('a[href]')) {
    const had = a.dataset.countyOrig;
    const orig = had ?? a.getAttribute('href');
    const next = countyHref(orig, county);
    if (next === orig) {
      // 沒有縣市或不適用：先前改寫過的還原，其餘完全不碰
      if (had != null) { a.setAttribute('href', orig); a.removeAttribute('data-county-orig'); }
      continue;
    }
    if (had == null) a.dataset.countyOrig = orig;
    if (a.getAttribute('href') === next) continue; // 已經是這個縣市的連結：冪等，不重寫
    a.setAttribute('href', next);
    n++;
  }
  return n;
}

export function initCountyLinks(root = document) {
  rewriteLinks(root, getCounty());
  return onCountyChange((c) => rewriteLinks(root, c));
}

if (typeof document !== 'undefined' && document.documentElement && !globalThis.__cdcCountyLinksNoAuto) initCountyLinks();
