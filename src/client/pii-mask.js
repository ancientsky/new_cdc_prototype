// 個資遮蔽規則（純函式；Node 與瀏覽器共用）。
// 第九十八輪（#193）自 answer/text.js 搬出：原本只有答案引擎內部會遮蔽，問句原文卻已經留在網址 ?q=、語言切換連結與全文搜尋連結裡
// （瀏覽器歷程、CDN／WAF 存取紀錄、Referer、GA4 page_location 都看得到）。現在公開頁每頁都載的 ui.js 也用這一份規則，
// 在問句進網址之前就遮蔽（表單送出前、頁面載入時以 history.replaceState 改寫）。answer/text.js 原樣轉匯出，引擎與 scripts/ 的 import 不變。
// 規則只有一份：新增或調整請改這裡，tests/answer.test.mjs 與 tests/round98-sec.test.mjs 會一起驗。

export const PII_RULES = [
  { kind: 'id', re: /(?<![A-Za-z0-9])[A-Za-z][1289]\d{8}(?!\d)/g, label: '[身分證]' },
  { kind: 'card', re: /(?<!\d)(?:\d{4}[- ]){3}\d{4}(?!\d)/g, label: '[卡號]' },
  { kind: 'nhi', re: /(?<!\d)\d{12}(?!\d)/g, label: '[健保卡號]' },
  { kind: 'mobile', re: /(?<!\d)(?:\+?886[-\s]?|0)9\d{2}[-\s]?\d{3}[-\s]?\d{3}(?!\d)/g, label: '[電話]' },
  { kind: 'phone', re: /(?<!\d)\(?0\d{1,2}\)?[-\s]?\d{3,4}[-\s]?\d{3,4}(?!\d)/g, label: '[電話]' },
  { kind: 'email', re: /[\w.+-]+@[\w-]+\.[\w.-]+/g, label: '[email]' },
  { kind: 'address', re: /[一-鿿]{1,6}[市縣][一-鿿]{1,6}[區鄉鎮市][一-鿿\d]{1,12}[路街道](?:[一二三四五六七八九十\d]+段)?(?:\d+巷)?(?:\d+弄)?\d+號(?:之\d+)?(?:\d+樓)?/g, label: '[地址]' },
  { kind: 'address', re: /[一-鿿\d]{1,12}[路街道](?:[一二三四五六七八九十\d]+段)?(?:\d+巷)?(?:\d+弄)?\d+號(?:之\d+)?(?:\d+樓)?/g, label: '[地址]' },
  { kind: 'name', re: /(我叫|我的名字(?:是|叫)|姓名[:：]?|my name is)\s*([一-鿿]{2,3}|[A-Z][a-z]+(?: [A-Z][a-z]+)?)/g, label: '$1[姓名]' },
];

/** 個資遮蔽（送模型、寫入稽核紀錄或放進網址前一定先過這裡） */
export function maskPII(text) { return maskPIIDetailed(text).text; }

// 第七十三輪（資安稽核 F-2）：regex 對超長輸入是 O(n²)（32k 字約 6 秒）；入口一律截到 MAX_IN 字。超長輸入只處理前 MAX_IN 字（其餘捨棄）。
const MAX_IN = 2000;

// 第九十九輪（#193 驗收）：全形英數（Ａ１２３、０９１２…）與小寫開頭的身分證字號原本漏網。比對前先把全形英數與 ＋－＠．（） 轉半形；
// 中文標點（，？）不轉，問句其餘部分不變。
const toHalf = (s) => s.replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A\uFF0B\uFF0D\uFF20\uFF0E\uFF08\uFF09]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, ' ');

export function maskPIIDetailed(text) {
  let out = toHalf(String(text ?? '').slice(0, MAX_IN));
  const hits = [];
  for (const r of PII_RULES) {
    out = out.replace(r.re, (...m) => { hits.push(r.kind); return r.label.includes('$1') ? r.label.replace('$1', m[1]) : r.label; });
  }
  return { text: out, hits: [...new Set(hits)] };
}

/** 字串裡有沒有遮蔽後的標記（[身分證]、[電話]…）：首頁表單送出前已遮蔽、到 /ask/ 時原文已不在，仍要提醒使用者 */
export const hasMaskLabel = (s) => PII_RULES.some((r) => String(s ?? '').includes(r.label.replace('$1', '')));

/**
 * 網址查詢字串的 q 參數遮蔽個資。回傳 { search, changed, masked }：search 不含開頭的「?」；
 * changed＝原文含個資、要用 history.replaceState 改寫網址；masked＝遮蔽後（或原本就帶遮蔽標記）要顯示提醒。
 */
export function maskSearchQ(search) {
  const sp = new URLSearchParams(search);
  const q = sp.get('q');
  if (q == null) return { search: sp.toString(), changed: false, masked: false };
  const m = maskPII(q);
  const changed = m !== q;
  if (changed) sp.set('q', m);
  return { search: sp.toString(), changed, masked: hasMaskLabel(m) };
}
