// 第三十輪（#55）：表單直接送到機關的個資表單系統（site.config.mjs forms.*.endpoint；契約見 docs/deploy.md 第 13 節）。
// 資料不經過本網站、不存進瀏覽器、更不進 Git：本檔只做「整理欄位 → fetch POST → 顯示收件編號」。
//
// 契約（端點那一邊要做到）：
//   - 請求：POST endpoint，Accept: application/json。沒有附件 ⇒ Content-Type: application/json，本文
//     { form, submissionId, submittedAt, lang, page, ...extra, fields: { 欄位名: 值 } }；有附件 ⇒ multipart/form-data（同名欄位＋檔案，_meta 欄放上述 JSON）。
//   - submissionId（UUID）是冪等鍵：同一個 id 重送只能收一次（下面的「一般表單 POST 備援」可能讓同一筆送兩次）。
//   - 回應：2xx＋JSON { ok: true, receiptNo?: string, message?: string }（一定要有 ok: true；2xx 但空白、HTML、或沒有 ok: true ⇒ 視為「無法確認收件」，
//     頁面保留填寫內容、不顯示「已收到」，因為代理伺服器錯誤頁、維護頁也常回 200）；驗證失敗回 4xx＋{ ok:false, message }；
//     送太頻繁回 429＋Retry-After（第六十三輪；頁面顯示 form.err.rate）。
//   - CORS：允許本站來源、POST、Content-Type 標頭；不需要 cookie（credentials: 'omit'）。
// 備援：fetch 根本送不出去（網路錯誤、CORS 尚未設定、舊瀏覽器）⇒ 改用一般表單 POST（瀏覽器整頁送到端點，由端點回它自己的收件頁）。
//       端點回 4xx／5xx 不備援（那是端點明確拒絕，再送一次只會重複）。
import { t as i18nT } from './i18n.runtime.js';

const curLang = () => (typeof document !== 'undefined' && document.documentElement.lang) || 'zh-TW';
const T = (k, v) => i18nT(curLang(), k, v);
const uuid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

/** 表單欄位 → 純物件（同名多值變陣列；檔案只記檔名，檔案本身另走 multipart） */
export function fieldsOf(form) {
  const out = {}, files = [];
  for (const [k, v] of new FormData(form).entries()) {
    if (typeof v !== 'string') { if (v && v.name) files.push({ field: k, name: v.name, size: v.size }); continue; }
    if (k in out) out[k] = [].concat(out[k], v); else out[k] = v;
  }
  return { fields: out, files };
}

/*
 * 第一百輪（#216）：「無法確認收件」之後重送要沿用同一個 submissionId。
 * 收件端可能其實已經建了案、只是回覆沒回到瀏覽器；頁面請民眾「再按一次送出」，如果每次都換新的識別碼，收件端的去重對不上，就會多一筆案件。
 * 規則：同一份內容（欄位與附件的指紋相同）在結果不明時重送 ⇒ 同一個 id；內容改了 ⇒ 新 id（那是另一份申請）；
 * 已確認收到、或收件端明確拒絕（4xx，429 除外）⇒ 這一輪結束，下一次送出用新 id。
 */
/** 內容指紋：欄位依名稱排序後序列化；附件只看欄位名、檔名、大小（不讀檔案內容） */
export function fingerprintOf(fields, files = []) {
  const keys = Object.keys(fields ?? {}).sort();
  return JSON.stringify([keys.map((k) => [k, fields[k]]), files.map((f) => [f.field, f.name, f.size])]);
}
/** 這次送出用哪個 id：pending 是上一次「結果不明」留下的 { fp, id }；內容相同就沿用 */
export const submissionFor = (pending, fp) => (pending && pending.fp === fp ? pending : { fp, id: uuid() });
/** 送出後要不要留著這個 id 等重送：結果不明（unconfirmed、網路錯誤、5xx）與 429（還沒處理）要留；成功或明確拒絕不留 */
export const keepForRetry = (r) => !r.ok && (r.error === 'unconfirmed' || r.error === 'network' || (r.error === 'http' && (r.status === 429 || r.status >= 500)));

/**
 * 送出。回傳 { ok:true, receiptNo, message } ｜ { ok:false, error:'http', status, message } ｜ { ok:false, error:'unconfirmed', status }（2xx 但沒有 ok: true）｜ { ok:false, error:'network' }。
 * @param {string} endpoint
 * @param {HTMLFormElement | Record<string, unknown>} form 表單元素；或直接給欄位物件（測試、非表單來源）
 * @param {{ form: string, submissionId?: string, [k: string]: unknown }} meta
 */
export async function sendToEndpoint(endpoint, form, meta, { fetchFn = (...a) => globalThis.fetch(...a) } = {}) {
  const isForm = typeof form?.tagName === 'string';
  const { fields, files } = isForm ? fieldsOf(/** @type {HTMLFormElement} */ (form)) : { fields: form ?? {}, files: [] };
  const head = { submissionId: uuid(), submittedAt: new Date().toISOString(), lang: curLang(), page: typeof location !== 'undefined' ? location.pathname : '', ...meta };
  let body, headers = { Accept: 'application/json' };
  if (files.length) { body = new FormData(/** @type {HTMLFormElement} */ (form)); body.append('_meta', JSON.stringify(head)); }
  else { body = JSON.stringify({ ...head, fields }); headers = { ...headers, 'Content-Type': 'application/json' }; }
  let r;
  try { r = await fetchFn(endpoint, { method: 'POST', headers, body, credentials: 'omit', mode: 'cors' }); } catch { return { ok: false, error: 'network', submissionId: head.submissionId }; }
  let j = {};
  try { j = await r.json(); } catch { /* 非 JSON */ }
  if (r.ok && j?.ok === true) return { ok: true, receiptNo: String(j?.receiptNo ?? ''), message: String(j?.message ?? ''), submissionId: head.submissionId };
  // 2xx 卻沒有明確的 ok: true（空白、HTML 維護頁、格式不符）：不能說「已收到」，也不備援重送（端點可能其實收到了，submissionId 讓重按時可去重）
  if (r.ok) return { ok: false, error: 'unconfirmed', status: r.status, message: '', submissionId: head.submissionId };
  return { ok: false, error: 'http', status: r.status, message: String(j?.message ?? ''), submissionId: head.submissionId };
}

/** 備援：一般表單 POST（整頁送到端點）。submissionId 放隱藏欄，端點據以去重。 */
export function nativePost(form, endpoint, submissionId) {
  form.action = endpoint; form.method = 'post';
  if (form.querySelector('input[type=file]')) form.enctype = 'multipart/form-data';
  let h = form.querySelector('input[name=submissionId]');
  if (!h) { h = document.createElement('input'); h.type = 'hidden'; h.name = 'submissionId'; form.append(h); }
  h.value = submissionId;
  HTMLFormElement.prototype.submit.call(form); // 不觸發 submit 事件（避免再被攔一次）
}

/** 通用：form[data-form-post]（署長信箱 post 模式）。data-endpoint、data-form；狀態寫進 [data-fp-status]。 */
function init(form) {
  const status = form.querySelector('[data-fp-status]') ?? form.parentElement?.querySelector('[data-fp-status]');
  const btn = form.querySelector('button[type=submit]');
  const say = (k, v, bad = false) => { if (!status) return; status.textContent = T(k, v); status.dataset.state = bad ? 'error' : 'ok'; status.hidden = false; };
  let pending = null; // 第一百輪（#216）：上一次結果不明時的 { fp, id }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    if (btn) btn.disabled = true;
    say('form.sending');
    const { fields, files } = fieldsOf(form);
    const sub = submissionFor(pending, fingerprintOf(fields, files));
    const r = await sendToEndpoint(form.dataset.endpoint, form, { form: form.dataset.form, submissionId: sub.id });
    pending = keepForRetry(r) ? sub : null;
    if (btn) btn.disabled = false;
    if (r.ok) { form.reset(); say(r.receiptNo ? 'form.sent.no' : 'form.sent', { no: r.receiptNo }); status?.focus?.(); return; }
    if (r.error === 'network') { say('form.fallback'); nativePost(form, form.dataset.endpoint, r.submissionId); return; }
    // 第六十三輪（Issue #140）：收件系統的速率限制回 429 ⇒ 專用訊息（不是「送出失敗」，資料也還在表單上，等一下再按就好）
    say(r.status === 429 ? 'form.err.rate' : 'form.err', { status: r.status, msg: r.message }, true); status?.focus?.();
  });
}

if (typeof document !== 'undefined') document.querySelectorAll('form[data-form-post]').forEach(init);
