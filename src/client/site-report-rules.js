// 第八十三輪：疫苗地圖「院所資訊有誤回報」（/vaccines/sites/report/）的純函式。
// 瀏覽器（site-report.js）、建置（src/templates/public/vaccine-site-report.mjs）與測試共用同一份，避免「代碼合不合格」兩套判斷。
//
// 為什麼不收姓名、電話、email：回報的對象是「院所資料」，不是民眾本人；資訊室要的是「哪一家、哪裡錯、正確是什麼」。
// 不收個資 ⇒ 不必有個資保存期限、查閱更正流程、外洩通報，表單也不必登入或驗證身分。
// 民眾仍可能把個資打進「說明」，所以 validate() 擋 email 與身分證／居留證號這兩種「幾乎一定是個人的」格式；
// 電話號碼不擋——「電話錯誤」的回報本來就會寫正確的院所電話（有些診所只留手機），擋了反而沒法回報。

/** 醫事機構代碼：與疫苗地圖 vaxmap-next public/js/links.js 的 CODE_RE 完全相同（10 碼英數，分院區再加 1 個英文字母，例 0101090517a、0433050018B） */
export const CODE_RE = /^[0-9A-Za-z]{10}[A-Za-z]?$/;
/** 錯誤類型（radio 的 value；畫面文字在 i18n.js，由模板放進頁面，不進瀏覽器語言檔） */
export const ERROR_TYPES = ['address', 'phone', 'hours', 'closed', 'stock', 'other'];
/** 說明的字數上限（以字元計，中文一字算一） */
export const NOTE_MAX = 500;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
// 身分證（A123456789）與新式居留證（A800000000 一類，第二碼 8／9）；舊式居留證第二碼為英文字母（AB12345678）
const NATIONAL_ID_RE = /(?:^|[^A-Za-z0-9])[A-Za-z][1289]\d{8}(?:$|[^0-9])|(?:^|[^A-Za-z0-9])[A-Za-z][A-Da-d]\d{8}(?:$|[^0-9])/;

/** 代碼正規化：全形轉半形（NFKC）、去掉空白與連字號（民眾常照收據抄成 01-0109-0517） */
export function normalizeCode(v) {
  return String(v ?? '').normalize('NFKC').replace(/[\s-]+/g, '');
}

/** 網址查詢字串 → 預填的代碼；不合格（或沒有）回傳 ''，不把奇怪的字串塞進表單 */
export function codeFromSearch(search) {
  let raw = '';
  try { raw = new URLSearchParams(String(search ?? '')).get('code') ?? ''; } catch { raw = ''; }
  const c = normalizeCode(raw);
  return CODE_RE.test(c) ? c : '';
}

/** 「說明」裡有沒有看起來像個資的內容（email、身分證／居留證號） */
export function looksPersonal(text) {
  const s = String(text ?? '').normalize('NFKC');
  return EMAIL_RE.test(s) || NATIONAL_ID_RE.test(s);
}

/**
 * 驗證：回傳 { 欄位: 錯誤碼 }，沒有錯誤回傳 {}。
 *   code：required｜format；type：required；note：required（選「其他」時必填）｜long｜personal
 */
export function validate({ code, type, note } = {}) {
  const errs = {};
  const c = normalizeCode(code);
  if (!c) errs.code = 'required';
  else if (!CODE_RE.test(c)) errs.code = 'format';
  if (!ERROR_TYPES.includes(type)) errs.type = 'required';
  const n = String(note ?? '').trim();
  if (!n && type === 'other') errs.note = 'required';
  else if ([...n].length > NOTE_MAX) errs.note = 'long';
  else if (n && looksPersonal(n)) errs.note = 'personal';
  return errs;
}

/** 送出的欄位（post 模式交給 form-post.js 的 sendToEndpoint；mock 模式畫成預覽）。只有這三欄，沒有任何個資欄位 */
export function reportFields({ code, type, note } = {}) {
  return { code: normalizeCode(code), type, note: String(note ?? '').trim() };
}

/** 代碼 → 縣市檔代碼。prefixes 是建置時由快照算出的「代碼前 4 碼 → 縣市 5 碼」（2026-12 快照 216 組、每組只對應一個縣市） */
export function countyForCode(code, prefixes) {
  const c = normalizeCode(code);
  if (!CODE_RE.test(c) || !prefixes || typeof prefixes !== 'object') return null;
  const k = c.slice(0, 4);
  return Object.prototype.hasOwnProperty.call(prefixes, k) ? String(prefixes[k]) : null;
}

/** 縣市檔的 sites 裡找代碼：先完全相同，再忽略分院區字母的大小寫（vaxmap 現站 a／B 大小寫都有） */
export function findSite(sites, code) {
  const c = normalizeCode(code);
  if (!Array.isArray(sites) || !c) return null;
  return sites.find((s) => s?.code === c) ?? sites.find((s) => typeof s?.code === 'string' && s.code.toLowerCase() === c.toLowerCase()) ?? null;
}

/**
 * 建置時用：快照的 sites ＋ 縣市主檔 → { 前 4 碼: 縣市 5 碼 }。
 * 同一個前綴出現在兩個以上縣市（目前沒有）就不放：寧可只顯示代碼，也不要抓錯縣市檔、顯示成別家。
 */
export function buildPrefixMap(sites, counties) {
  const codeOf = new Map((counties ?? []).map((c) => [c.name, c.code]));
  const seen = new Map();
  for (const s of sites ?? []) {
    const cc = codeOf.get(s?.city);
    if (!cc || typeof s.code !== 'string' || s.code.length < 4) continue;
    const k = s.code.slice(0, 4);
    if (!seen.has(k)) seen.set(k, cc);
    else if (seen.get(k) !== cc) seen.set(k, null);
  }
  return Object.fromEntries([...seen].filter(([, v]) => v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}
