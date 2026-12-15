// 第八十輪（docs/map-integration.md §2「問答懂縣市」）：從問句抽出縣市，讓「查附近接種點」帶 city=、登革熱地圖鈕帶 county=。
//
// 為什麼是 route 而不是放進 core.js：引擎提問後合計預算只剩不到 1 KB 餘裕，縣市抽取只有疫苗與登革熱兩種意圖用得到，
// 所以比照第四十九輪的回答分支，問句帶縣市字樣時才 import()（core.js 的 COUNTY_HINT 先擋掉絕大多數問題）。
// 縣市表不內建：來自 deps.counties 或 window.CDC.counties（content/master/counties.json 建置時注入），避免兩份資料。
//
// 規則：
//   1. 名稱、別名、「台→臺」正規化後做最長優先的子字串比對（「新北」先於「北」，「臺北市」先於「臺北」）。
//   2. 同名縣與市（嘉義市／嘉義縣、新竹市／新竹縣）只寫「嘉義」「新竹」時不猜，回 null（給全國）；寫了「市」或「縣」才算。
//   3. 沒有縣市字樣、或同一句出現兩個不同縣市（「臺北到高雄」）⇒ null：不知道使用者要哪一個就不替他選。

const norm = (s) => String(s ?? '').replace(/台/g, '臺');

/** 同名縣市的「裸名」（去掉市／縣）：只出現裸名時視為有歧義 */
function bareNames(counties) {
  const count = new Map();
  for (const c of counties) {
    const b = norm(c.name).replace(/[市縣]$/, '');
    count.set(b, (count.get(b) ?? 0) + 1);
  }
  return new Set([...count].filter(([, n]) => n > 1).map(([b]) => b));
}

/**
 * @param {string} query 使用者問句
 * @param {{code:string,name:string,aliases?:string[]}[]} counties
 * @returns {{code:string,name:string}|null}
 */
export function countyOf(query, counties) {
  const q = norm(query);
  if (!q || !Array.isArray(counties) || !counties.length) return null;
  const ambiguous = bareNames(counties);
  const keys = [];
  for (const c of counties) {
    for (const n of [c.name, ...(c.aliases ?? [])]) {
      const k = norm(n);
      if (k && !ambiguous.has(k)) keys.push([k, c]);
    }
  }
  keys.sort((a, b) => b[0].length - a[0].length);
  const hit = new Map();
  let rest = q;
  for (const [k, c] of keys) {
    if (rest.includes(k)) {
      hit.set(c.code, c);
      rest = rest.split(k).join('\u0000'); // 已被較長名稱吃掉的字不再比對（「新北」之後不會再中「北」之類的短別名）
    }
  }
  return hit.size === 1 ? [...hit.values()][0] : null;
}

/** 疫苗地圖連結（state 在 hash）：還沒有 city 才加；回傳新字串，不動原本的 */
export function withCity(href, county) {
  if (!county || /[#&]city=/.test(href)) return href;
  return href + (href.includes('#') ? '&' : '#') + 'city=' + encodeURIComponent(county.name);
}

/** 登革熱地圖連結（hash 路由 #/map?lang=en）：加 county= */
export function withCounty(href, county) {
  if (!county || /[?&]county=/.test(href)) return href;
  return href + (href.includes('?') ? '&' : '?') + 'county=' + county.code;
}

const VAX = 'https://ancientsky.github.io/vaxmap-next/';
const DM = 'https://ancientsky.github.io/denguemap/';
/** 答案動作的連結帶縣市：只動疫苗地圖主頁（不含 info.html）與登革熱地圖，其餘連結原樣 */
export function retarget(href, county) {
  const cfg = globalThis.CDC?.config ?? {};
  const v = cfg.vaxmapUrl || VAX;
  const d = cfg.denguemapUrl || DM;
  if (href.startsWith(v) && (href.length === v.length || href[v.length] === '#')) return withCity(href, county);
  return href.startsWith(d) ? withCounty(href, county) : href;
}

/** 頁面版面的縣市資料島（#cdc-counties）；第八十輪：答案引擎頁 JS 預算已滿，ui.js 不先讀，改由這個 lazy route 自己讀 */
function pageCounties() {
  try {
    return JSON.parse(globalThis.document?.getElementById('cdc-counties')?.textContent || '[]');
  } catch {
    return [];
  }
}

/** 動作清單裡的地圖連結帶上問句的縣市（原地修改並回傳）；縣市表優先用引擎 deps，沒有就用頁面注入的 window.CDC.counties */
export function apply(actions, query, counties) {
  const c = countyOf(query, counties?.length ? counties : pageCounties());
  if (c) for (const x of actions) x.href = retarget(x.href, c);
  return actions;
}

export default function createCountyRoute() {
  return { countyOf, retarget, apply };
}
