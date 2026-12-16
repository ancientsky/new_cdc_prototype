// 第九十四輪：線上申請四頁（只有中文版；承辦與收件都在國內，外語版待需求確認）。
//   /apply/archives-application/online/        檔案應用線上申請（收件：秘書室）
//   /apply/vaccine-injury-compensation/online/ 預防接種受害救濟線上申請（收件：接種所在地衛生局，急性傳染病組彙辦）
//   /apply/vaccine-injury-compensation/status/ 救濟申請進度查詢（案號＋申請時自設的查詢密碼；第九十八輪 #196）
//   /contact/survey/                            署長信箱滿意度問卷（不收個資）
//
// 設計重點（docs/online-apply.md）：
//   - 欄位、必填、格式、錯誤訊息都來自 src/client/online-apply-rules.js 同一份規格；本模板只負責畫出來。
//   - 分步驟：有 JavaScript 時一次只顯示一步（步驟膠囊標 aria-current="step"），每步按「下一步」就檢查、錯誤摘要可點回欄位；
//     最後一步顯示「確認內容」清單。沒有 JavaScript 時全部步驟一次展開，post 模式仍可一般表單 POST 送出。
//   - 收件系統是設定（site.config.mjs forms.*），沒設端點就是原型模擬：不連網、不存瀏覽器，只顯示「會送出的內容」。
import { html, raw, esc, jsonScript } from '../../../scripts/lib/render.mjs';
import { ldFor, pageHead, unitName } from './_partials.mjs';
import { formOf, formNotice } from './_forms.mjs';
import { SPECS, ARCHIVE_ROWS_MAX, VICP_STAGES, DEMO_CASES, SECRET_MAX } from '../../client/online-apply-rules.js';

export const ROUTES = {
  '/apply/archives-application/online/': { kind: 'wizard', spec: 'archives', service: 'service.archives-application', back: '/apply/archives-application/' },
  '/apply/vaccine-injury-compensation/online/': { kind: 'wizard', spec: 'vicp', service: 'service.vaccine-injury-compensation', back: '/apply/vaccine-injury-compensation/' },
  '/apply/vaccine-injury-compensation/status/': { kind: 'status', service: 'service.vaccine-injury-compensation', back: '/apply/vaccine-injury-compensation/' },
  '/contact/survey/': { kind: 'wizard', spec: 'survey', back: '/contact/' },
};
const STATUS_KEY = 'vicpStatus';
const TITLES = { status: '預防接種受害救濟申請進度查詢' };
const LEADS = {
  archives: '列出要申請的檔案，三個步驟完成。秘書室受理後會以電子郵件通知閱覽時間或複製費用。',
  vicp: '四個步驟填好申請資料，會送到接種所在地的衛生局；衛生局會聯絡您補齊病歷與證明文件。',
  survey: '謝謝您使用署長信箱。花一分鐘告訴我們回覆得好不好，我們會用來改善服務。',
  status: '輸入衛生局受理時給您的案號，以及申請時自己設定的查詢密碼，就能看到目前進行到哪一個階段。',
};

const titleOf = (r) => (r.kind === 'status' ? TITLES.status : SPECS[r.spec].title);
function trailOf(ctx, path, r) {
  const sv = r.service ? ctx.site.byId.get(r.service) : null;
  if (path === '/contact/survey/') return [{ label: ctx.t('contact.title'), href: '/contact/' }, { label: titleOf(r) }];
  return [{ label: ctx.t('apply.title'), href: '/apply/' }, ...(sv ? [{ label: sv.title, href: r.back }] : []), { label: titleOf(r) }];
}

export function meta(ctx, { path }) {
  const r = ROUTES[path];
  return {
    title: titleOf(r),
    description: LEADS[r.spec ?? 'status'],
    noindex: r.kind === 'status',
    scripts: ['/assets/js/online-apply.js'],
    styles: ['/assets/styles/careers.css', '/assets/styles/apply-online.css'],
    jsonLd: ldFor(ctx, null, trailOf(ctx, path, r)),
  };
}

/* ───────── 欄位 ───────── */
const req = (f) => (f.required ? html` <span class="c-req" aria-hidden="true">*</span><span class="sr-only">（必填）</span>` : html` <span class="c-opt">（選填）</span>`);
const desc = (id, f) => [f.hint ? `${id}-h` : '', `${id}-e`].filter(Boolean).join(' ');

function rowsField(id, f) {
  const row = (n) => html`<li class="c-oa-row" data-oa-row="${n}">
    <p class="c-oa-row__n" aria-hidden="true">${n}</p>
    ${(f.sub ?? []).map((s) => html`<div class="c-field"><label for="${id}-${s.name}-${n}">${s.label}（第 ${n} 筆）${n === 1 && s.required ? req(s) : ''}</label>
      <input class="c-input" id="${id}-${s.name}-${n}" name="${f.name}_${s.name}_${n}" type="text" maxlength="${s.max ?? 100}"${n === 1 && s.required ? raw(' aria-required="true"') : ''}></div>`)}
    ${n > 1 ? html`<button type="button" class="c-btn c-btn--ghost c-btn--sm c-oa-row__rm" data-oa-rm hidden>移除第 ${n} 筆</button>` : ''}
  </li>`;
  return html`<fieldset class="c-fieldset c-oa-rows" aria-describedby="${id}-e" data-oa-rows="${f.name}" data-oa-max="${ARCHIVE_ROWS_MAX}">
    <legend>${f.label}${req(f)}</legend>
    <ol class="c-oa-rows__list" data-oa-rowlist>${row(1)}${row(2)}</ol>
    <p><button type="button" class="c-btn c-btn--ghost c-btn--sm" data-oa-add hidden>＋ 再加一筆</button> <span class="muted" data-oa-rowcount aria-live="polite"></span></p>
    <p class="c-field__err" id="${id}-e" data-oa-err="${f.name}" hidden></p>
  </fieldset>`;
}

function field(ctx, f, { counties }) {
  const id = `oa-${f.name}`;
  if (f.type === 'rows') return rowsField(id, f);
  const hint = f.hint ? html`<p class="c-field__hint" id="${id}-h">${f.hint}</p>` : '';
  const err = html`<p class="c-field__err" id="${id}-e" data-oa-err="${f.name}" hidden></p>`;
  if (f.type === 'radio') {
    const rating = f.options.length === 5 && f.options.every((o) => /^\d$/.test(o.value));
    return html`<fieldset class="c-fieldset${rating ? ' c-oa-rating' : ' c-oa-choices'}" aria-describedby="${desc(id, f)}" data-oa-field="${f.name}">
      <legend>${f.label}${req(f)}</legend>${hint}
      <div class="c-oa-opts">${f.options.map((o, i) => html`<label class="c-oa-opt"><input type="radio" name="${f.name}" value="${o.value}"${i === 0 ? raw(` id="${id}"`) : ''}${f.required ? raw(' required') : ''}> <span>${rating ? html`<strong aria-hidden="true">${o.value}</strong> ` : ''}${o.label}</span></label>`)}</div>
      ${err}
    </fieldset>`;
  }
  if (f.type === 'checkbox') return html`<div class="c-field c-field--check" data-oa-field="${f.name}"><label class="c-checkrow" for="${id}"><input type="checkbox" id="${id}" name="${f.name}" value="yes" aria-describedby="${id}-e"> <span>${f.label}${req(f)}</span></label>${err}</div>`;
  const common = raw(` id="${id}" name="${f.name}"${f.required ? ' aria-required="true"' : ''}${f.autocomplete ? ` autocomplete="${f.autocomplete}"` : ''} aria-describedby="${desc(id, f)}"`);
  let input;
  if (f.type === 'select') {
    const opts = f.name === 'county' ? counties.map((c) => ({ value: c, label: c })) : f.options;
    input = html`<select class="c-input"${common}><option value="">請選擇</option>${opts.map((o) => html`<option value="${o.value}">${o.label}</option>`)}</select>`;
  } else if (f.type === 'textarea') input = html`<textarea class="c-input c-textarea" rows="${f.max > 500 ? 5 : 3}" maxlength="${f.max}"${common} data-oa-count="${f.max}"></textarea><p class="c-field__hint muted" data-oa-counter="${f.name}" aria-live="polite">0／${f.max} 字</p>`;
  else input = html`<input class="c-input" type="${f.type}"${f.max ? raw(` maxlength="${f.max}"`) : ''}${f.type === 'date' && f.past ? raw(` max="${esc(ctx.site.today)}"`) : ''}${f.type === 'tel' ? raw(' inputmode="tel"') : ''}${common}>`;
  return html`<div class="c-field" data-oa-field="${f.name}"><label for="${id}">${f.label}${req(f)}</label>${hint}${input}${err}</div>`;
}

/* ───────── 分步驟表單 ───────── */
function wizard(ctx, path, r) {
  const { site } = ctx;
  const spec = SPECS[r.spec];
  const f = formOf(ctx, spec.formKey);
  const mock = f.active !== 'post';
  const counties = (site.counties ?? []).map((c) => c.name ?? c).filter(Boolean);
  const receiverName = r.spec === 'vicp' ? '接種所在地的縣市衛生局' : (f.receiver ? unitName(ctx, f.receiver) : '');
  const many = spec.steps.length > 1;
  const cfg = { spec: r.spec, mode: f.active, endpoint: f.endpoint, form: spec.form, today: site.today, receiver: receiverName };
  const formAttrs = mock ? raw('') : raw(` action="${esc(f.endpoint)}" method="post"`);
  return html`${pageHead(ctx, { trail: trailOf(ctx, path, r), h1: spec.title, lead: LEADS[r.spec] })}
<div class="c-apply c-oa" data-oa>
  ${mock ? html`<div class="c-demo-banner" role="note"><span class="c-demo-banner__ic" aria-hidden="true">!</span><div><strong>原型模擬：</strong>按送出不會真的寄出，也不會存在瀏覽器；只會在頁面上顯示「會送給${receiverName}的內容」。</div></div>` : ''}
  ${formNotice(ctx, spec.formKey, { pii: r.spec !== 'survey' })}
  ${r.spec !== 'survey' ? html`<p class="muted c-oa__privacy">為了保護個資，填寫內容不會暫存在瀏覽器；重新整理頁面就會清空，請一次填完。</p>` : ''}
  ${many ? html`<ol class="c-apply__steps" data-oa-steps aria-label="申請步驟">${spec.steps.map((s, i) => html`<li${i === 0 ? raw(' aria-current="step"') : ''} data-oa-stepchip="${i}"><span class="c-apply__stepn" aria-hidden="true">${i + 1}</span><span><span class="sr-only">第 ${i + 1} 步，共 ${spec.steps.length} 步：</span>${s.title}</span></li>`)}</ol>` : ''}
  <div class="c-alert c-alert--overdue c-apply__errors" role="alert" tabindex="-1" data-oa-errors hidden><strong>請修正以下欄位：</strong><ul data-oa-errlist></ul></div>
  <form class="c-apply__form" data-oa-form data-form="${spec.form}" novalidate${formAttrs}>
    ${spec.steps.map((s, i) => html`<fieldset class="c-apply__step" data-oa-step="${i}" id="oa-step-${s.key}">
      <legend>${many ? `${i + 1}. ` : ''}${s.title}</legend>
      ${s.intro ? html`<p class="c-field__hint">${s.intro}</p>` : ''}
      ${s.key === 'confirm' ? html`<section class="c-apply__summary" aria-labelledby="oa-sum-h" data-oa-summary hidden><h3 id="oa-sum-h">請確認填寫內容</h3><dl data-oa-sumlist></dl></section>` : ''}
      ${s.fields.map((fl) => field(ctx, fl, { counties }))}
      ${r.spec === 'vicp' && s.key === 'vaccination' ? html`<p class="c-oa__bureau" role="status" aria-live="polite" data-oa-bureau></p>` : ''}
    </fieldset>`)}
    <div class="c-apply__nav">
      ${many ? html`<button type="button" class="c-btn c-btn--ghost" data-oa-prev hidden>← 上一步</button><button type="button" class="c-btn" data-oa-next hidden>下一步 →</button>` : ''}
      <button type="submit" class="c-btn" data-oa-submit>${r.spec === 'survey' ? '送出問卷' : '確認送出'}</button>
    </div>
    <p class="c-mailform__status" role="status" aria-live="polite" tabindex="-1" data-oa-status hidden></p>
  </form>
  <section class="c-receipt" tabindex="-1" aria-labelledby="oa-done-h" data-oa-done hidden>
    <h2 id="oa-done-h">${r.spec === 'survey' ? '謝謝您的回饋' : '已送出'}</h2>
    <p class="c-receipt__lead" data-oa-done-msg></p>
    ${mock ? html`<details class="c-source-card"><summary>原型：會送出的內容</summary><pre class="c-mailpreview__body" tabindex="0" data-oa-preview></pre></details>` : ''}
    <p><a href="${ctx.url(r.back)}">← 回到${r.spec === 'survey' ? '聯絡我們' : '申請說明'}</a></p>
  </section>
  ${mock ? html`<noscript><p class="c-alert c-alert--overdue">原型模擬需要 JavaScript 才能顯示送出內容。</p></noscript>` : ''}
  <script type="application/json" data-oa-cfg>${raw(jsonScript(cfg))}</script>
</div>`;
}

/* ───────── 進度查詢 ───────── */
function status(ctx, path, r) {
  const f = formOf(ctx, STATUS_KEY);
  const mock = f.active !== 'post';
  const cfg = { spec: 'status', mode: f.active, endpoint: f.endpoint, form: 'vicp-status', stages: VICP_STAGES };
  return html`${pageHead(ctx, { trail: trailOf(ctx, path, r), h1: TITLES.status, lead: LEADS.status })}
<div class="c-apply c-oa" data-oa>
  ${mock ? html`<div class="c-demo-banner" role="note"><span class="c-demo-banner__ic" aria-hidden="true">!</span><div><strong>原型模擬：</strong>只能查示範案件：${Object.entries(DEMO_CASES).map(([no, c], i) => html`${i ? '；' : ''}案號 <strong class="c-oa__demo">${no}</strong>、查詢密碼 <strong class="c-oa__demo">${c.secret}</strong>`)}。連續輸錯 5 次會暫停 15 分鐘（示範只在這個分頁有效，重新整理就重來；正式的鎖定在收件系統）。</div></div>` : ''}
  ${formNotice(ctx, STATUS_KEY)}
  <div class="c-alert c-alert--overdue c-apply__errors" role="alert" tabindex="-1" data-oa-errors hidden><strong>請修正以下欄位：</strong><ul data-oa-errlist></ul></div>
  <form class="c-apply__form c-oa-status" data-oa-status-form data-form="vicp-status" novalidate>
    <div class="c-oa-status__row">
      <div class="c-field"><label for="oa-caseNo">案號 <span class="c-req" aria-hidden="true">*</span><span class="sr-only">（必填）</span></label>
        <input class="c-input" id="oa-caseNo" name="caseNo" type="text" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="VICP-115-7K3M-9QX2-0" aria-required="true" aria-describedby="oa-caseNo-h oa-caseNo-e">
        <p class="c-field__hint" id="oa-caseNo-h">衛生局受理通知上的案號（英文字母大小寫都可以）。</p><p class="c-field__err" id="oa-caseNo-e" data-oa-err="caseNo" hidden></p></div>
      <div class="c-field"><label for="oa-secret">查詢密碼 <span class="c-req" aria-hidden="true">*</span><span class="sr-only">（必填）</span></label>
        <input class="c-input" id="oa-secret" name="secret" type="password" maxlength="${SECRET_MAX}" autocomplete="current-password" aria-required="true" aria-describedby="oa-secret-h oa-secret-e">
        <p class="c-field__hint" id="oa-secret-h">線上申請時自己設定的密碼。忘記了請洽受理的衛生局，核對身分後協助重設。</p><p class="c-field__err" id="oa-secret-e" data-oa-err="secret" hidden></p></div>
    </div>
    <p><button type="submit" class="c-btn">查詢進度</button></p>
    <p class="c-mailform__status" role="status" aria-live="polite" tabindex="-1" data-oa-status hidden></p>
  </form>
  <section class="c-oa-result" tabindex="-1" aria-labelledby="oa-res-h" data-oa-result hidden>
    <h2 id="oa-res-h" data-oa-res-title>查詢結果</h2>
    <ol class="c-jtl" data-oa-timeline aria-label="辦理進度"></ol>
    <p>這裡只顯示目前進行到哪個階段。需要補哪些文件、審議結果等細節，衛生局與疾管署會以電話、信件或公文通知您，不會顯示在網頁上。</p>
    <p class="muted">審議時間依案件複雜度與補件情形不同；正式結果以衛生局與疾管署公文為準。</p>
  </section>
  <p><a href="${ctx.url(r.back)}">← 預防接種受害救濟申請說明</a></p>
  <script type="application/json" data-oa-cfg>${raw(jsonScript(cfg))}</script>
</div>`;
}

export function render(ctx, { path }) {
  const r = ROUTES[path];
  return r.kind === 'status' ? status(ctx, path, r) : wizard(ctx, path, r);
}

export function pages() { return Object.keys(ROUTES).map((path) => ({ path, lang: 'zh-TW', props: { path } })); }
