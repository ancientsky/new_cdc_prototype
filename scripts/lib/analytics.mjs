// 第九十四輪（規格 INT-17）：GA4 與同意模式（Consent Mode）。完整說明 docs/online-apply.md §5。
//
// 為什麼這樣做：
//   - 預設不載入任何第三方統計：沒設 GA4_MEASUREMENT_ID 就什麼都不輸出（原型站、測試、CSP 都不變）。
//   - 有設 ⇒ 先問再收（Consent Mode 的「基本」做法）：使用者按「同意統計」之前，不載入 gtag.js、不寫 Google 的 Cookie、不送任何請求；
//     按同意後才載入，並送 consent update（analytics_storage=granted）。廣告相關（ad_storage、ad_user_data、ad_personalization）一律 denied。
//   - 「不同意」與「同意」按鈕一樣大、一樣顯眼；隨時可從頁尾「Cookie 與統計設定」改。
//   - 橫幅放在頁面最上方、跟著內容捲動（不是固定在底部的浮層）：不會遮住鍵盤焦點（WCAG 2.4.11），也不擋操作。
//   - ANALYTICS_CONSENT_DEMO=on：沒有 GA4 編號也顯示橫幅（給同事看樣子），選擇照樣記住，但不載入任何東西。
export const GA4_RE = /^G-[A-Z0-9]{4,12}$/;
export const CONSENT_VERSION = '2026-12';
/** CSP 要開的來源（只有 ga4 生效時） */
export const GA4_ORIGINS = {
  script: ['https://www.googletagmanager.com'],
  connect: ['https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://www.googletagmanager.com'],
  img: ['https://*.google-analytics.com', 'https://www.googletagmanager.com'],
};

/** { active: 'off'|'demo'|'ga4', id } */
export function analyticsSetting(cfg) {
  const a = cfg?.analytics ?? {};
  const id = String(a.ga4Id ?? '').trim();
  if (id && GA4_RE.test(id)) return { active: 'ga4', id };
  if (String(a.consentDemo ?? '').trim() === 'on') return { active: 'demo', id: '' };
  return { active: 'off', id: '' };
}

export function analyticsErrors(cfg) {
  const id = String(cfg?.analytics?.ga4Id ?? '').trim();
  return id && !GA4_RE.test(id) ? [`[統計] GA4_MEASUREMENT_ID 格式應為 G-XXXXXXX（現在是 ${id}）`] : [];
}

/** CSP 追加來源：{ script:[], connect:[], img:[] } */
export function analyticsOrigins(cfg) {
  return analyticsSetting(cfg).active === 'ga4' ? GA4_ORIGINS : { script: [], connect: [], img: [] };
}
