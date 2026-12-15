// 第八十三輪：疫苗地圖「院所資訊有誤回報」頁（/vaccines/sites/report/）的瀏覽器端。只有這一頁載入（模板 meta.scripts），不進 ui.js、answer/。
//
// 流程：讀資料島（設定＋已翻譯字串）→ 網址 ?code= 合格就預填 → 代碼合格時抓該縣市的接種點小檔，顯示院所名稱與地址讓回報者確認
//   → 送出前驗證（錯誤列在上方摘要並移焦、各欄 aria-invalid＋說明）→
//   mock（預設、GitHub Pages 原型）：不連網，把「會送出的內容」顯示在頁面上；
//   post（有 FORM_SITE_REPORT_ENDPOINT）：交給 form-post.js 的 sendToEndpoint（與報名、署長信箱同一份契約，docs/deploy.md 第 13.2 節）。
// 畫面文字一律 textContent；不存 localStorage（回報內容沒有理由留在瀏覽器）。
import { t as i18nT } from './i18n.runtime.js';
import { codeFromSearch, normalizeCode, validate, reportFields, countyForCode, findSite, CODE_RE } from './site-report-rules.js';

const fill = (s, v = {}) => String(s ?? '').replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? '') + '');
const LATIN = new Set(['en', 'tl', 'vi', 'id', 'th']);
const FIELD_ID = { code: 'sr-code', type: null, note: 'sr-note' };

function init(root) {
  let cfg;
  try { cfg = JSON.parse(root.querySelector('script[data-sr-cfg]')?.textContent ?? ''); } catch { return; }
  const S = cfg.S ?? {};
  const form = /** @type {HTMLFormElement} */ (root.querySelector('form[data-sr-form]'));
  const codeEl = /** @type {HTMLInputElement} */ (root.querySelector('[data-sr-code]'));
  const noteEl = /** @type {HTMLTextAreaElement} */ (root.querySelector('[data-sr-note]'));
  const siteEl = root.querySelector('[data-sr-site]');
  const countEl = root.querySelector('[data-sr-count]');
  const status = /** @type {HTMLElement} */ (root.querySelector('[data-sr-status]'));
  const summary = /** @type {HTMLElement} */ (root.querySelector('[data-sr-errors]'));
  const preview = root.querySelector('[data-sr-preview]');
  const btn = /** @type {HTMLButtonElement} */ (form?.querySelector('button[type=submit]'));
  if (!form || !codeEl || !noteEl) return;

  const values = () => ({ code: codeEl.value, type: /** @type {HTMLInputElement|null} */ (form.querySelector('input[name=type]:checked'))?.value ?? '', note: noteEl.value });
  const say = (text, bad = false) => { status.textContent = text; status.dataset.state = bad ? 'error' : 'ok'; status.hidden = false; };

  // ── 院所確認：代碼合格才查；同一個代碼不重查；縣市檔用瀏覽器快取（與接種點清單同一個網址） ──
  const cache = new Map();
  let shown = '';
  async function lookup() {
    const code = normalizeCode(codeEl.value);
    if (code === shown) return;
    shown = code;
    if (!siteEl) return;
    siteEl.textContent = '';
    const county = CODE_RE.test(code) ? countyForCode(code, cfg.prefixes) : null;
    if (!CODE_RE.test(code)) return;
    if (!county) { siteEl.textContent = S.notfound ?? ''; return; }
    siteEl.textContent = S.loading ?? '';
    try {
      if (!cache.has(county)) cache.set(county, fetch(`${cfg.api}${county}.json`, { headers: { Accept: 'application/json' } }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))));
      const j = await cache.get(county);
      if (normalizeCode(codeEl.value) !== code) return; // 等待期間代碼又改了
      const s = findSite(j?.data?.sites, code);
      const name = s ? (LATIN.has(cfg.lang) && s.nameEn ? s.nameEn : s.name) : '';
      siteEl.textContent = s ? fill(S.found, { name, addr: s.addr ?? '' }) : (S.notfound ?? '');
    } catch {
      cache.delete(county);
      if (normalizeCode(codeEl.value) === code) siteEl.textContent = S.notfound ?? '';
    }
  }

  // ── 驗證與錯誤呈現（WCAG 3.3.1／3.3.3：錯誤以文字說明、指出欄位、建議改法；摘要 role=alert 並移焦） ──
  function clearErrors() {
    summary.hidden = true;
    for (const p of root.querySelectorAll('[data-sr-err]')) { p.textContent = ''; /** @type {HTMLElement} */ (p).hidden = true; }
    for (const i of form.querySelectorAll('[aria-invalid]')) i.removeAttribute('aria-invalid');
  }
  function showErrors(errs) {
    clearErrors();
    const list = summary.querySelector('[data-sr-errors-list]');
    list.textContent = '';
    summary.querySelector('[data-sr-errors-t]').textContent = S.errTitle ?? '';
    for (const [field, code] of Object.entries(errs)) {
      const msg = S[`err.${field}.${code}`] ?? '';
      const p = /** @type {HTMLElement} */ (root.querySelector(`[data-sr-err="${field}"]`));
      if (p) { p.textContent = msg; p.hidden = false; }
      const target = field === 'type' ? form.querySelector('input[name=type]') : document.getElementById(FIELD_ID[field]);
      if (field === 'type') for (const r of form.querySelectorAll('input[name=type]')) r.setAttribute('aria-invalid', 'true');
      else target?.setAttribute('aria-invalid', 'true');
      const a = document.createElement('a');
      a.href = `#${target?.id || `sr-${field}-e`}`;
      a.textContent = msg;
      a.addEventListener('click', (e) => { e.preventDefault(); /** @type {HTMLElement} */ (target)?.focus(); });
      const li = document.createElement('li');
      li.append(a);
      list.append(li);
    }
    summary.hidden = false;
    summary.focus();
  }

  // 第一個 radio 沒有 id 時，錯誤摘要的連結指向錯誤訊息本身；給它一個 id 讓連結能移焦到選項
  const firstRadio = form.querySelector('input[name=type]');
  if (firstRadio && !firstRadio.id) firstRadio.id = 'sr-type-0';

  const updateCount = () => { if (countEl) countEl.textContent = fill(S.count, { n: [...noteEl.value].length, max: cfg.max }); };
  noteEl.addEventListener('input', updateCount);
  codeEl.addEventListener('change', lookup);
  codeEl.addEventListener('input', () => { if (CODE_RE.test(normalizeCode(codeEl.value))) lookup(); else if (siteEl) { siteEl.textContent = ''; shown = ''; } });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    status.hidden = true;
    const v = values();
    const errs = validate(v);
    if (Object.keys(errs).length) { showErrors(errs); return; }
    clearErrors();
    const fields = reportFields(v);
    if (cfg.mode !== 'post') {
      // 原型模擬：不連網。顯示的形狀與 post 模式送出的 JSON 本文相同（form-post.js：form、lang、page、fields；submissionId 等送出時才產生）
      const body = root.querySelector('[data-sr-preview-body]');
      if (body) body.textContent = JSON.stringify({ form: 'site-report', lang: document.documentElement.lang, page: location.pathname, fields }, null, 2);
      if (preview) /** @type {HTMLElement} */ (preview).hidden = false;
      say(S.mockDone ?? '');
      status.focus();
      return;
    }
    const { sendToEndpoint, nativePost } = await import('./form-post.js');
    const T = (k, vars) => i18nT(document.documentElement.lang, k, vars);
    if (btn) btn.disabled = true;
    say(T('form.sending'));
    const r = await sendToEndpoint(cfg.endpoint, fields, { form: 'site-report' });
    if (btn) btn.disabled = false;
    if (r.ok) {
      form.reset(); updateCount(); shown = ''; if (siteEl) siteEl.textContent = '';
      say(r.receiptNo ? T('form.sent.no', { no: r.receiptNo }) : T('form.sent'));
      status.focus();
      return;
    }
    if (r.error === 'network') { say(T('form.fallback')); nativePost(form, cfg.endpoint, r.submissionId); return; }
    say(r.status === 429 ? T('form.err.rate') : T('form.err', { status: r.status, msg: r.message }), true);
    status.focus();
  });

  // ?code= 預填（只收合格代碼）；預填後立刻查院所
  const pre = codeFromSearch(location.search);
  if (pre && !codeEl.value) codeEl.value = pre;
  updateCount();
  if (codeEl.value) lookup();
}

if (typeof document !== 'undefined') document.querySelectorAll('[data-site-report]').forEach(init);
