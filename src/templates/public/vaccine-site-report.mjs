// 第八十三輪：疫苗地圖「院所資訊有誤回報」（/vaccines/sites/report/，七種語言都產生；docs/map-integration.md §2.3）。
// 疫苗地圖（vaxmap-next）院所卡片的「資訊有誤？」連到這裡：{新官網}{語言路徑}/vaccines/sites/report/?code={醫事機構代碼}，只帶代碼。
// vaxmap 有 7 種語言的連結（韓文改連英文），所以這頁 lang:'*'：連過來不會 404。
//
// 設計重點（為什麼這樣做）：
//   - 不收個資：只有院所代碼、錯誤類型、說明三欄。回報對象是院所資料，不需要知道是誰回報；不收就不必管保存、查閱、外洩。
//   - 收件單位用 site.config.mjs forms.siteReport.receiver（Yulun 2026-12-15：先由資訊室收），送到哪裡用 FORM_SITE_REPORT_ENDPOINT；
//     兩者改設定就能換，不必改這支模板。沒有端點 ⇒ 原型模擬：不連網，只把「會送出的內容」顯示在頁面上。
//   - 讓回報者確認是哪一家：建置時從接種點快照算出「代碼前 4 碼 → 縣市檔」（每個前綴只對應一個縣市），
//     瀏覽器只抓那一個縣市檔（gzip 約 5–25 KB，與接種點清單共用同一份 /v1/vaccine-sites/ 與 HTTP 快取），找到就顯示院所名稱與地址。
//     找不到、快照不存在都不擋送出：快照可能比地圖舊一點，院所確實存在的回報不能因此送不出去。
//   - 互動只在本頁載入 site-report.js（不進 ui.js、answer/）；畫面字串由這裡放進 JSON 資料島，不進每頁都載的 i18n.<lang>.js。
import { html, raw, esc, jsonScript } from '../../../scripts/lib/render.mjs';
import { ldFor, pageHead, unitName } from './_partials.mjs';
import { formOf, formNotice } from './_forms.mjs';
import { ERROR_TYPES, NOTE_MAX, buildPrefixMap } from '../../client/site-report-rules.js';

export const PATH = '/vaccines/sites/report/';
const KEY = 'siteReport';

export function meta(ctx) {
  const t = ctx.t;
  return {
    title: t('sitereport.title'),
    description: t('sitereport.lead'),
    scripts: ['/assets/js/site-report.js'],
    styles: ['/assets/styles/careers.css'],
    jsonLd: ldFor(ctx, null, [{ label: t('nav.vaccines'), href: '/vaccines/' }, { label: t('sitereport.title') }]),
  };
}

// 前綴表每次建置只算一次（7 種語言的頁面共用）
const prefixCache = new WeakMap();
function prefixesOf(site) {
  if (!site || typeof site !== 'object') return {};
  if (!prefixCache.has(site)) {
    const snap = site.snapshots?.vaccineSites;
    prefixCache.set(site, snap?.mode === 'missing' || !Array.isArray(snap?.sites) ? {} : buildPrefixMap(snap.sites, site.counties ?? []));
  }
  return prefixCache.get(site);
}

/** 瀏覽器要的字串：佔位（{name} 等）留給 site-report.js 填，所以把每個佔位「替換成自己」 */
function strings(ctx, receiverName) {
  const { t } = ctx;
  const keep = { name: '{name}', addr: '{addr}', n: '{n}', max: '{max}' };
  const S = {
    count: t('sitereport.count', keep),
    loading: t('sitereport.site.loading'),
    found: t('sitereport.site.found', keep),
    notfound: t('sitereport.site.notfound'),
    errTitle: t('sitereport.err.t'),
    mockDone: t('sitereport.mock.done', { unit: receiverName }),
  };
  for (const k of ['code.required', 'code.format', 'type.required', 'note.required', 'note.long', 'note.personal']) S[`err.${k}`] = t(`sitereport.err.${k}`);
  return S;
}

export function render(ctx) {
  const { t, url, site, lang } = ctx;
  const f = formOf(ctx, KEY);
  const receiverName = f.receiver ? unitName(ctx, f.receiver) : '';
  const mock = f.active !== 'post';
  const cfg = {
    mode: f.active,
    endpoint: f.endpoint,
    api: url('/v1/vaccine-sites/', { noLang: true }),
    prefixes: prefixesOf(site),
    lang,
    max: NOTE_MAX,
    S: strings(ctx, receiverName),
  };
  const vaxmapUrl = site?.config?.vaxmapUrl ?? '';
  // post 模式給 action／method：沒有 JS 也能用一般表單 POST 送到收件系統（與署長信箱 post 模式相同）
  const formAttrs = mock ? raw('') : raw(` action="${esc(f.endpoint)}" method="post"`);
  return html`${pageHead(ctx, { trail: [{ label: t('nav.vaccines'), href: '/vaccines/' }, { label: t('sitereport.title') }], h1: t('sitereport.title'), lead: t('sitereport.lead') })}
<div class="c-apply c-sitereport" data-site-report>
  <div class="c-callout c-callout--hotline" role="note"><p>${t('sitereport.urgent')} <a href="tel:1922"><strong>1922</strong></a>${lang === 'zh-TW' ? '。' : '.'}</p></div>
  ${mock ? html`<div class="c-demo-banner" role="note" data-demo-banner><span class="c-demo-banner__ic" aria-hidden="true">!</span><div><strong>${t('sitereport.demo')}</strong></div></div>` : ''}
  ${formNotice(ctx, KEY, { pii: false })}
  <p class="c-alert c-alert--overdue" data-sr-nopii>${t('sitereport.nopii')}</p>
  <div class="c-alert c-alert--overdue c-apply__errors" role="alert" tabindex="-1" data-sr-errors hidden><strong data-sr-errors-t></strong><ul data-sr-errors-list></ul></div>
  <form class="c-apply__form" data-sr-form data-form="site-report" novalidate${formAttrs}>
    <div class="c-field">
      <label for="sr-code">${t('sitereport.f.code')} <span class="c-req" aria-hidden="true">*</span></label>
      <input id="sr-code" class="c-input" name="code" type="text" required maxlength="16" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="sr-code-h sr-code-e" data-sr-code>
      <p class="c-field__hint" id="sr-code-h">${t('sitereport.f.code.hint')}</p>
      <p class="c-field__err" id="sr-code-e" data-sr-err="code" hidden></p>
      <p class="c-field__hint" role="status" aria-live="polite" data-sr-site></p>
    </div>
    <fieldset class="c-fieldset" aria-describedby="sr-type-e">
      <legend>${t('sitereport.f.type')} <span class="c-req" aria-hidden="true">*</span></legend>
      ${ERROR_TYPES.map((k) => html`<label class="c-checkrow"><input type="radio" name="type" value="${k}" required data-sr-type> <span>${t(`sitereport.type.${k}`)}</span></label>`)}
      <p class="c-field__err" id="sr-type-e" data-sr-err="type" hidden></p>
    </fieldset>
    <div class="c-field">
      <label for="sr-note">${t('sitereport.f.note')} <span class="c-opt">${t('sitereport.f.note.opt')}</span></label>
      <textarea id="sr-note" class="c-input c-textarea" name="note" rows="5" maxlength="${NOTE_MAX}" aria-describedby="sr-note-h sr-note-n sr-note-e" data-sr-note></textarea>
      <p class="c-field__hint" id="sr-note-h">${t('sitereport.f.note.hint')}</p>
      <p class="c-field__hint" id="sr-note-n" data-sr-count>${t('sitereport.count', { n: 0, max: NOTE_MAX })}</p>
      <p class="c-field__err" id="sr-note-e" data-sr-err="note" hidden></p>
    </div>
    <p><button type="submit" class="c-btn">${t('form.send')}</button></p>
    <p class="c-mailform__status" role="status" aria-live="polite" tabindex="-1" data-sr-status hidden></p>
  </form>
  ${mock ? html`<noscript><p class="c-alert c-alert--overdue">${t('sitereport.noscript')}</p></noscript>
  <section class="c-apply__summary" aria-labelledby="sr-pv-h" data-sr-preview hidden><h2 id="sr-pv-h">${t('sitereport.preview.t')}</h2><pre class="c-mailpreview__body" tabindex="0" aria-labelledby="sr-pv-h" data-sr-preview-body></pre></section>` : ''}
  <nav class="c-sitereport__related" aria-labelledby="sr-rel-h"><h2 id="sr-rel-h">${t('sitereport.related')}</h2>
    <ul class="c-linklist">
      ${vaxmapUrl ? html`<li><a href="${vaxmapUrl}" rel="noopener">${t('sitereport.back.map')}<span aria-hidden="true"> ↗</span><span class="sr-only"> (${t('external')})</span></a></li>` : ''}
      <li><a href="${url('/vaccines/')}">${t('nav.vaccines')}</a></li>
      <li><a href="${url('/vaccines/schedule/')}">${t('vxs.title')}</a></li>
      <li><a href="${url('/contact/')}">${t('contact.title')}</a></li>
    </ul>
  </nav>
  <script type="application/json" data-sr-cfg>${raw(jsonScript(cfg))}</script>
</div>`;
}

export function pages() { return [{ path: PATH, lang: '*', props: {} }]; }
