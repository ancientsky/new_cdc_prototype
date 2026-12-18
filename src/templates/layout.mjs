// 共用版面：topbar／header／主選單／翻譯狀態列／頁尾／手機底部 tab。
// meta 介面：{ title, description, body, jsonLd[], noindex, bodyClass, scripts[], item, canonicalPath, hideTranslationBar }
import { html, raw, esc, jsonScript, makeUrl } from '../../scripts/lib/render.mjs';
import { t as i18nT } from '../client/i18n.js';
import { config } from '../../site.config.mjs';
import * as JL from '../../scripts/lib/jsonld.mjs';
import { pausedBanner, translationBadge, unitName, countiesIsland } from './public/_partials.mjs';
import { needsVolunteer } from '../../scripts/lib/volunteer-tasks.mjs';
import { pagefindFor, pagefindMarks } from './public/_pagefind.mjs';
import { intlTopic } from './public/_international.mjs';
import { PANEL_OF, navPanelHtml } from './public/_nav-panels.mjs';
import { themeSlug, themeCssPath } from '../../scripts/lib/theme.mjs';
import { analyticsSetting, CONSENT_VERSION } from '../../scripts/lib/analytics.mjs';
import { PATH as RESEARCH_MEDIA } from './public/research-media.mjs';

// 介面（UI 字串）本身的翻譯審核狀態；內容頁則看 item.languages[lang]
const UI_TRANSLATION = { en: { status: 'reviewed', date: '2026-09-10' } };

// 第七十三輪：html`` 會把 href／src 插值的 data: 協定改成 #（safeHref）；站台自己的常數 favicon 是可信來源，用 raw(esc()) 明確標示放行。
const FAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%231b5e3f'/%3E%3Cpath d='M14 7h4v7h7v4h-7v7h-4v-7H7v-4h7z' fill='%23fff'/%3E%3C/svg%3E";

// 第七十五輪（檢測碼 HM1110103C）：語言選單的地球圖示。以前是字串裡的 🌐 表情符號，新版規範要求表情符號提供 title；
// 改成 aria-hidden 的 SVG（裝飾，旁邊已有可見文字「語言／Language」），報讀與檢測工具都不會把它當成需要替代文字的字符。
const GLOBE = raw('<svg class="i-globe" aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" fill="none" stroke="currentColor" stroke-width="2"/></svg>');

// 第七十二輪（docs/performance-lighthouse.md §4.9）：網址帶 ?q= 時在 <html> 標 data-q，CSS 用它在首次繪製前就把答案區／搜尋結果區撐到一個視窗高
export const EARLY_JS = `try{var d=document.documentElement;d.classList.add('js');var v=new URLSearchParams(location.search).get('view')||localStorage.getItem('cdc.view');if(v==='pro')d.dataset.view='pro';if(new URLSearchParams(location.search).has('q'))d.dataset.q='1'}catch(e){document.documentElement.classList.add('js')}`;

// 頁尾分組（第十七輪 fat footer）：服務／關於與政策／開發者與開放資料／聯絡。民眾主選單不放機關型入口，全站地圖集中在頁尾；首頁不再另放「更多服務」。
// 第七十一輪（U8）：「服務」欄 14 項以前一字排開、無明顯順序，要逐項掃讀。改成同一欄內兩小組：民眾要辦事的（申辦、通報、檢驗、訂閱、搜尋）
// 與想了解機關的（出版、研究、人才、採購、公告、宣導、互動、應用）。欄數、連結總數都不變；小標用 <p> 而非 h3（欄標題已是 h2，頁尾層級保持簡單），
// 每組 <ul> 以 aria-labelledby 指向小標，報讀時仍知道是哪一組。第三個元素是連結下方的一行說明（訂閱）。
export const FOOT_SERVICES = [
  { id: 'ft-svc-citizen', key: 'footer.sub.citizen', links: [
    ['/apply/', 'more.apply'], ['/report/', 'more.report'], ['/lab/', 'more.lab'], ['/subscribe/', 'footer.subscribe', 'footer.subscribe.note'], ['/search/', 'footer.search'],
  ] },
  { id: 'ft-svc-agency', key: 'footer.sub.agency', links: [
    ['/publications/', 'more.publications'], ['/research/', 'more.research'], ['/careers/', 'more.careers'], ['/procurement/', 'more.procurement'], ['/notices/', 'more.notices'],
    ['/media/', 'services.media'], ['/campaigns/', 'campaigns.title'], ['/play/', 'play.title'], ['/services/', 'services.title'],
  ] },
];

function translationBar(ctx, item, hide) {
  const { lang, t, fmtDate, site } = ctx;
  if (lang === 'zh-TW' || hide) return '';
  // 第六輪：內容的來源語言不是中文（如國際合作區塊以英文為準）。來源語言頁不是譯文，不顯示「已審核譯文」（頁內有語言權威性提示）；
  // 其他語言的譯文頁，「查看原文」要連到來源語言版而不是中文
  const srcLang = item?.sourceLang && item.sourceLang !== 'zh-TW' ? item.sourceLang : null;
  if (srcLang && lang === srcLang) return '';
  let status, date, stale = false;
  if (item?.languages) {
    const l = item.languages[lang];
    status = l?.status ?? 'none';
    date = l?.reviewedAt;
    stale = !!item.gov?.translationStale?.[lang];
  } else {
    const u = UI_TRANSLATION[lang];
    status = u?.status ?? 'machine';
    date = u?.date;
  }
  const kind = status === 'reviewed' ? 'reviewed' : status === 'machine' ? 'machine' : 'none';
  const origCode = srcLang && ctx.alternates?.includes(srcLang) ? srcLang : 'zh-TW';
  const origDef = config.langs.find((l) => l.code === origCode);
  const zhHref = ctx.alternates?.includes(origCode) ? (origCode === 'zh-TW' ? ctx.url(ctx.path ?? '/', { noLang: true }) : `${config.basePath}${origDef.path}${ctx.path ?? '/'}`) : ctx.url('/', { noLang: true });
  const origLabel = origCode === 'zh-TW' ? t('translation.original') : t('authority.view', { lang: t(`langname.${origCode}`) });
  const text = kind === 'reviewed' ? t('translation.bar.reviewed', { date: fmtDate(date) }) : kind === 'machine' ? t('translation.bar.machine') : t('translation.bar.none');
  void site;
  return html`<aside class="c-translation-bar c-translation-bar--${kind}" aria-label="${t('translation.label')}"><div class="wrap c-translation-bar__in">
  ${translationBadge(ctx, kind)}
  <span class="c-translation-bar__text">${text}${stale ? html` <b>${t('translation.stale')}</b>` : ''}</span>
  <a href="${zhHref}" hreflang="${origCode}" lang="${origCode}" class="c-translation-bar__orig">${origLabel}</a>
  ${kind === 'machine' && item?.id && needsVolunteer(item, lang) ? html`<a href="${ctx.url('/volunteer/')}?item=${encodeURIComponent(item.id)}&amp;lang=${lang}" class="c-translation-bar__help">${t('translation.bar.help')}</a>` : ''}
</div></aside>`;
}

/** 第二十三輪：原型模式每頁頂端的「非官方原型」橫幅（SITE_MODE=production 不輸出）。role=region＋aria-label 成為具名地標（axe region 規則）；不可關閉，避免截圖被當成官網。 */
// 第七十一輪（U1、U9）：說明文字後加「示範資料凍結於 {建置日}」（site.today＝BUILD_TODAY；CI 與 Pages 凍結在示範時鐘 DEMO_TODAY，scripts/lib/demo-clock.mjs），
// 否則首頁「資料日」與真實日期差幾十天，看起來像沒更新。文字與連結各給 class，手機版（≤640px）由 base.css 排成「標籤＋連結」一行、說明一行，
// 從三行壓成兩行；DOM 順序不動（讀屏仍是標籤 → 說明 → 連結，且連結是唯一可聚焦元素，視覺換位不影響焦點順序）。
function protoBanner(ctx) {
  if (!config.isPrototype) return '';
  const { t } = ctx;
  const today = ctx.site?.today;
  return html`<div class="c-proto-banner" role="region" aria-label="${t('proto.banner.tag')}" data-proto-banner><div class="wrap c-proto-banner__in"><strong>${t('proto.banner.tag')}</strong> <span class="c-proto-banner__text">${t('proto.banner.text')}${today ? html` <span data-proto-frozen>${t('proto.banner.frozen', { date: today })}</span>` : ''}</span> <a class="c-proto-banner__cta" href="${config.officialUrl}" rel="external noopener">${t('proto.banner.cta')}</a></div></div>`;
}

const ICONS = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  ask: '<path d="M4 4h16v12H8l-4 4z"/>',
  chart: '<path d="M4 20V10m6 10V4m6 16v-7m4 7H2"/>',
  phone: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
};
const icon = (n) => raw(`<svg class="c-tabbar__ic" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`);

/**
 * 第八十輪：頁面裡有縣市選單或地圖面板連結才載入對應模組（不放進每頁都載的 ui.js：答案引擎頁的 JS 預算已滿，且多數頁用不到）。
 * 看的是伺服器端輸出的 body；client 動態插入的地圖連結（答案頁）沒有面板，維持開新視窗。
 */
/** 第九十四輪（INT-17）：GA4 同意橫幅。統計關閉（預設）⇒ 什麼都不輸出。橫幅在頁面最上方、隨內容捲動，不遮焦點；兩個按鈕同樣大小。 */
export function consentBanner(ctx) {
  const a = analyticsSetting(ctx.site?.config?.analytics ? ctx.site.config : config);
  if (a.active === 'off') return '';
  const { t, url } = ctx;
  return html`<section class="consent" aria-labelledby="consent-t" data-consent data-consent-mode="${a.active}" data-consent-version="${CONSENT_VERSION}" data-saved-granted="${t('consent.saved.granted')}" data-saved-denied="${t('consent.saved.denied')}"${a.id ? raw(` data-ga4="${esc(a.id)}"`) : ''} hidden>
  <div class="wrap consent__in">
    <h2 class="consent__t" id="consent-t">${t('consent.t')}</h2>
    <p class="consent__b">${t('consent.body')} <a href="${url('/policy/privacy/')}">${t('consent.more')}</a></p>
    <p class="consent__acts"><button type="button" class="c-btn" data-consent-choice="granted">${t('consent.yes')}</button><button type="button" class="c-btn" data-consent-choice="denied">${t('consent.no')}</button></p>
    <p class="consent__status" role="status" aria-live="polite" tabindex="-1" data-consent-status></p>
  </div>
</section>`;
}

export function autoScripts(body, scripts = []) {
  const b = String(body ?? '');
  const out = [];
  if (b.includes('data-county-picker')) out.push('/assets/js/county-picker.js');
  if (b.includes('data-map-sheet')) out.push('/assets/js/map-sheet.js');
  // 「我的縣市」連結改寫＋登革熱縣市小卡：內文有兩個地圖的連結或縣市小卡才載入（頁尾的相關專案連結不算，答案頁的動作鈕由引擎自己帶縣市）
  if (b.includes('ancientsky.github.io/') || b.includes('data-dm-county')) out.push('/assets/js/county-boot.js');
  return out.filter((s) => !scripts.includes(s));
}

export function layout(ctx, { styles = [], title, description, body, jsonLd = [], noindex = false, bodyClass = '', scripts = [], item = null, canonicalPath = null, hideTranslationBar = false, pagefind = undefined }) {
  const { site, lang, url, t } = ctx;
  // 第二十八輪：Pagefind 全文索引。只有 pagefindFor() 認得的頁才加 data-pagefind-body（正面表列，見 public/_pagefind.mjs）
  const pf = pagefindMarks(ctx, pagefindFor({ item, noindex, pagefind }, ctx.lang), { unitName: (id) => unitName(ctx, id), title });
  const langDef = config.langs.find((l) => l.code === lang);
  const path = ctx.path ?? '/';
  const fullTitle = title ? `${title} · ${t('site.short')}` : t('site.name');
  const alts = ctx.alternates ?? ['zh-TW'];
  const origin = `${config.siteUrl}${config.basePath}`;
  const alternates = alts.map((code) => {
    const L = config.langs.find((l) => l.code === code);
    return html`<link rel="alternate" hreflang="${code}" href="${origin}${L.path}${path}">`;
  });
  const canonical = `${config.siteUrl}${url(canonicalPath ?? path)}`;
  const isHome = path === '/';
  const ld = [...jsonLd];
  if (isHome) {
    try { ld.push(JL.websiteJsonLd(ctx)); } catch { /* optional */ }
    try { ld.push(JL.orgJsonLd(ctx)); } catch { /* optional */ }
  }
  const forcePro = path.startsWith('/pro/');
  const onResearch = path.startsWith(RESEARCH_MEDIA); // 第六十一輪：研究與媒體入口是第三種身分，頁上只有它標 aria-current
  // 第六十輪（Issue #127）：節慶主題。只有治理引擎判定「恰好一個生效、且疫情中心沒發布 emergency」時 site.theme.active 才有值；
  // 這時 <html data-theme> 加上主題 slug、多連一支建置產生的小 CSS（只覆寫裝飾 token）。沒有主題 ⇒ 輸出與以前完全相同
  const theme = site?.theme?.active ?? null;
  const consentOn = analyticsSetting(site?.config?.analytics ? site.config : config).active !== 'off';
  const wide = /\bpage-wide\b|\bpage-home\b/.test(bodyClass);
  const navItems = [
    ['/diseases/', 'nav.diseases'], ['/vaccines/', 'nav.vaccines'], ['/travel/', 'nav.travel'], ['/situation/', 'nav.situation'],
    ['/factcheck/', 'nav.factcheck'], ['/data/', 'nav.data'], ['/news/', 'nav.news'], ['/faq/', 'nav.faq'],
  ];
  // 第六輪：國際合作入口。zh-TW 主選單已滿（八項）不加；英文站使用者習慣在主選單找 International Cooperation，所以只有 en 多一項。其他語言放頁尾「關於疾管署」群組
  const hasIntl = !!intlTopic(site);
  if (hasIntl && lang === 'en') navItems.push(['/international/', 'international.title']);
  // 第四十四輪：頁尾「關於」群組加首長簡介；只有中英文頁，其他語言連英文版
  const leadershipLink = (c) => {
    const idx = (c.site?.collections?.pages ?? []).find((p) => p.profileIndex && p.status === 'published');
    if (!idx) return '';
    const path = `/${String(idx.slug).replace(/^\/+|\/+$/g, '')}/`;
    const fallback = !['zh-TW', 'en'].includes(c.lang);
    return html`<li><a href="${fallback ? makeUrl('en')(path) : url(path)}"${fallback ? raw(' hreflang="en"') : ''}>${t('footer.leadership')}</a></li>`;
  };
  // 第四十七輪：主選單小型面板。傳染病、疫苗、出國與入境三項多一個 ▾（<details data-nav-dd>），點擊展開；其他項目維持單一連結。
  // 面板內容見 public/_nav-panels.mjs（由各專區入口頁的資料推導）；設計理由見 docs/navigation.md
  const navItem = (p, k) => {
    const a = html`<a href="${url(p)}" ${path.startsWith(p) ? raw('aria-current="page"') : ''}>${t(k)}</a>`;
    const key = PANEL_OF[p];
    return key ? html`<div class="c-nav__item c-nav__item--panel">${a}${navPanelHtml(ctx, key, t(k))}</div>` : html`<div class="c-nav__item">${a}</div>`;
  };
  // 第四十輪（#74）：本頁沒有某語言版本時，語言選單仍可點，但先標「此頁僅有 中文、英文」（用目標語言寫，讀者找的是自己的語言）；
  // 連到該語首頁並帶 ?from=本頁&alts=有的語言，首頁的提示區塊（homeFromHint）告訴讀者「此頁尚無印尼文版本，可改看英文版」並給連結。
  // 以前直接落在首頁、什麼都不說，看起來像內容消失。
  const altsKnown = alts.filter((c) => config.langs.some((l) => l.code === c));
  const langLinks = config.langs.map((L) => {
    const same = alts.includes(L.code);
    const href = same ? `${config.basePath}${L.path}${path}` : `${config.basePath}${L.path}/?from=${encodeURIComponent(path)}&alts=${altsKnown.join(',')}`;
    const only = same ? '' : i18nT(L.code, 'lang.pageOnly', { langs: altsKnown.map((c) => i18nT(L.code, `langname.${c}`)).join(i18nT(L.code, 'lang.sep')) });
    return html`<a href="${href}" data-lang-path="${L.path}" data-same="${same ? '1' : '0'}" hreflang="${L.code}" lang="${L.code}" ${L.code === lang ? raw('aria-current="true"') : ''}${only ? raw(` title="${esc(only)}"`) : ''}>${L.label}${only ? html`<span class="langs__na">${only}</span>` : ''}</a>`;
  });
  // 第七十一輪（U2）：「跳到主要內容」之後加第二個 skip link「跳到主選單」（#main-nav，tabindex=-1 讓它可接焦點）。
  // 鍵盤使用者原本要經過原型橫幅、七個語言、四個工具連結、站名、三個身分鈕共 22 個停留點才到主選單；WCAG 2.4.1 的標準做法，不改任何視覺。
  // 手機版（≤959px）主選單收合時，ui.js 的 [data-skip-nav] 處理會先展開再聚焦；沒有 JS 時連結仍指向 #main-nav，桌機照常可用。
  return html`<!doctype html>
<html lang="${lang}" dir="${langDef?.dir ?? 'ltr'}" data-base="${config.basePath}" data-lang-path="${langDef?.path ?? ''}" data-view="${forcePro ? 'pro' : 'public'}"${forcePro ? raw(' data-force-view="pro"') : ''}${theme ? html` data-theme="${themeSlug(theme)}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${fullTitle}</title>
<meta name="description" content="${description ?? ''}">
<meta name="theme-color" content="#1b5e3f">
<link rel="icon" href="${raw(esc(FAVICON))}">
<link rel="canonical" href="${canonical}">
${alternates}
<link rel="alternate" hreflang="x-default" href="${origin}${path}">
${config.isPrototype ? raw('<meta name="robots" content="noindex, nofollow">') : noindex ? raw('<meta name="robots" content="noindex">') : ''}
<meta property="og:title" content="${fullTitle}"><meta property="og:description" content="${description ?? ''}"><meta property="og:type" content="website"><meta property="og:site_name" content="${t('site.name')}"><meta property="og:url" content="${canonical}"><meta property="og:locale" content="${lang.replace('-', '_')}">
${(config.webmcp?.originTrialTokens ?? []).map((tk) => html`<meta http-equiv="origin-trial" content="${tk}">`)}<script>${raw(EARLY_JS)}</script>
<link rel="stylesheet" href="${url('/assets/styles/tokens.css', { noLang: true })}">
<link rel="stylesheet" href="${url('/assets/styles/base.css', { noLang: true })}">
<link rel="stylesheet" href="${url('/assets/styles/components.css', { noLang: true })}">
${(styles ?? []).map((s) => html`<link rel="stylesheet" href="${url(s, { noLang: true })}">`)}
${consentOn ? html`<link rel="stylesheet" href="${url('/assets/styles/consent.css', { noLang: true })}">` : ''}
${theme ? html`<link rel="stylesheet" href="${url(themeCssPath(theme), { noLang: true })}" data-theme-css>` : ''}
${ld.map((j) => raw(`<script type="application/ld+json">${jsonScript(j)}</script>`))}
</head>
<body class="${bodyClass}">
<a class="skip-link" href="#main">${t('skip')}</a>
<a class="skip-link skip-link--nav" href="#main-nav" data-skip-nav>${t('skip.nav')}</a>
${protoBanner(ctx)}
${consentBanner(ctx)}
<div class="topbar"><div class="wrap topbar__in">
  <nav class="langs langs--inline" aria-label="${t('lang.label')}">${langLinks}</nav>
  <details class="langmenu">
    <summary class="langmenu__btn">${GLOBE}${t('lang.menu')}</summary>
    <nav class="langmenu__list" aria-label="${t('lang.label')}">${langLinks}</nav>
  </details>
  <nav class="topbar__links" aria-label="${t('nav.tools')}"><a href="${url('/accessibility/')}">${t('a11y')}</a><a href="${url('/sitemap-page/')}">${t('sitemap')}</a><a href="${url('/search/')}">${t('search.title')}</a><a class="hotline" href="tel:1922">${t('hotline')}</a></nav>
</div></div>
<header class="site-header"><div class="wrap site-header__in">
  <a class="brand" href="${url('/')}" data-home-link><span class="brand__mark" aria-hidden="true"><svg viewBox="0 0 32 32" width="40" height="40"><rect width="32" height="32" rx="8" fill="currentColor"/><path d="M14 7h4v7h7v4h-7v7h-4v-7H7v-4h7z" fill="#fff"/></svg></span><span class="brand__text"><span class="brand__name">${t('site.name')}</span>${lang === 'zh-TW' ? raw(`<span class="brand__sub" lang="en">${esc(config.nameEn)}</span>`) : html`<span class="brand__sub">${t('site.parent')}</span>`}</span></a>
  <div class="audience" role="group" aria-label="${t('nav.audience')}">
    <a class="audience__btn" href="${url('/')}?view=public" data-view-set="public" ${forcePro || onResearch ? '' : raw('aria-current="page"')}>${t('nav.public')}</a>
    <a class="audience__btn" href="${url('/pro/')}?view=pro" data-view-set="pro" ${forcePro ? raw('aria-current="page"') : ''}>${t('nav.pro')}</a>
    <a class="audience__btn" href="${url(RESEARCH_MEDIA)}" ${onResearch ? raw('aria-current="page"') : ''}>${t('nav.research')}</a>
  </div>
  <button type="button" class="c-nav__toggle" aria-expanded="false" aria-controls="main-nav">${t('nav.menu')}</button>
</div>
<nav id="main-nav" class="c-nav" tabindex="-1" aria-label="${t('nav.main')}"><div class="wrap c-nav__in">${navItems.map(([p, k]) => navItem(p, k))}<div class="c-nav__item"><a class="c-nav__pro c-pro-only" href="${url('/pro/')}">${t('nav.pro')}</a></div></div>
  <div class="wrap c-nav__langs"><p class="c-nav__langs-t" id="nav-langs-t">${GLOBE}${t('lang.menu')}</p><div class="c-nav__langs-l" role="group" aria-labelledby="nav-langs-t">${langLinks}</div></div></nav>
</header>
${pausedBanner(ctx)}
<main id="main" tabindex="-1"${wide ? '' : raw(' class="wrap"')}${raw(pf.bodyAttr)}>${raw(pf.weigh(body))}${pf.tail}</main>
${translationBar(ctx, item, hideTranslationBar)}
<footer class="site-footer"><div class="wrap site-footer__in">
  <nav class="site-footer__col" aria-labelledby="ft-svc"><h2 class="site-footer__t" id="ft-svc">${t('footer.services')}</h2>${FOOT_SERVICES.map((g) => html`
    <p class="site-footer__sub" id="${g.id}">${t(g.key)}</p><ul aria-labelledby="${g.id}">${g.links.map(([p, k, note]) => html`<li><a href="${url(p)}">${t(k)}</a>${note ? html`<br><span class="site-footer__hotnote">${t(note)}</span>` : ''}</li>`)}</ul>`)}</nav>
  <nav class="site-footer__col" aria-labelledby="ft-about"><h2 class="site-footer__t" id="ft-about">${t('footer.group.about')}</h2><ul>
    <li><a href="${url('/about/')}">${t('footer.about')}</a></li>${hasIntl ? html`<li><a href="${url('/international/')}">${t('international.title')}</a></li>` : ''}${leadershipLink(ctx)}
    <li><a href="${url('/policy/privacy/')}">${t('footer.privacy')}</a></li><li><a href="${url('/policy/ai/')}">${t('footer.ai')}</a></li><li><a href="${url('/accessibility/')}">${t('footer.a11y')}</a></li>
    <li><a href="${url('/policy/legal/')}">${t('footer.legal')}</a></li><li><a href="${url('/policy/foia/')}">${t('footer.foia')}</a></li><li><a href="${url('/policy/security/')}">${t('footer.security')}</a></li><li><a href="${url('/about/official-site/')}">${t('footer.officialSite')}</a></li><li><a href="${url('/policy/copyright/')}">${t('footer.copyright')}</a></li><li><a href="https://www.gov.tw/" rel="noopener">${t('footer.egov')}<span aria-hidden="true"> ↗</span><span class="sr-only"> (${t('external')})</span></a></li>
    ${analyticsSetting(ctx.site?.config?.analytics ? ctx.site.config : config).active !== 'off' ? html`<li><button type="button" class="site-footer__linkbtn" data-consent-open>${t('consent.settings')}</button></li>` : ''}<li><a href="${url('/guide/')}">${t('footer.guide')}</a></li><li><a href="${url('/sitemap-page/')}">${t('sitemap')}</a></li></ul></nav>
  <nav class="site-footer__col" aria-labelledby="ft-dev"><h2 class="site-footer__t" id="ft-dev">${t('footer.group.dev')}</h2><ul>
    <li><a href="${url('/data/')}">${t('nav.data')}</a></li><li><a href="${url('/developers/')}">${t('footer.api')}</a></li><li><a href="${url('/policy/open-data/')}">${t('footer.license')}</a></li><li><a href="${url('/glossary/')}">${t('footer.glossary')}</a></li>
    <li><a href="${url('/transparency/')}">${t('footer.transparency')}</a></li><li><a href="${url('/admin/', { noLang: true })}">${t('footer.admin')}</a></li></ul></nav>
  <div class="site-footer__col site-footer__col--contact"><h2 class="site-footer__t" id="ft-contact">${t('footer.group.contact')}</h2>
    <p class="site-footer__hot"><a href="tel:1922">1922</a><a class="site-footer__hot2" href="tel:0800001922">0800-001922</a></p>
    <p class="site-footer__hotnote">${t('footer.hotline.note')}</p>
    <ul aria-labelledby="ft-contact"><li><a href="${url('/contact/')}">${t('more.mailbox')}</a></li><li><a href="${url('/report/')}">${t('more.report')}</a></li></ul></div>
  <p class="site-footer__meta">${t('footer.proto', { date: site.today })}</p>
</div></footer>
<nav class="c-tabbar" aria-label="${t('nav.quick')}">
  <a href="${url('/')}" ${isHome ? raw('aria-current="page"') : ''}>${icon('home')}<span>${t('tab.home')}</span></a>
  <a href="${url('/ask/')}" ${path.startsWith('/ask/') ? raw('aria-current="page"') : ''}>${icon('ask')}<span>${t('tab.ask')}</span></a>
  <a href="${url('/situation/')}" ${path.startsWith('/situation/') ? raw('aria-current="page"') : ''}>${icon('chart')}<span>${t('tab.situation')}</span></a>
  <a href="tel:1922">${icon('phone')}<span>1922</span></a>
</nav>
${countiesIsland(ctx)}<script type="module" src="${url(`/assets/js/i18n.${lang}.js`, { noLang: true })}"></script>
<script type="module" src="${url('/assets/js/ui.js', { noLang: true })}"></script>
${consentOn ? raw(`<script type="module">import(${JSON.stringify(url('/assets/js/consent.js', { noLang: true }))}).catch(()=>{})</script>`) : ''}
${[...scripts, ...autoScripts(body, scripts)].map((s) => html`<script type="module" src="${url(s, { noLang: true })}"></script>`)}
</body>
</html>`;
}
