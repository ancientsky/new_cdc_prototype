// 第九十四輪（INT-17）：GA4 同意模式（基本做法：同意前不載入 gtag.js）。說明 docs/online-apply.md §5、scripts/lib/analytics.mjs。
// 記住選擇：localStorage「cdc.consent.analytics」= { choice: 'granted'|'denied', version, at }。版本變了（政策改版）就重新詢問。
// 廣告相關一律 denied；GA4 本身不記錄完整 IP。
const KEY = 'cdc.consent.analytics';

/** 讀取已記住的選擇（版本不符視為沒選） */
export function storedChoice(storage, version) {
  try { const j = JSON.parse(storage?.getItem(KEY) ?? 'null'); return j && j.version === version && (j.choice === 'granted' || j.choice === 'denied') ? j.choice : null; } catch { return null; }
}
/** gtag 要送的 consent 參數（廣告永遠 denied） */
export const consentParams = (choice) => ({ analytics_storage: choice === 'granted' ? 'granted' : 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });

function loadGa4(id) {
  if (!id || window.__cdcGa4) return;
  window.__cdcGa4 = true;
  const w = /** @type {any} */ (window);
  w.dataLayer = w.dataLayer || [];
  w.gtag = function gtag() { w.dataLayer.push(arguments); };
  w.gtag('consent', 'default', consentParams('denied'));
  w.gtag('consent', 'update', consentParams('granted'));
  w.gtag('js', new Date());
  w.gtag('config', id);
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.append(s);
}

if (typeof document !== 'undefined') {
  const box = /** @type {HTMLElement|null} */ (document.querySelector('[data-consent]'));
  if (box) {
    const version = box.dataset.consentVersion ?? '';
    const id = box.dataset.ga4 ?? '';
    const status = box.querySelector('[data-consent-status]');
    const choice = storedChoice(localStorage, version);
    if (choice === 'granted') loadGa4(id); else if (!choice) box.hidden = false;
    for (const b of box.querySelectorAll('[data-consent-choice]')) b.addEventListener('click', () => {
      const c = /** @type {HTMLElement} */ (b).dataset.consentChoice;
      try { localStorage.setItem(KEY, JSON.stringify({ choice: c, version, at: new Date().toISOString() })); } catch { /* 無痕模式等：只在本頁生效 */ }
      // 訊息由模板放在 data-saved-*（不進每頁都載的語言檔，答案頁 JS 預算已滿）
      if (status) status.textContent = (c === 'granted' ? box.dataset.savedGranted : box.dataset.savedDenied) ?? '';
      if (c === 'granted') loadGa4(id);
      // 已載入 GA4 後改成不同意：送 update，並在下次載入頁面時完全不載入
      else if (/** @type {any} */ (window).gtag) /** @type {any} */ (window).gtag('consent', 'update', consentParams('denied'));
      // 不自動收起（焦點會跟著消失）：收起按鈕列、把焦點移到結果訊息；下一頁起不再出現
      const acts = /** @type {HTMLElement|null} */ (box.querySelector('.consent__acts'));
      if (acts) acts.hidden = true;
      /** @type {HTMLElement|null} */ (status)?.focus();
    });
    for (const b of document.querySelectorAll('[data-consent-open]')) b.addEventListener('click', () => {
      box.hidden = false;
      if (status) status.textContent = '';
      const acts = /** @type {HTMLElement|null} */ (box.querySelector('.consent__acts'));
      if (acts) acts.hidden = false;
      /** @type {HTMLElement|null} */ (box.querySelector('[data-consent-choice]'))?.focus();
      box.scrollIntoView({ block: 'start' });
    });
  }
}
