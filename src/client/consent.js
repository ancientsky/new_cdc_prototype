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

/**
 * 第九十八輪（#193）：送給 GA4 的網址拿掉 q（問句）參數。ui.js 已把網址裡的個資遮蔽，但問句本身仍可能透露健康狀況，
 * 而 Google Analytics 條款禁止送出可識別個人的資料；統計只需要「哪一頁」，不需要「問了什麼」（問了什麼由 docs/ask-log.md 的查詢紀錄處理）。
 * 無法解析的值（例如空的 document.referrer）原樣回傳空字串。
 */
export function gaSafeUrl(href) {
  try {
    const u = new URL(href);
    u.searchParams.delete('q');
    return u.href;
  } catch { return ''; }
}

/**
 * 第一百輪（#217）：每一次選擇都要讓 GA4 的同意狀態跟著變；「載入標籤」只做一次。
 * 以前 granted 時呼叫 loadGa4，而 loadGa4 一看到已載入就直接 return——同一頁「同意 → 不同意 → 再同意」最後一步沒有送 update，
 * 畫面與儲存都是「同意」，GA4 卻停在 denied 直到重新整理。現在：
 *   - 還沒載入：同意 ⇒ 載入（先 default denied 再 update granted）；不同意 ⇒ 什麼都不載入、不送。
 *   - 已載入：每次選擇都送 consent update（同意 granted、不同意 denied）；廣告相關永遠 denied。
 * env 讓測試用假的 window／document 驗 dataLayer 的順序。
 * @param {'granted'|'denied'} choice @param {string} id @param {{ w?: any, d?: Document }} [env]
 */
export function applyConsent(choice, id, { w = typeof window !== 'undefined' ? window : undefined, d = typeof document !== 'undefined' ? document : undefined } = {}) {
  if (!w || !id) return;
  if (w.__cdcGa4) { w.gtag('consent', 'update', consentParams(choice)); return; }
  if (choice !== 'granted' || !d) return;
  w.__cdcGa4 = true;
  w.dataLayer = w.dataLayer || [];
  w.gtag = function gtag() { w.dataLayer.push(arguments); };
  w.gtag('consent', 'default', consentParams('denied'));
  w.gtag('consent', 'update', consentParams('granted'));
  w.gtag('js', new Date());
  // page_location／page_referrer 一律用拿掉 ?q= 的版本（#193）；答案頁之後以 pushState 換題時 GA4「瀏覽記錄事件」會自己讀網址，
  // 那時網址裡已是遮蔽版；正式啟用前請在 GA4 管理介面關閉「根據瀏覽記錄事件變更網頁」（docs/ask-search-llm.md §22）。
  w.gtag('config', id, { page_location: gaSafeUrl(w.location?.href ?? ''), page_referrer: gaSafeUrl(d.referrer) });
  const s = d.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  d.head.append(s);
}

if (typeof document !== 'undefined') {
  const box = /** @type {HTMLElement|null} */ (document.querySelector('[data-consent]'));
  if (box) {
    const version = box.dataset.consentVersion ?? '';
    const id = box.dataset.ga4 ?? '';
    const status = box.querySelector('[data-consent-status]');
    const choice = storedChoice(localStorage, version);
    if (choice === 'granted') applyConsent('granted', id); else if (!choice) box.hidden = false;
    for (const b of box.querySelectorAll('[data-consent-choice]')) b.addEventListener('click', () => {
      const c = /** @type {HTMLElement} */ (b).dataset.consentChoice;
      try { localStorage.setItem(KEY, JSON.stringify({ choice: c, version, at: new Date().toISOString() })); } catch { /* 無痕模式等：只在本頁生效 */ }
      // 訊息由模板放在 data-saved-*（不進每頁都載的語言檔，答案頁 JS 預算已滿）
      if (status) status.textContent = (c === 'granted' ? box.dataset.savedGranted : box.dataset.savedDenied) ?? '';
      // 已載入：每次都送 update（含再同意）；沒載入而選不同意：不載入。下次載入頁面時依儲存的選擇決定要不要載入（#217）
      applyConsent(c === 'granted' ? 'granted' : 'denied', id);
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
