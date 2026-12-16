// 第九十四輪：線上申請頁的互動（只在這四頁載入）。規格與檢查都在 online-apply-rules.js，這裡只管畫面：
//   分步顯示、逐步檢查與錯誤摘要、檔案列增減、救濟申請顯示收件衛生局、確認清單、送出（模擬或 POST）、進度查詢時間軸。
// 不寫 localStorage／sessionStorage（申請內容有個資，重新整理就清空）。
import { SPECS, validateStep, validateAll, messageOf, valuesFrom, payloadOf, summaryRows, bureauOf, checkStatusQuery, statusMessage, demoLookup, stageView, normalizeCaseNo } from './online-apply-rules.js';

const $ = (root, sel) => /** @type {HTMLElement} */ (root.querySelector(sel));
const $$ = (root, sel) => /** @type {HTMLElement[]} */ ([...root.querySelectorAll(sel)]);

/** 錯誤：欄位下方訊息＋aria-invalid＋上方摘要（連結可回到欄位）；回傳摘要元素 */
function errorsUi(root) {
  const box = $(root, '[data-oa-errors]');
  const list = $(root, '[data-oa-errlist]');
  const clear = () => {
    box.hidden = true; list.textContent = '';
    for (const p of $$(root, '[data-oa-err]')) { p.textContent = ''; p.hidden = true; }
    for (const el of $$(root, '[aria-invalid]')) el.removeAttribute('aria-invalid');
  };
  const show = (errs, msgOf) => {
    clear();
    for (const [name, code] of Object.entries(errs)) {
      const msg = msgOf(name, code);
      const p = $(root, `[data-oa-err="${name}"]`);
      if (p) { p.textContent = msg; p.hidden = false; }
      const target = /** @type {HTMLElement|null} */ (root.querySelector(`#oa-${name}, [name="${name}"], [name^="${name}_"]`));
      for (const el of $$(root, `[name="${name}"], #oa-${name}`)) el.setAttribute('aria-invalid', 'true');
      const a = document.createElement('a');
      a.href = `#${target?.id || `oa-${name}-e`}`;
      a.textContent = msg;
      a.addEventListener('click', (e) => { e.preventDefault(); target?.focus(); });
      const li = document.createElement('li'); li.append(a); list.append(li);
    }
    box.hidden = false; box.focus();
  };
  return { clear, show };
}

function initWizard(root, cfg) {
  const spec = SPECS[cfg.spec];
  const form = /** @type {HTMLFormElement} */ ($(root, 'form[data-oa-form]'));
  const steps = $$(root, '[data-oa-step]');
  const chips = $$(root, '[data-oa-stepchip]');
  const prev = $(root, '[data-oa-prev]'), next = $(root, '[data-oa-next]'), submit = $(root, '[data-oa-submit]');
  const status = $(root, '[data-oa-status]');
  const done = $(root, '[data-oa-done]');
  const E = errorsUi(root);
  const opt = { today: cfg.today };
  const values = () => valuesFrom(new FormData(form).entries());
  const msgOf = (n, c) => messageOf(spec, n, c);
  let cur = 0;
  /** 第一百輪（#216）：結果不明時留下的 { fp, id }，只在這個分頁的記憶體裡（不存瀏覽器） */
  let pending = null;

  function go(i, focus = true) {
    cur = i;
    steps.forEach((s, k) => { s.hidden = k !== i; });
    chips.forEach((c, k) => { if (k === i) c.setAttribute('aria-current', 'step'); else c.removeAttribute('aria-current'); c.classList.toggle('is-done', k < i); });
    if (prev) prev.hidden = i === 0;
    if (next) next.hidden = i === steps.length - 1;
    submit.hidden = i !== steps.length - 1;
    if (spec.steps[i]?.key === 'confirm') renderSummary();
    if (focus) { const lg = steps[i].querySelector('legend'); if (lg) { lg.setAttribute('tabindex', '-1'); /** @type {HTMLElement} */ (lg).focus(); } }
  }
  function renderSummary() {
    const box = $(root, '[data-oa-summary]'), dl = $(root, '[data-oa-sumlist]');
    if (!box || !dl) return;
    dl.textContent = '';
    const rows = summaryRows(spec, values());
    if (cfg.spec === 'vicp') { const b = bureauOf(values().county); if (b) rows.unshift({ label: '收件衛生局', value: b }); }
    for (const r of rows) { const dt = document.createElement('dt'); dt.textContent = r.label; const dd = document.createElement('dd'); dd.textContent = r.value; dl.append(dt, dd); }
    box.hidden = false;
  }

  if (steps.length > 1) {
    next?.addEventListener('click', () => {
      const errs = validateStep(spec, cur, values(), opt);
      if (Object.keys(errs).length) { E.show(errs, msgOf); return; }
      E.clear(); go(cur + 1);
    });
    prev?.addEventListener('click', () => { E.clear(); go(cur - 1); });
    go(0, false);
  }

  // 檔案列：加一筆／移除（最多 data-oa-max 筆）
  for (const rows of $$(root, '[data-oa-rows]')) {
    const list = $(rows, '[data-oa-rowlist]'), add = $(rows, '[data-oa-add]'), count = $(rows, '[data-oa-rowcount]');
    const max = Number(rows.dataset.oaMax || 10);
    const refresh = () => {
      const items = $$(list, '[data-oa-row]');
      add.hidden = items.length >= max;
      for (const b of $$(list, '[data-oa-rm]')) b.hidden = false;
      count.textContent = `目前 ${items.length} 筆，最多 ${max} 筆`;
    };
    add.addEventListener('click', () => {
      const items = $$(list, '[data-oa-row]');
      const n = Math.max(...items.map((x) => Number(x.dataset.oaRow))) + 1;
      const tpl = /** @type {HTMLElement} */ (items[items.length - 1].cloneNode(true));
      tpl.dataset.oaRow = String(n);
      tpl.querySelector('.c-oa-row__n').textContent = String(n);
      for (const el of tpl.querySelectorAll('[id],[for],[name]')) for (const at of ['id', 'for', 'name']) { const v = el.getAttribute(at); if (v) el.setAttribute(at, v.replace(/_\d+$|-\d+$/, (m) => m[0] + n)); }
      for (const lb of tpl.querySelectorAll('label')) lb.textContent = lb.textContent.replace(/第 \d+ 筆/, `第 ${n} 筆`).replace(/\s*\*（必填）$/, '');
      for (const inp of tpl.querySelectorAll('input')) { /** @type {HTMLInputElement} */ (inp).value = ''; inp.removeAttribute('aria-required'); inp.removeAttribute('aria-invalid'); }
      let rm = /** @type {HTMLButtonElement|null} */ (tpl.querySelector('[data-oa-rm]'));
      if (!rm) { rm = document.createElement('button'); rm.type = 'button'; rm.className = 'c-btn c-btn--ghost c-btn--sm c-oa-row__rm'; rm.dataset.oaRm = ''; tpl.append(rm); }
      rm.textContent = `移除第 ${n} 筆`;
      list.append(tpl);
      refresh();
      /** @type {HTMLElement} */ (tpl.querySelector('input'))?.focus();
    });
    list.addEventListener('click', (e) => {
      const b = /** @type {HTMLElement} */ (e.target).closest?.('[data-oa-rm]');
      if (!b) return;
      const row = b.closest('[data-oa-row]');
      const before = row?.previousElementSibling;
      row?.remove();
      refresh();
      /** @type {HTMLElement|null} */ (before?.querySelector('input') ?? add)?.focus();
    });
    refresh();
  }

  // 字數
  for (const ta of $$(root, '[data-oa-count]')) {
    const out = $(root, `[data-oa-counter="${/** @type {HTMLTextAreaElement} */ (ta).name}"]`);
    ta.addEventListener('input', () => { if (out) out.textContent = `${[.../** @type {HTMLTextAreaElement} */ (ta).value].length}／${ta.dataset.oaCount} 字`; });
  }
  // 救濟：選縣市就告訴申請人會送到哪個衛生局
  const county = /** @type {HTMLSelectElement|null} */ (root.querySelector('#oa-county'));
  const bureau = $(root, '[data-oa-bureau]');
  county?.addEventListener('change', () => { if (bureau) bureau.textContent = county.value ? `這份申請會送到「${bureauOf(county.value)}」。` : ''; });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = values();
    const { step, errs } = validateAll(spec, v, opt);
    if (step >= 0) { if (steps.length > 1 && step !== cur) go(step, false); E.show(errs, msgOf); return; }
    E.clear();
    const fields = payloadOf(spec, v);
    const finish = (msg) => {
      form.hidden = true;
      for (const c of $$(root, '[data-oa-steps]')) c.hidden = true;
      $(root, '[data-oa-done-msg]').textContent = msg;
      done.hidden = false; done.focus();
    };
    if (cfg.mode !== 'post') {
      const pv = $(root, '[data-oa-preview]');
      // 查詢密碼不顯示在畫面上（正式送出時經 HTTPS 送給收件系統，收件系統只存雜湊）
      if (pv) pv.textContent = JSON.stringify({ form: cfg.form, page: location.pathname, fields: fields.secret ? { ...fields, secret: '（查詢密碼，不顯示）' } : fields }, null, 2);
      const to = cfg.spec === 'vicp' ? bureauOf(v.county) : cfg.receiver;
      finish(cfg.spec === 'survey' ? '原型模擬：問卷沒有真的送出。正式上線後，評分會進署長信箱的滿意度統計。' : `原型模擬：沒有真的送出。正式上線後，這份申請會送到${to}，並寄確認信到您留的電子郵件${cfg.spec === 'vicp' ? '；衛生局受理後會給您案號（格式如 VICP-115-7K3M-9QX2-0），之後用案號加上剛才設定的查詢密碼查進度' : ''}。`);
      return;
    }
    const { sendToEndpoint, fingerprintOf, submissionFor, keepForRetry } = await import('./form-post.js');
    submit.setAttribute('disabled', '');
    status.textContent = '送出中…'; status.hidden = false;
    // 第一百輪（#216）：上一次「沒有確認收到」而內容沒改 ⇒ 沿用同一個 submissionId，收件端才能認出是同一份申請
    const sub = submissionFor(pending, fingerprintOf(fields));
    const r = await sendToEndpoint(cfg.endpoint, fields, { form: cfg.form, submissionId: sub.id });
    pending = keepForRetry(r) ? sub : null;
    submit.removeAttribute('disabled');
    if (r.ok) { finish(r.receiptNo ? `已收到，收件編號 ${r.receiptNo}。請記下這個編號。` : '已收到，確認信會寄到您留的電子郵件。'); return; }
    // 結果不明（沒有確認、網路中斷、5xx）不說「失敗」也不說「已收到」：收件端可能已經建案。內容不改再按一次，會用同一個識別碼，不會變成兩筆
    status.textContent = r.status === 429 ? '送出太頻繁，請稍候再試；填寫內容還在。'
      : keepForRetry(r) ? '收件系統沒有確認收到，申請可能已經送達，也可能沒有。填寫內容還在；內容不改、稍後再按一次送出，系統會認出是同一份申請，不會重複；也可以撥 1922 確認。'
        : `收件系統沒有受理這份申請${r.message ? `：${r.message}` : ''}。填寫內容還在，請修正後再送出，或撥 1922。`;
    status.dataset.state = 'error'; status.focus();
  });
}

function initStatus(root, cfg) {
  const form = /** @type {HTMLFormElement} */ ($(root, 'form[data-oa-status-form]'));
  const E = errorsUi(root);
  const result = $(root, '[data-oa-result]');
  const status = $(root, '[data-oa-status]');
  const fail = (msg) => { result.hidden = true; status.textContent = msg; status.dataset.state = 'error'; status.hidden = false; status.focus(); };
  const mins = (sec) => Math.max(1, Math.ceil(Number(sec || 0) / 60));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const q = { caseNo: normalizeCaseNo(fd.get('caseNo')), secret: String(fd.get('secret') ?? '') };
    const errs = checkStatusQuery(q);
    if (Object.keys(errs).length) { result.hidden = true; E.show(errs, (_n, c) => statusMessage(c)); return; }
    E.clear();
    let r;
    if (cfg.mode === 'post') {
      // 正式契約（docs/online-apply.md §7）：POST { form, caseNo, secret } → 200 { ok:true, caseNo, stage, dates[], bureau }；
      // 查不到或密碼不符一律 200 { ok:false }；同一案號失敗太多次 200 { ok:false, error:'locked', retryAfter }；同一來源太頻繁 429＋Retry-After。
      status.textContent = '查詢中…'; status.hidden = false; delete status.dataset.state;
      try {
        const res = await fetch(cfg.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ form: cfg.form, ...q }), credentials: 'omit', mode: 'cors', referrerPolicy: 'no-referrer' });
        r = res.status === 429 ? { ok: false, error: 'rate', retryAfter: res.headers.get('Retry-After') } : res.ok ? await res.json() : { ok: false, error: 'server' };
      } catch { r = { ok: false, error: 'server' }; }
    } else r = await demoLookup(q);
    const pw = /** @type {HTMLInputElement|null} */ (form.querySelector('[name="secret"]'));
    if (pw) pw.value = ''; // 密碼不留在欄位裡
    if (r?.ok !== true) {
      if (r?.error === 'locked') return fail(`這個案號查詢失敗太多次，已暫停查詢，請 ${mins(r.retryAfter)} 分鐘後再試。忘記查詢密碼請洽受理的衛生局（會核對身分後協助重設）。`);
      if (r?.error === 'rate') return fail(`查詢太頻繁，請 ${mins(r.retryAfter)} 分鐘後再試。`);
      if (r?.error === 'server') return fail('查詢服務暫時無法使用，請稍後再試，或洽受理的衛生局。');
      return fail('查不到這個案號，或查詢密碼不符。請確認後再試；連續輸錯 5 次會暫停查詢 15 分鐘。');
    }
    status.hidden = true;
    $(result, '[data-oa-res-title]').textContent = `案號 ${r.caseNo}（${r.bureau}受理）`;
    const ol = $(result, '[data-oa-timeline]');
    ol.textContent = '';
    for (const [i, s] of stageView(r).entries()) {
      const li = document.createElement('li');
      li.className = `c-jtl__item is-${s.state}`;
      if (s.state === 'current') li.setAttribute('aria-current', 'step');
      li.innerHTML = '<span class="c-jtl__dot" aria-hidden="true"></span><span class="c-jtl__body"><strong class="c-jtl__t"></strong><span class="c-jtl__d"></span></span>';
      li.querySelector('.c-jtl__dot').textContent = s.state === 'done' ? '✓' : String(i + 1);
      li.querySelector('.c-jtl__t').textContent = s.label;
      li.querySelector('.c-jtl__d').textContent = s.state === 'done' ? `完成 ${s.date ?? ''}` : s.state === 'current' ? '目前在這一步' : '尚未開始';
      ol.append(li);
    }
    // 第九十八輪（#196）：不顯示備註。即使收件系統回了 note 之類的欄位也不畫（備註可能含疾病、缺哪份診斷證明，屬特種個資）
    result.hidden = false; result.focus();
  });
}

/** WCAG 2.4.11：Chrome 把多行文字框捲進視窗時只對齊視窗底邊（不理 scroll-padding），手機底部分頁列會蓋住下半部；被蓋到就捲到中間 */
/**
 * 第一百輪（#233）：初始化完成（送出處理已掛好）才解鎖欄位、收起「線上填寫目前無法使用」的替代路徑。
 * 欄位在模板裡預設 disabled：沒有 JS、JS 載入失敗、設定讀不到或初始化中途出錯，表單都維持停用，不會被瀏覽器以 GET 把個資送進網址。
 */
export function unlock(root) {
  for (const el of root.querySelectorAll('[data-oa-lock]')) /** @type {HTMLButtonElement|HTMLFieldSetElement} */ (el).disabled = false;
  for (const el of root.querySelectorAll('[data-oa-nojs]')) /** @type {HTMLElement} */ (el).hidden = true;
}

function keepFocusVisible(root) {
  root.addEventListener('focusin', (e) => {
    const el = /** @type {HTMLElement} */ (e.target);
    const bar = /** @type {HTMLElement|null} */ (document.querySelector('.c-tabbar'));
    const limit = bar && bar.offsetParent !== null ? bar.getBoundingClientRect().top : innerHeight;
    if (el.getBoundingClientRect?.().bottom > limit) el.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
}

if (typeof document !== 'undefined') {
  for (const root of document.querySelectorAll('[data-oa]')) {
    let cfg;
    try { cfg = JSON.parse(root.querySelector('script[data-oa-cfg]')?.textContent ?? ''); } catch { continue; }
    keepFocusVisible(/** @type {HTMLElement} */ (root));
    // 教學模擬（mode 不是 post）不發任何收件請求；post 模式一定要有端點，否則維持停用
    if (cfg.mode === 'post' && !cfg.endpoint) continue;
    if (cfg.spec === 'status') initStatus(/** @type {HTMLElement} */ (root), cfg); else initWizard(/** @type {HTMLElement} */ (root), cfg);
    unlock(/** @type {HTMLElement} */ (root));
  }
}
