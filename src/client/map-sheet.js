// 地圖滑出面板（第八十輪，docs/map-integration.md §2）：a[data-map-sheet] 的一般點擊改在本站開全螢幕 <dialog>，iframe 載入地圖；
// 關掉就回到原本讀到的段落。版面（layout.mjs）在頁面含 data-map-sheet 時才載入本檔；本檔以事件委派攔截一般左鍵點擊，
// Ctrl／⌘／Shift／Alt／中鍵、沒有 JS、或本檔沒載入的頁（例如答案頁動態插入的連結）一律維持 target=_blank 開新視窗。
//
// 為什麼用面板而不是在頁面中段直接嵌地圖：地圖會吃掉捲動手勢（手機尤其明顯），每頁載入圖磚也太重；面板只在使用者要看時才載入，關掉即釋放 iframe。
// 行為：
//   - 標題、「開新視窗 ↗」（原連結）、關閉鈕；Esc（dialog 的 cancel／close）與瀏覽器返回鍵（開啟時 pushState 一筆）都能關閉。
//   - 開啟時鎖住背景捲動（html.is-mapsheet-open），關閉後還原捲動位置、焦點回到觸發的連結。
//   - iframe：sandbox 與 _denguemap.mjs 的 denguemapEmbed 相同五項；只有疫苗地圖給 allow="geolocation"（地圖自己的「我的位置」），登革熱地圖不需要。
//   - 登革熱地圖用 data-map-src（伺服器端 denguemapLink({embed:true}) 產生的嵌入網址）；疫苗地圖直接用 href。
//   - 登革熱地圖的 iframe 標 data-dm-sync（denguemap-sync.js 雙向同步縣市，第八十二輪）；疫苗地圖標 data-vx-sync、hash 加 embed=1（vaxmap-sync.js，第八十三輪）。
//   - 只接受 http(s) 網址；CSP frame-src 另外只放行兩個地圖來源（scripts/lib/emit-headers.mjs）。
// 字串不走 window.CDC.t：答案引擎頁的 JS 預算（240 KB）已滿，所以面板用的字由連結自己帶——標題 data-map-title、關閉 data-map-close、
// 「開新視窗」沿用連結原本的 title（vaxmapButton／denguemapButton 一律有）。
import { vaxmapEmbedSrc } from './vaxmap-embed.js';

export { vaxmapEmbedSrc };
const SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads';

/** @type {HTMLDialogElement|null} */
let dlg = null;
let titleEl, newWin, closeBtn, body;
/** @type {HTMLElement|null} */
let trigger = null;
let savedY = 0;
let pushed = false;
let fromPop = false;

/** 面板樣式在 maps.css（components.css 已貼近預算上限）；疫苗頁版面已載入，其他頁在這裡補一次 */
function ensureStyles() {
  if (document.querySelector('link[href*="/assets/styles/maps.css"]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = `${document.documentElement.dataset.base || ''}/assets/styles/maps.css`;
  document.head.append(l);
}
ensureStyles();

/** 面板的 iframe 網址：data-map-src（嵌入版）優先；只收 http(s) */
export function sheetSrc(a) {
  const raw = a.dataset.mapSrc || a.getAttribute('href') || '';
  try {
    const u = new URL(raw, location.href);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

function build() {
  dlg = document.createElement('dialog');
  dlg.className = 'c-mapsheet';
  dlg.setAttribute('aria-labelledby', 'mapsheet-title');
  const head = document.createElement('div');
  head.className = 'c-mapsheet__head';
  titleEl = document.createElement('h2');
  titleEl.id = 'mapsheet-title';
  titleEl.className = 'c-mapsheet__title';
  newWin = document.createElement('a');
  newWin.className = 'c-mapsheet__new';
  newWin.target = '_blank';
  newWin.rel = 'noopener';
  newWin.addEventListener('click', () => dlg?.close()); // 開到新視窗後面板就不必留著
  closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'c-mapsheet__close';
  closeBtn.addEventListener('click', () => dlg?.close());
  head.append(titleEl, newWin, closeBtn);
  body = document.createElement('div');
  body.className = 'c-mapsheet__body';
  dlg.append(head, body);
  // Esc：讓瀏覽器照常關閉 dialog（close 事件統一收尾）；Chrome 連按 Esc 可能跳過 cancel 直接 close，所以收尾一律放在 close
  dlg.addEventListener('close', onClosed);
  // 點背景（::backdrop 區域落在 dialog 本身）不關：面板是全螢幕，沒有背景可點；避免誤觸
  document.body.append(dlg);
  addEventListener('popstate', () => {
    if (dlg?.open) {
      fromPop = true;
      pushed = false;
      dlg.close();
    }
  });
}

/** 開啟面板；a 是被點的地圖連結 */
export function openMapSheet(a) {
  const src = sheetSrc(a);
  if (!src) {
    window.open(a.href, '_blank', 'noopener');
    return;
  }
  if (!dlg) build();
  if (dlg.open) dlg.close();
  trigger = a;
  savedY = scrollY;
  const kind = a.dataset.mapSheet === 'denguemap' ? 'denguemap' : 'vaxmap';
  const title = a.dataset.mapTitle || a.textContent.replace(/↗.*$/s, '').trim();
  titleEl.textContent = title;
  newWin.href = a.href;
  newWin.textContent = `${a.title || 'Open in new window'} ↗`;
  const x = document.createElement('span');
  x.setAttribute('aria-hidden', 'true');
  x.textContent = '✕ ';
  closeBtn.replaceChildren(x, a.dataset.mapClose || 'Close');
  const f = document.createElement('iframe');
  f.className = 'c-mapsheet__frame';
  f.title = title;
  // 兩張地圖都與「我的縣市」雙向同步：登革熱 data-dm-sync（denguemap-sync.js）、疫苗 data-vx-sync（vaxmap-sync.js，第八十三輪）。
  // referrer 只送來源（origin，不含路徑），地圖才知道父頁是誰、可以回報（Firefox 沒有 location.ancestorOrigins）。
  f.setAttribute('referrerpolicy', 'strict-origin');
  if (kind === 'denguemap') f.dataset.dmSync = '';
  else f.dataset.vxSync = '';
  f.setAttribute('sandbox', SANDBOX);
  f.setAttribute('allow', kind === 'vaxmap' ? 'geolocation; fullscreen' : 'fullscreen');
  // 疫苗地圖：hash 加 embed=1 進嵌入模式（只剩搜尋、篩選、地圖、清單；vaxmap docs/EMBEDDING.md）。「開新視窗」仍是原連結（完整版）。
  f.src = kind === 'vaxmap' ? vaxmapEmbedSrc(src) : src;
  body.replaceChildren(f);
  document.documentElement.classList.add('is-mapsheet-open');
  dlg.showModal();
  closeBtn.focus();
  try {
    history.pushState({ ...(history.state ?? {}), mapSheet: true }, '');
    pushed = true;
  } catch {
    pushed = false;
  }
}

function onClosed() {
  body.replaceChildren(); // 釋放 iframe（地圖、圖磚、定位權限）
  document.documentElement.classList.remove('is-mapsheet-open');
  scrollTo({ top: savedY, behavior: 'auto' });
  if (pushed && !fromPop) {
    pushed = false;
    history.back();
  }
  fromPop = false;
  const t = trigger;
  trigger = null;
  if (t?.isConnected) t.focus({ preventScroll: true });
}

export const isMapSheetOpen = () => !!dlg?.open;

/** 一般左鍵點擊才攔（修飾鍵、中鍵、已被別人處理的點擊都放行給瀏覽器開新視窗） */
export const isPlainClick = (e) => !(e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey);
document.addEventListener('click', (e) => {
  const a = e.target instanceof Element ? e.target.closest('a[data-map-sheet]') : null;
  if (!a || !isPlainClick(e)) return;
  e.preventDefault();
  openMapSheet(/** @type {HTMLAnchorElement} */ (a));
});
