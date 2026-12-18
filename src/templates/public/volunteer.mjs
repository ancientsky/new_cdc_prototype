// /volunteer/（七語）母語志工翻譯校閱（第一百一十二輪；docs/volunteer-translation.md）。
//
// 頁首說明在建置時產生、七語齊備（沒有 JS 也看得到「這是什麼、怎麼運作、怎麼記錄貢獻」）；
// 操作區由 src/client/volunteer.js 驅動，任務清單與段落讀建置產生的 v1/volunteer/*.json。
// 操作區字串目前只有中文與英文（src/client/i18n.volunteer.js），其他語言頁整塊用英文並標 lang="en"，不在同一句混兩種語言。
// 示範站：資料只存在這個瀏覽器的 localStorage（和後台 /admin/volunteers/ 共用），什麼都不送出。
import { html, raw, jsonScript } from '../../../scripts/lib/render.mjs';
import { ldFor, pageHead } from './_partials.mjs';
import { volunteerStrings } from '../../client/i18n.volunteer.js';
import { VOL_LANGS, QA_LABEL, SCORE_VERSION, L2_RULE } from '../../client/volunteer-rules.js';
import { volunteerTasks } from '../../../scripts/lib/volunteer-tasks.mjs';

export function pages() { return [{ path: '/volunteer/', lang: '*', props: {} }]; }

export function meta(ctx) {
  const { intro } = volunteerStrings(ctx.lang);
  return {
    title: intro.title, description: intro.lead.slice(0, 150),
    styles: ['/assets/styles/volunteer.css'], scripts: ['/assets/js/volunteer.js'],
    jsonLd: ldFor(ctx, null, [{ label: intro.title }]),
  };
}

const LANG_NAME = { en: 'English', ja: '日本語', tl: 'Tagalog', vi: 'Tiếng Việt', id: 'Bahasa Indonesia', th: 'ไทย' };

export function render(ctx) {
  const { lang, url, site } = ctx;
  const { intro, app, appLang } = volunteerStrings(lang);
  const counts = Object.fromEntries(Object.entries(volunteerTasks(site).langs).map(([l, list]) => [l, list.length]));
  const data = {
    lang, appLang, defaultLang: VOL_LANGS.includes(lang) ? lang : 'vi', langNames: LANG_NAME, counts,
    base: url('/', { noLang: true }).replace(/\/$/, ''), pageBase: url('/').replace(/\/$/, ''), zhBase: url('/', { noLang: true }).replace(/\/$/, ''),
    strings: app, qa: QA_LABEL, scoreVersion: SCORE_VERSION, l2: L2_RULE,
    demo: site.config?.isPrototype !== false,
  };
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  return html`
${pageHead(ctx, { trail: [{ label: intro.title }], h1: intro.title, lead: intro.lead })}
<section class="c-vol__intro" aria-labelledby="vol-how-h">
  <h2 id="vol-how-h">${intro.how}</h2>
  <ol class="c-vol__steps"><li>${intro.step1}</li><li>${intro.step2}</li><li>${intro.step3}</li></ol>
  <p>${intro.credit}</p>
  <p class="muted">${intro.privacy}</p>
  <ul class="c-vol__counts" aria-label="${appLang === 'zh-TW' ? '各語言待校閱任務數' : 'Tasks waiting per language'}">${VOL_LANGS.map((l) => html`<li><span lang="${l}">${LANG_NAME[l]}</span> <strong>${counts[l]}</strong></li>`)}</ul>
  <p class="muted">${appLang === 'zh-TW' ? `共 ${total} 個「內容 × 語言」還是機器翻譯。` : `${total} content items × languages are still machine translations.`}</p>
  ${data.demo ? html`<p class="c-alert c-alert--info" role="note">${intro.proto}</p>` : ''}
  ${lang !== 'zh-TW' && lang !== 'en' ? html`<p class="muted">${intro.ui}</p>` : ''}
</section>
<noscript><p class="c-alert c-alert--info">${intro.noscript}</p></noscript>
<div class="c-vol" data-vol-app hidden${appLang !== lang ? raw(` lang="${appLang}"`) : ''}>
  <p class="sr-only" role="status" aria-live="polite" data-vol-live></p>
  <section class="c-vol__who" aria-labelledby="vol-who-h">
    <h2 id="vol-who-h">${app['who.h']}</h2>
    <div class="c-vol__whorow">
      <label for="vol-who">${app['who.demo']}</label>
      <select id="vol-who" class="c-input" data-vol-who><option value="">${app['who.none']}</option></select>
      <button type="button" class="c-btn c-btn--ghost" data-vol-register-open>${app['who.new']}</button>
      <span class="c-vol__badge" data-vol-badge hidden></span>
    </div>
    <form class="c-vol__reg" data-vol-register hidden novalidate aria-labelledby="vol-reg-h">
      <h3 id="vol-reg-h">${app['reg.h']}</h3>
      <div class="c-field"><label for="vol-nick">${app['reg.nick']}</label><input class="c-input" id="vol-nick" name="nickname" maxlength="24" required autocomplete="nickname"></div>
      <fieldset class="c-field"><legend>${app['reg.langs']}</legend>${VOL_LANGS.map((l) => html`<label class="c-checkrow"><input type="checkbox" name="langs" value="${l}"><span lang="${l}">${LANG_NAME[l]}</span></label>`)}</fieldset>
      <div class="c-field"><label for="vol-contact">${app['reg.contact']}</label><input class="c-input" id="vol-contact" name="contact" type="email" maxlength="254" autocomplete="email"></div>
      <label class="c-checkrow"><input type="checkbox" name="credit"><span>${app['reg.credit']}</span></label>
      <label class="c-checkrow"><input type="checkbox" name="agree" required><span>${app['reg.agree']}</span></label>
      <p class="c-field__err" data-vol-reg-err role="alert" hidden></p>
      <p><button type="submit" class="c-btn">${app['reg.submit']}</button></p>
    </form>
  </section>
  <nav class="c-vol__tabs" aria-label="${app['who.h']}">
    <button type="button" class="c-btn c-btn--ghost" data-vol-tab="tasks" aria-pressed="true">${app['tabs.tasks']}</button>
    <button type="button" class="c-btn c-btn--ghost" data-vol-tab="me" aria-pressed="false">${app['tabs.me']}</button>
    <button type="button" class="c-btn c-btn--ghost" data-vol-tab="board" aria-pressed="false">${app['tabs.board']}</button>
  </nav>
  <section data-vol-view="tasks" aria-labelledby="vol-tasks-h">
    <h2 id="vol-tasks-h" class="sr-only">${app['tabs.tasks']}</h2>
    <div class="c-vol__filters">
      <label for="vol-lang">${app['tasks.lang']}</label>
      <select id="vol-lang" class="c-input" data-vol-lang>${VOL_LANGS.map((l) => html`<option value="${l}" lang="${l}">${LANG_NAME[l]}（${counts[l]}）</option>`)}</select>
      <label class="c-checkrow"><input type="checkbox" data-vol-only><span>${app['tasks.only']}</span></label>
    </div>
    <p class="muted" data-vol-tasks-note></p>
    <ul class="c-vol__tasks" data-vol-tasks></ul>
  </section>
  <section data-vol-view="work" hidden aria-labelledby="vol-work-h">
    <p><button type="button" class="c-btn c-btn--ghost" data-vol-back>${app['work.back']}</button></p>
    <h2 id="vol-work-h" tabindex="-1" data-vol-work-title></h2>
    <p class="c-alert c-alert--overdue" role="note">${app['work.draft']} <a data-vol-work-page href="#">${app['work.page']}</a></p>
    <div data-vol-work-meta class="muted"></div>
    <form data-vol-work novalidate><ol class="c-vol__segs" data-vol-segs></ol>
      <div class="c-vol__submit"><span data-vol-progress class="muted"></span> <button type="submit" class="c-btn" data-vol-submit></button></div>
      <p class="c-field__err" data-vol-work-err role="alert" hidden></p>
    </form>
    <div data-vol-work-done hidden></div>
  </section>
  <section data-vol-view="me" hidden aria-labelledby="vol-me-h"><h2 id="vol-me-h">${app['me.h']}</h2><div data-vol-me></div></section>
  <section data-vol-view="board" hidden aria-labelledby="vol-board-h"><h2 id="vol-board-h">${app['board.h']}</h2>
    <div class="c-vol__filters"><label for="vol-board-lang">${app['tasks.lang']}</label><select id="vol-board-lang" class="c-input" data-vol-board-lang><option value="">${app['board.all']}</option>${VOL_LANGS.map((l) => html`<option value="${l}" lang="${l}">${LANG_NAME[l]}</option>`)}</select></div>
    <div data-vol-board></div></section>
</div>
<script type="application/json" id="vol-data">${raw(jsonScript(data))}</script>`;
}
