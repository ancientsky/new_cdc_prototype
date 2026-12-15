// 受聘僱外國人定期健檢日期查詢 /foreign-workers/health-check/（第九十輪，規格 FE-30）。
// 七語：使用者多半是移工、仲介與雇主，越南、印尼、泰、菲律賓語正好是本站的外語；外語為機器翻譯並在頁面標示。
// 版面依 Yulun 2026-12-15「方便、美觀、吸引人，同時注意無障礙」：
//   - 三步驟由上而下：身分別用大的選項卡（整張卡可點，原生 radio），選了才出現對應的日期欄（標籤會跟著變成「聘僱許可生效日」或「入國日」）。
//   - 結果是三張時間軸卡片，標「期間已過／現在就是健檢期間／下一次」與倒數天數，不只靠顏色（每張都有文字狀態）；
//     一鍵加入手機行事曆（.ics，三個期間各一個全天事件、提前 14 天提醒），也能列印。
//   - 結果寫進網址（?cat=…&d=…），雇主替多位員工查可以存成書籤。
//   - 規則與「滿三年後」說明放在頁面上，沒有 JavaScript 也看得到；計算規則在 src/client/fhc-rules.js，與測試共用。
import { html } from '../../../scripts/lib/render.mjs';
import { ldFor, pageHead, feedback } from './_partials.mjs';
import { FHC_CATEGORIES } from '../../client/fhc-rules.js';

const OLD = 'https://www.cdc.gov.tw';
const LINKS = [
  ['fhc.link.hospitals', `${OLD}/Category/Page/nU7y97g0GqJbB3kn5B-nPg`],
  ['fhc.link.forms', `${OLD}/Category/MPage/hBk-I9Y1XCUEqxmcgTssXg`],
  ['fhc.link.qa', `${OLD}/Category/MPage/s0RkNxEnp4yHSQE6N0Zr5w`],
];
const CLIENT_KEYS = ['fhc.row', 'fhc.window', 'fhc.st.done', 'fhc.st.now', 'fhc.st.next', 'fhc.st.later', 'fhc.until.start', 'fhc.until.end', 'fhc.err.format', 'fhc.err.future', 'fhc.warn.old', 'fhc.base.permit', 'fhc.base.entry', 'fhc.title'];

export function pages() { return [{ path: '/foreign-workers/health-check/', lang: '*', props: {} }]; }

export function meta(ctx) {
  return { title: ctx.t('fhc.title'), description: ctx.t('fhc.lead'), scripts: ['/assets/js/fhc.js'], styles: ['/assets/styles/subscribe.css'], jsonLd: ldFor(ctx, null, [{ label: ctx.t('fhc.title') }]), pagefind: { type: 'page', audience: ['public'] } };
}

export function render(ctx) {
  const { t, lang } = ctx;
  const keep = { n: '{n}', start: '{start}', end: '{end}' }; // 佔位符留給瀏覽器端代入（t() 會把沒給的變數換成空字串）
  // 送進瀏覽器時去掉「fhc.」前綴、點改底線：i18n-split 依 client 原始碼裡出現的 key 決定哪些字串進每頁都載的 i18n.<lang>.js，
  // 這些字串只有本頁要用，用短名稱就不會灌進全站（第九十輪第一版因此讓 th/ask 超出 JS 預算）
  const strings = Object.fromEntries(CLIENT_KEYS.map((k) => [k.slice(4).replace(/\./g, '_'), t(k, keep)]));
  return html`${pageHead(ctx, { trail: [{ label: t('services.title'), href: '/services/' }, { label: t('fhc.title') }], h1: t('fhc.title'), lead: t('fhc.lead') })}
${lang !== 'zh-TW' ? html`<p class="c-alert c-alert--info" role="note">${t('fhc.mt')}</p>` : ''}
<noscript><p class="c-alert c-alert--info">${t('fhc.nojs')}</p></noscript>
<form class="c-fhc" data-fhc hidden novalidate data-fhc-t="${JSON.stringify(strings)}" aria-labelledby="fhc-h">
  <h2 id="fhc-h" class="sr-only">${t('fhc.title')}</h2>
  <fieldset class="c-fhc__step"><legend class="c-fhc__legend">${t('fhc.step1')}</legend>
    <div class="c-fhc__cats">${Object.keys(FHC_CATEGORIES).map((k) => html`<label class="c-fhc__cat"><input type="radio" name="cat" value="${k}" aria-describedby="fhc-h-${k}"><span class="c-fhc__cattitle">${t(`fhc.cat.${k}`)}</span><span class="c-fhc__cathint" id="fhc-h-${k}">${t(`fhc.cat.${k}.hint`)}</span></label>`)}</div>
  </fieldset>
  <div class="c-fhc__step" data-fhc-date hidden>
    <p class="c-fhc__legend" aria-hidden="true">${t('fhc.step2')}</p>
    <div class="c-fhc__row">
      <div class="c-field"><label for="fhc-d" data-fhc-label>${t('fhc.base.permit')}</label>
        <input class="c-input" type="date" id="fhc-d" name="d" min="2000-01-01" aria-describedby="fhc-d-h fhc-d-err" required>
        <span class="c-field__hint" id="fhc-d-h">${t('fhc.base.hint')}</span>
        <span class="c-fhc__err" id="fhc-d-err" data-fhc-err></span></div>
      <button type="submit" class="c-btn">${t('fhc.calc')}</button>
    </div>
  </div>
  <div class="c-fhc__domestic c-alert c-alert--info" data-fhc-domestic hidden><p>${t('fhc.domestic')}</p></div>
  <section class="c-fhc__step" data-fhc-out hidden tabindex="-1" aria-labelledby="fhc-out-h">
    <h2 class="c-fhc__legend" id="fhc-out-h">${t('fhc.step3')}</h2>
    <p class="c-fhc__warn" data-fhc-warn hidden></p>
    <ol class="c-fhc__timeline" data-fhc-list></ol>
    <p class="c-linkrow c-fhc__acts"><button type="button" class="c-btn c-btn--ghost" data-fhc-ics>${t('fhc.ics')}</button> <button type="button" class="c-btn c-btn--ghost" data-fhc-print>${t('fhc.print')}</button></p>
  </section>
</form>
<section class="c-block c-fhc__rules" aria-labelledby="fhc-rule-h"><h2 id="fhc-rule-h">${t('fhc.rules.h')}</h2>
  <ul><li>${t('fhc.rule')}</li><li>${t('fhc.monthend')}</li></ul>
  <h3>${t('fhc.after3.h')}</h3>
  <ul><li>${t('fhc.after3.care')}</li><li>${t('fhc.after3.other')}</li></ul>
</section>
<section class="c-block" aria-labelledby="fhc-links-h"><h2 id="fhc-links-h">${t('fhc.links.h')}</h2>
  <ul class="c-linklist">${LINKS.map(([k, href]) => html`<li><a href="${href}" rel="noopener">${t(k)}</a></li>`)}</ul>
  <p class="c-fhc__help">${t('fhc.help')} <a class="c-btn c-btn--sm c-btn--ghost" href="tel:1955">1955</a></p>
</section>
${feedback(ctx, { page: ctx.path })}`;
}
