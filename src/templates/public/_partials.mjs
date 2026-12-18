// 民眾端共用元件（partials）：12 個治理元件 + 常用區塊。底線開頭，不會被當成頁面。
// 其他 agent（D 答案頁、E、F）可直接 import；class 名稱是跨 agent 契約，請勿更動。
import { sparklineSvg } from '../../client/charts.js';
import { html, raw, esc, makeUrl, jsonScript } from '../../../scripts/lib/render.mjs';
import { config } from '../../../site.config.mjs';
import * as JL from '../../../scripts/lib/jsonld.mjs';
import { articlePath } from '../../client/bulletin-rules.js';
import { glossaryTerm, glossaryTermInfo } from '../../client/glossary-term.js';
import { sitMetricValue, sitBasis } from '../../client/situation-text.js';
import { sitClassification } from '../../../scripts/lib/situation-provenance.mjs';

let _uid = 0;
export const uid = (p = 'u') => `${p}${++_uid}`;

/* ───────── 路徑與語言 ───────── */
export const slugOf = (item) => String(item.id).replace(/^[a-z]+\./, '');

export function itemPath(item) {
  switch (item.type) {
    case 'disease': return `/diseases/${item.slug}/`;
    case 'vaccine': return `/vaccines/${item.slug}/`;
    case 'faq': return `/faq/${slugOf(item)}/`;
    case 'news': case 'letter': return `/news/${slugOf(item)}/`;
    case 'document': return `/documents/${slugOf(item)}/`;
    case 'clarification': return `/factcheck/#${item.id}`;
    case 'dataset': return `/data/#${item.id}`;
    case 'page': return PAGE_PATHS[item.slug] ?? (String(item.slug ?? '').includes('/') ? `/${item.slug}/` : (/^page\.international-/.test(item.id ?? '') ? `/international/${String(item.id).replace(/^page\.international-/, '')}/` : '/about/'));
    case 'media': return `/media/${slugOf(item)}/`;
    case 'topic': return `/topics/${item.slug ?? slugOf(item)}/`;
    case 'service': return `/apply/${item.slug ?? slugOf(item)}/`;
    case 'publication': return `/publications/${slugOf(item)}/`;
    case 'labtest': return `/lab/${slugOf(item)}/`;
    case 'research': return `/research/${slugOf(item)}/`;
    case 'article': return articlePath(item);
    case 'job': return `/careers/${item.slug ?? slugOf(item)}/`;
    case 'tender': return `/procurement/${item.slug ?? slugOf(item)}/`;
    case 'banner': return `/campaigns/#${item.id}`;
    case 'interactive': return item.kind === 'easter-egg' ? '/' : `/play/${slugOf(item)}/`;
    case 'facilitylist': return `/facilities/${item.slug ?? slugOf(item)}/`;
    case 'reportseries': return `/reports/${item.slug ?? slugOf(item)}/`;
    default: return '/';
  }
}
export const PAGE_PATHS = { 'ai-policy': '/policy/ai/', privacy: '/policy/privacy/', 'open-data': '/policy/open-data/', legal: '/policy/legal/', foia: '/policy/foia/', 'security-policy': '/policy/security/', copyright: '/policy/copyright/', accessibility: '/accessibility/', about: '/about/' };

/** 內容在某語言是否有頁面（與 scripts/lib/pages.mjs 的 langAvailable 同規則；避免循環匯入） */
export function langOk(site, item, lang) {
  if (lang === (item.sourceLang ?? 'zh-TW') || lang === 'zh-TW') return true;
  const st = item.languages?.[lang]?.status;
  if (!st || st === 'none' || st === 'pending') return false;
  if (site.config.tier1Types.includes(item.type)) return st === 'reviewed';
  return true;
}

/** 連到內容頁：該語言有頁面就用該語言，否則連中文正本 */
export function hrefFor(ctx, item) {
  const p = itemPath(item);
  return langOk(ctx.site, item, ctx.lang) ? ctx.url(p) : ctx.url(p, { noLang: true });
}
export const isFallbackLink = (ctx, item) => !langOk(ctx.site, item, ctx.lang);

/**
 * 本地化欄位（ARCHITECTURE 14.2）：ctx.lang＝來源語言（item.sourceLang，預設 zh-TW）⇒ 頂層欄位；
 * 否則 i18n[ctx.lang][field] ?? 頂層（來源語言）。sourceLang:'en' 的內容在 zh-TW 頁讀 i18n['zh-TW']。
 */
export function L(ctx, item, field) {
  if (!item) return undefined;
  if (ctx.lang === (item.sourceLang ?? 'zh-TW')) return item[field];
  return item.i18n?.[ctx.lang]?.[field] ?? item[field];
}
/**
 * 第七十六輪（檢測碼 HM2310200C）：與 L() 取同一個值，另外告訴呼叫端「這個值是什麼語言」——
 * i18n[ctx.lang] 沒有這一欄、退回來源語言（多半是中文正本）時 lang＝來源語言。模板用 langOf() 把 lang 標在承載元素上，
 * 螢幕閱讀器才會切到中文語音。L() 本身不改：它的值也用在屬性（title、aria-label）裡，屬性不能帶 lang。
 */
export function Lx(ctx, item, field) {
  if (!item) return { text: undefined, lang: ctx.lang };
  const src = item.sourceLang ?? 'zh-TW';
  if (ctx.lang === src) return { text: item[field], lang: src };
  const own = item.i18n?.[ctx.lang]?.[field];
  return own != null ? { text: own, lang: ctx.lang } : { text: item[field], lang: src };
}
/** 與頁面語言不同時回傳 ` lang="xx"`（給 html 模板用；_listing.mjs 的 langAttr 同義，放這裡免得循環匯入） */
export const langOf = (ctx, r) => (r?.lang && r.lang !== ctx.lang ? raw(` lang="${r.lang}"`) : '');
/** 頁首說明段落：L(item, field) 的值＋語言標記；沒有值回傳空字串 */
export function leadOf(ctx, item, field = 'summary', fallback = null) {
  const r = Lx(ctx, item, field);
  if (r.text) return html`<p class="lead"${langOf(ctx, r)}>${r.text}</p>`;
  return fallback ? html`<p class="lead">${fallback}</p>` : '';
}
/**
 * 第四十輪（#73）：清單／卡片上的標題該用哪個語言——全站列表一致的規則（新聞、影音、專區、澄清、公告都走這裡）。
 *   1. 頁面語言就是來源語言，或 i18n[lang][field] 有譯文 → 用它（lang＝頁面語言）
 *   2. 頁面不是英文、但有英文譯文 → 用英文（lang='en'；外語讀者多半讀得懂英文，勝過整串中文）
 *   3. 都沒有 → 中文正本，zhOnly=true：呼叫端必須包「僅有中文」標記＋lang="zh-TW"（見 titleLink）
 * 為什麼不是直接不列：新聞與公告是時效資訊，外語讀者至少要知道「有這件事、只有中文」，可以自己用翻譯工具或打 1922。
 */
export function localText(ctx, item, field = 'title') {
  const src = item.sourceLang ?? 'zh-TW';
  if (ctx.lang === src) return { text: item[field], lang: src, zhOnly: false };
  const own = item.i18n?.[ctx.lang]?.[field];
  if (own) return { text: own, lang: ctx.lang, zhOnly: false };
  if (ctx.lang === 'zh-TW') return { text: item[field], lang: src, zhOnly: false };
  // 疾病名稱有詞彙主檔的七語譯名（鎖定詞）：比英文退回更好
  if (field === 'title' && item.type === 'disease') {
    const g = ctx.site.master?.glossary?.find((x) => x.refs?.includes(item.id));
    const gi = glossaryTermInfo(g, ctx.lang);
    if (gi.text && gi.lang !== 'zh-TW') return { text: gi.text, lang: gi.lang, zhOnly: false };
    if (item.nameEn) return { text: item.nameEn, lang: 'en', zhOnly: false };
  }
  const en = src === 'en' ? item[field] : item.i18n?.en?.[field];
  if (en) return { text: en, lang: 'en', zhOnly: false };
  const zh = src === 'zh-TW' ? item[field] : (item.i18n?.['zh-TW']?.[field] ?? item[field]);
  return { text: zh, lang: 'zh-TW', zhOnly: true };
}
/** 「僅有中文」標記（外語頁）。class 是跨模板契約：c-zhonly */
export const zhOnlyTag = (ctx) => html`<span class="c-zhonly">${ctx.t('i18n.zhOnly')}</span>`;
/** 文字包上語言屬性：與頁面語言不同才加 lang（螢幕閱讀器切換語音；中文比例檢查也據此排除已標示的中文） */
export const langSpan = (ctx, r) => (r.lang && r.lang !== ctx.lang ? html`<span lang="${r.lang}">${r.text}</span>` : r.text);
/**
 * 清單標題連結（共用）：連結目標由 hrefFor 決定（該語言沒頁面就連中文正本並加 hreflang="zh-TW"）；
 * 標題文字由 localText 決定；zhOnly 時在連結內前置「僅有中文」標記。
 */
export function titleLink(ctx, item, { field = 'title', cls = '' } = {}) {
  const r = localText(ctx, item, field);
  const fb = isFallbackLink(ctx, item);
  const hl = fb ? (item.sourceLang && item.sourceLang !== 'zh-TW' ? item.sourceLang : 'zh-TW') : null;
  return html`<a${cls ? raw(` class="${cls}"`) : ''} href="${hrefFor(ctx, item)}"${hl ? raw(` hreflang="${hl}"`) : ''}>${r.zhOnly ? html`${zhOnlyTag(ctx)} ` : ''}${langSpan(ctx, r)}</a>`;
}

/** 依頁面語言取回「整個物件」的在地化版本：非來源語言時以 i18n[lang] 的欄位覆蓋頂層（含陣列與巢狀欄位），模板可直接讀 sv.steps 等欄位 */
export function localized(ctx, item) {
  if (!item) return item;
  if (ctx.lang === (item.sourceLang ?? 'zh-TW')) return item;
  const tr = item.i18n?.[ctx.lang];
  return tr && typeof tr === 'object' ? { ...item, ...tr, i18n: item.i18n } : item;
}
export const unitOf = (ctx, id) => ctx.site.unitById.get(id);
export function unitName(ctx, id) {
  const u = unitOf(ctx, id);
  if (!u) return id ?? '';
  return ctx.lang === 'zh-TW' ? u.name : (u.nameEn ?? u.name);
}
/** 第十八輪：單位介紹頁路徑 /about/units/{slug}/（slug 缺時由 id 推）。單位頁只出 zh-TW 與 en；其他語言連到英文頁（hrefFor 會處理） */
export const unitPath = (u) => (u ? `/about/units/${u.slug ?? String(u.id).replace(/^unit\./, '')}/` : null);
export const UNIT_PAGE_LANGS = ['zh-TW', 'en'];
/** 權責單位名稱改為可點的連結（連到該單位介紹頁）；找不到單位時退回純文字。每個權責單位欄位都用這個，不要只放名字。 */
export function unitLink(ctx, id, { cls = 'c-unitlink' } = {}) {
  const u = unitOf(ctx, id);
  if (!u) return unitName(ctx, id);
  const lang = UNIT_PAGE_LANGS.includes(ctx.lang) ? ctx.lang : 'en';
  const href = lang === ctx.lang ? ctx.url(unitPath(u)) : makeUrl(lang)(unitPath(u));
  return html`<a class="${cls}" href="${href}" title="${ctx.t('unit.link.title')}"${lang !== ctx.lang ? raw(` hreflang="${lang}"`) : ''}>${unitName(ctx, id)}</a>`;
}
export function diseaseName(ctx, dm) {
  if (!dm) return '';
  if (ctx.lang === 'zh-TW') return dm.name;
  if (ctx.lang === 'en') return dm.nameEn ?? dm.name;
  // 第四十輪（#72）：不可寫 g[ctx.lang]——印尼文欄位是 id_，g.id 是識別碼 term.xxx。一律走 glossaryTerm()
  const g = ctx.site.master.glossary.find((x) => x.refs?.includes(dm.id));
  return glossaryTerm(g, ctx.lang) || dm.nameEn || dm.name;
}
// 授權名稱：站台設定裡是中文正式名稱；外語頁改用 i18n 的 license.<代碼>（只有 OGDL-1.0 這種中文名稱需要，CC0／CC BY 本來就是外文），沒有字串就退回設定值
export function licenseLabel(ctx, id) {
  const label = ctx.site.config.licenses.labels[id] ?? id;
  if (ctx.lang === 'zh-TW' || !/[\u3400-\u9fff]/.test(label)) return label;
  const key = `license.${id}`;
  const r = ctx.t(key);
  return r === key ? label : r;
}
export const diseasePage = (ctx, diseaseId) => ctx.site.collections.diseases.find((d) => d.id === diseaseId && d.status === 'published');
export function diseaseHref(ctx, diseaseId) {
  const d = diseasePage(ctx, diseaseId);
  return d ? hrefFor(ctx, d) : null;
}
export const publishedOf = (site, key) => site.collections[key].filter((i) => i.status === 'published');
export const byDateDesc = (a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt));
/**
 * 疫情態勢欄位的在地化。第四十輪（#73）：metricValue 與 basis 不再退回中文正本（見 src/client/situation-text.js）；
 * 其他欄位（metricLabel、advice、deltaText）依序 i18n[lang] → i18n.en → 正本。
 */
export function sitField(ctx, it, f) {
  if (ctx.lang === 'zh-TW') return it[f];
  if (f === 'metricValue') return sitMetricValue(it, ctx.lang, ctx.t);
  if (f === 'basis') return sitBasis(it, ctx.lang, ctx.t);
  return it.i18n?.[ctx.lang]?.[f] ?? it.i18n?.en?.[f] ?? it[f];
}
export const trendArrow = (trend) => (trend === 'up' ? '↑' : trend === 'down' ? '↓' : '→');
/** 外部或站內連結：/ 開頭走 ctx.url */
export const link = (ctx, u) => (u && u.startsWith('/') ? ctx.url(u) : u);
export const isExternal = (u) => /^https?:\/\//.test(u ?? '');

/* ───────── 麵包屑 ───────── */
export function breadcrumb(ctx, trail) {
  const { t, url } = ctx;
  const all = [{ label: t('nav.home'), href: '/' }, ...trail];
  // 第一百一十輪：麵包屑的「首頁」和站名 logo 一樣標 data-home-link，專業模式由 ui.js 改連專業首頁；
  // 路徑本身已經在 /pro/ 底下（下一層就是「專業」）時不標，免得兩格連到同一頁
  const homeMark = trail.some((c) => (c.href || '').startsWith('/pro/')) ? '' : raw(' data-home-link');
  return html`<nav class="c-breadcrumb" aria-label="${t('nav.breadcrumb')}"><ol>${all.map((c, i) => (i === all.length - 1 || !c.href
    ? html`<li aria-current="page">${c.label}</li>`
    : html`<li><a href="${url(c.href)}"${i === 0 ? homeMark : ''}>${c.label}</a></li>`))}</ol></nav>`;
}
export function breadcrumbLd(ctx, trail) {
  const all = [{ label: ctx.t('nav.home'), href: '/' }, ...trail];
  if (typeof JL.breadcrumbJsonLd === 'function') { try { return JL.breadcrumbJsonLd(ctx, all); } catch { /* fallthrough */ } }
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: all.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: String(c.label), ...(c.href ? { item: `${config.siteUrl}${ctx.url(c.href)}` } : {}) })),
  };
}
/** meta.jsonLd 組裝：jsonLdFor + 麵包屑；用 try 保護 */
export function ldFor(ctx, item, trail) {
  const out = [];
  try { if (item && typeof JL.jsonLdFor === 'function') out.push(...[].concat(JL.jsonLdFor(ctx, item))); } catch { /* 不讓 JSON-LD 失敗拖垮頁面 */ }
  if (trail) out.push(breadcrumbLd(ctx, trail));
  return out;
}

/* ───────── 元件 1：內容來歷條 ───────── */
export function provenance(ctx, item, { showAi = true, extra = null } = {}) {
  const { t, fmtDate } = ctx;
  const g = item.gov ?? {};
  const ver = item.version ?? (g.family ? item.edition : null);
  const supId = item.supersedes ?? g.supersedes;
  const sup = supId ? ctx.site.byId.get(supId) : null;
  const record = g.reviewMode === 'record';
  const supBy = g.supersededBy ? ctx.site.byId.get(g.supersededBy) : null;
  return html`<div class="c-provenance">
  <p class="c-provenance__line">
    <span><span class="c-provenance__k">${t('prov.owner')}</span> ${unitLink(ctx, item.owner)}</span>
    <span><span class="c-provenance__k">${t('prov.reviewed')}</span> <time datetime="${item.reviewedAt}">${fmtDate(item.reviewedAt)}</time></span>
    ${g.nextReviewAt ? html`<span><span class="c-provenance__k">${t('prov.next')}</span> <time datetime="${g.nextReviewAt}">${fmtDate(g.nextReviewAt)}</time></span>` : record ? html`<span>${t('prov.record')}</span>` : ''}
    ${showAi && g.whitelist?.effective ? html`<span class="c-provenance__ai">${t('prov.ai')}</span>` : ''}
  </p>
  <dl class="c-provenance__pro c-pro-only">
    ${ver ? html`<div><dt>${t('prov.version')}</dt><dd>${ver}${g.isCurrent === false ? ` · ${t('prov.superseded')}` : item.type === 'document' || g.family ? ` · ${t('prov.current')}` : ''}</dd></div>` : ''}
    ${item.effectiveAt ? html`<div><dt>${t('prov.effective')}</dt><dd>${fmtDate(item.effectiveAt)}</dd></div>` : ''}
    ${sup ? html`<div><dt>${t('prov.supersedes')}</dt><dd><a href="${hrefFor(ctx, sup)}">${sup.version ?? sup.title}</a></dd></div>` : ''}
    ${supBy ? html`<div><dt>${t('prov.supersededBy')}</dt><dd><a href="${hrefFor(ctx, supBy)}">${supBy.version ?? supBy.title}</a></dd></div>` : ''}
    <div><dt>${t('prov.next')}</dt><dd>${g.nextReviewAt ? fmtDate(g.nextReviewAt) : t(record ? 'prov.record' : 'prov.event')}</dd></div>
    <div><dt>${t('prov.id')}</dt><dd><code>${item.id}</code></dd></div>
    <div><dt>${t('prov.license')}</dt><dd>${licenseLabel(ctx, item.license)}</dd></div>
    ${extra ?? ''}
  </dl>
  <p class="c-provenance__actions c-pro-only">
    <button type="button" class="c-btn c-btn--sm c-btn--ghost" data-cite data-cite-title="${L(ctx, item, 'title')}" data-cite-owner="${unitName(ctx, item.owner)}" data-cite-reviewed="${item.reviewedAt}">${t('pro.cite')}</button>
    ${item.type === 'document' && item.family ? html`<button type="button" class="c-btn c-btn--sm c-btn--ghost" data-subscribe="${item.family}" aria-pressed="false">${t('pro.subscribe')}</button>` : html`<button type="button" class="c-btn c-btn--sm c-btn--ghost" data-subscribe="${item.id}" aria-pressed="false">${t('pro.subscribe')}</button>`}
  </p>
  ${legacyDisclosure(ctx, item)}
  ${assetsBlock(ctx, item)}
</div>`;
}

/* ───────── 元件 2：逾期與失效警示（狀況層） ───────── */
export function alertBox(kind, content, { role = 'alert' } = {}) {
  return html`<div class="c-alert c-alert--${kind}" role="${role}">${content}</div>`;
}
export function alerts(ctx, item, { skip = [] } = {}) {
  const { t, site, fmtDate } = ctx;
  const g = item.gov;
  if (!g) return '';
  const zh = ctx.lang === 'zh-TW';
  const out = [];
  for (const a of g.annotations ?? []) {
    if (!['superseded', 'new-edition', 'overdue', 'based-on-revised', 'scheduled', 'archived', 'closed', 'ended', 'unverified', 'historical'].includes(a.kind) || skip.includes(a.kind)) continue;
    const cls = a.kind === 'scheduled' || a.kind === 'archived' || a.kind === 'historical' ? 'info' : a.kind === 'new-edition' ? 'overdue' : a.kind;
    let href = null;
    if (a.path) href = ctx.url(a.path);
    else if (a.targetId || a.href) { const tg = site.byId.get(a.targetId ?? a.href); if (tg) href = hrefFor(ctx, tg); }
    let text = a.text;
    if (!zh) {
      if (a.kind === 'superseded') text = t('alert.superseded', { v: item.version ?? '', date: fmtDate(site.byId.get(g.supersededBy)?.effectiveAt) });
      if (a.kind === 'overdue') text = t('alert.overdue', { date: fmtDate(g.nextReviewAt) });
      if (a.kind === 'based-on-revised') text = t('alert.revised', { pub: fmtDate(item.publishedAt), title: a.currentTitle ?? '', rev: fmtDate(a.revisedAt) });
      if (a.kind === 'closed') text = t('notice.closed.msg', { date: fmtDate(a.deadlineAt ?? item.deadlineAt) });
      if (a.kind === 'ended') text = t('topic.ended', { date: fmtDate(a.endAt ?? item.endAt) });
      if (a.kind === 'unverified') text = t('alert.unverified');
      if (a.kind === 'historical') text = t('alert.historical', { date: fmtDate(a.publishedAt ?? item.publishedAt) });
      if (a.kind === 'new-edition') text = t('alert.newEdition', { date: fmtDate(a.publishedAt) });
    }
    out.push(alertBox(cls, html`<strong class="c-alert__t">${t(a.kind === 'new-edition' ? 'alert.newEdition.t' : `alert.${cls}.t`)}</strong> ${text} ${href ? html`<a class="c-alert__go" href="${href}">${t('alert.go')} →</a>` : ''}`));
  }
  return out.length ? html`<div class="c-alerts">${out}</div>` : '';
}

/* ───────── 元件 3：本頁的資料（頁尾收合） ───────── */
export function pageData(ctx, item, { schema = 'WebPage', api = null, mdPath = null, extra = '', editPath = '/admin/publish/' } = {}) {
  const { t, url } = ctx;
  const g = item.gov ?? {};
  return html`<details class="c-page-data" data-group="ondemand">
  <summary>${t('pagedata.title')}</summary>
  <ul>
    <li>${t('pagedata.schema')}：<code>schema.org/${schema}</code> · JSON-LD</li>
    ${api ? html`<li>${t('pagedata.api')}：<a href="${url(api, { noLang: true })}"><code>${api}</code></a></li>` : ''}
    ${mdPath ? html`<li>${t('pagedata.md')}：<a href="${url(mdPath)}"><code>${mdPath.split('/').filter(Boolean).pop()}</code></a></li>` : ''}
    <li>${t('pagedata.license')}：${licenseLabel(ctx, item.license)}（<code>${item.license}</code>）</li>
    <li>${g.whitelist?.effective ? t('pagedata.whitelist') : `${t('pagedata.notwhitelist')}${g.whitelist?.reasons?.length ? `（${g.whitelist.reasons.join('、')}）` : ''}`}</li>
    <li>ID：<code>${item.id}</code></li>
    ${shortlinkLines(ctx, item)}
    ${extra}
    <li><a href="${url('/policy/ai/')}">${t('pagedata.report')}</a></li>
    <li class="c-page-data__staff"><a href="${url(`${editPath}?edit=${encodeURIComponent(item.id)}`, { noLang: true })}" rel="nofollow">${t('pagedata.edit')}</a></li>
  </ul>
</details>`;
}

/**
 * 第七十八輪：這一頁的短網址（docs/shortlinks.md 第 5 節）。只顯示「已經有」的短網址＋QR 下載，純 HTML、不加 JS；
 * 不做「取得短網址」按鈕與第三方分享按鈕（短網址由權責單位在後台產生、有人負責，見 docs）。短網址顯示為文字，不做成連結：
 * 它是給人抄寫、印刷用的，在本站上點它只會繞一圈回到同一頁。
 */
export function shortlinkLines(ctx, item) {
  const list = ctx.site.shortlinkState?.byTarget?.get(item.id) ?? [];
  return list.map((r) => html`<li class="c-page-data__shortlink">${ctx.t('pagedata.shortlink')}：<code translate="no">${r.shortLabel}</code>（<a href="${ctx.url(r.qrPath, { noLang: true })}" download="qr-${r.token}.svg" type="image/svg+xml" title="${ctx.t('pagedata.qr')}：${r.shortLabel}">${ctx.t('pagedata.qr')}</a>）</li>`);
}

/* ───────── 元件 7：翻譯狀態標記 ───────── */
export function translationBadge(ctx, kind, { text = null } = {}) {
  const map = { reviewed: 'translation.reviewed', machine: 'translation.machine', none: 'translation.none' };
  const k = map[kind] ?? map.none;
  return html`<span class="c-translation-badge c-translation-badge--${kind in map ? kind : 'none'}">${text ?? ctx.t(k)}</span>`;
}

/** 第一百輪（#219）：「分級判讀／核定」一句話（頁面用；RSS／API 用 situation-provenance.mjs 的 classificationText） */
export function sitClassLine(ctx) {
  const c = sitClassification(ctx.site.situation);
  return c.approved ? ctx.t('sit.class.approved', { by: c.approvedBy, date: ctx.fmtDate(c.approvedAt) }) : ctx.t('sit.class.proto');
}

/* ───────── 元件 8：疫情狀態標籤（含浮層） ───────── */
export function statusTag(ctx, it, { label = null } = {}) {
  const { t, site, fmtDate } = ctx;
  const id = uid('stp-');
  const pub = site.situation.publisher;
  // 第一百輪（#219）：分級是否經疫情中心核定另列一行；未核定時不寫「疫情中心人工發布」（scripts/lib/situation-provenance.mjs）
  const cls = sitClassification(site.situation);
  return html`<span class="c-status"><span class="c-status-tag c-status-tag--${it.status}" tabindex="0" role="button" aria-describedby="${id}"${label ? raw(` aria-label="${esc(label)}"`) : ''}>${t(`status.${it.status}`)}</span><span class="c-status__pop" id="${id}" role="tooltip">
  <span><b>${t('status.pop.publisher')}</b> ${unitLink(ctx, pub)}</span>
  <span><b>${t('sit.label.published')}</b> ${fmtDate(site.situation.publishedAt)}</span>
  <span><b>${t('sit.class.label')}</b> ${sitClassLine(ctx)}</span>
  <span><b>${t('status.pop.basis')}</b> ${sitField(ctx, it, 'basis')}</span>
  <span class="c-status__pop-note">${t(cls.approved ? 'status.pop.note' : 'status.pop.note.proto')}</span></span></span>`;
}

/* ───────── 疫情態勢卡（首頁／態勢頁／任務頁共用） ───────── */
/** 首頁卡樣版：由疫情中心在「疫情發布」表單逐病選擇，存在 situation item 的 `cardStyle`；沒填＝standard。
 *  四種樣版用同一份欄位，只改排版重點，不新增要填的資料（chart 需要 weekly 才會出現趨勢線，沒有就退回 standard）。 */
export const CARD_STYLES = {
  standard: { label: '標準', desc: '大數字＋指標名稱＋一句話建議（預設）' },
  chart: { label: '趨勢圖', desc: '多一條近週趨勢線；適合有連續週資料、想讓人看到走勢的疾病' },
  advice: { label: '行動優先', desc: '建議放最大、數字退到小字；適合高峰期要民眾馬上做一件事' },
  minimal: { label: '精簡', desc: '只有疾病、狀態與一行指標；適合平穩期、不想佔版面的疾病' },
};
export const cardStyleOf = (it) => (it?.cardStyle in CARD_STYLES ? it.cardStyle : 'standard');

/** 第八十四輪：把「282 例（境外移入 250 例）」拆成主數字「282 例」與補充「（境外移入 250 例）」；
 *  外語（樣板組出的「282 cases (250 imported)」）同樣適用。沒有結尾括號就原樣回傳。 */
export function splitMetricValue(v) {
  const m = /^(.+?)\s*([（(][^（()）]+[）)])$/.exec(String(v ?? ''));
  return m ? [m[1], m[2]] : [String(v ?? ''), ''];
}

/**
 * 第九十八輪（#197）：卡片上的日期一行——「資料期間 第 49 週（12/6–12/12）· 發布日 2026-12-15」，取代意義不明的「資料日」「生效日」。
 * 讀者要分得出「這是哪一段時間的數字」與「官方哪天公布」；兩者常差 3 天以上（週一至週日的資料、下週二新聞稿）。
 * 另外兩個標示都由治理引擎算好（site.gov.situation.cards，見 governance.mjs SITUATION_STALE_DAYS），模板只讀：
 *   資料較舊：資料期間結束超過 14 日；有較新的新聞稿 →：新聞稿標了這個疾病、發布日晚於卡片的 sourceDate。
 */
export function sitWhen(ctx, it) {
  const { t, fmtDate, lang } = ctx;
  const md = (d) => (lang === 'zh-TW' ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : fmtDate(d));
  const range = it.dataPeriodStart && it.dataPeriodEnd ? `${md(it.dataPeriodStart)}–${md(it.dataPeriodEnd)}` : null;
  const period = it.dataWeek
    ? `${t('sit.period')} ${t('sit.week', { n: it.dataWeek })}${range ? (lang === 'zh-TW' ? `（${range}）` : ` (${range})`) : ''}`
    : range ? `${t('sit.period')} ${range}` : it.dataPeriodEnd ? `${t('sit.until')} ${fmtDate(it.dataPeriodEnd)}` : '';
  const released = it.sourceDate ? `${t('sit.released')} ${fmtDate(it.sourceDate)}` : '';
  const card = ctx.site.gov?.situation?.cards?.[it.disease] ?? null;
  if (!period && !released && !card?.stale && !card?.newerNews) return '';
  return html`<p class="c-sit-card__desc c-sit-card__delta c-sit-card__when">${[period, released].filter(Boolean).join(' · ')}${card?.stale ? html` <span class="c-pill c-pill--warn">${t('sit.stale')}<span class="sr-only">${t('sit.staleSr', { n: card.staleAfterDays })}</span></span>` : ''}${card?.newerNews ? html` <a href="${ctx.url(card.newerNews.path)}">${t('sit.newer')} →</a>` : ''}</p>`;
}

export function sitCard(ctx, it, { variant = 'compact' } = {}) {
  const { site, t } = ctx;
  const dm = site.diseaseMasterById.get(it.disease);
  const href = diseaseHref(ctx, it.disease);
  const name = diseaseName(ctx, dm) || it.disease;
  let style = cardStyleOf(it);
  if (style === 'chart' && !(it.weekly?.length > 1)) style = 'standard';
  const head = html`<header class="c-sit-card__head"><h3>${href ? html`<a href="${href}">${name}</a>` : name}</h3>${statusTag(ctx, it)}</header>`;
  const demo = it.illustrative ? html`<span class="c-sit-card__demo">${t('illustrative')}</span>` : '';
  const arrow = html`<span class="c-sit-card__arrow c-sit-card__arrow--${it.trend}" aria-hidden="true">${trendArrow(it.trend)}</span>`;
  const trendSr = html`<span class="sr-only">${t(`trend.${it.trend}`)}</span>`;
  // 第八十四輪：大數字只放主數字。metricValue 結尾的括號補充（如「282 例（境外移入 250 例）」）移到指標名稱後面，
  // 否則長字串在四欄卡片裡換成三行、箭頭被擠到獨占一行，四張卡高低不一（docs/guide-staff.md 第 4 節）
  const [mainValue, valueNote] = splitMetricValue(sitField(ctx, it, 'metricValue'));
  const metric = html`<p class="c-sit-card__metric">${arrow}<span class="c-sit-card__num">${mainValue}</span>${trendSr}${demo}</p>`;
  const desc = html`<p class="c-sit-card__desc">${sitField(ctx, it, 'metricLabel')}${valueNote}${sitField(ctx, it, 'deltaText') ? html`<br><span class="c-sit-card__delta">${sitField(ctx, it, 'deltaText')}</span>` : ''}</p>`;
  const advice = html`<p class="c-sit-card__advice"><b>${t('sit.advice')}</b>${sitField(ctx, it, 'advice')}</p>`;
  const when = sitWhen(ctx, it);
  // 第五十七輪：登革熱等有地圖的疾病加「登革熱地圖 ↗」（開新視窗；docs/denguemap-integration.md 1.2）。
  // 第八十四輪：標準／趨勢圖樣版改放在「建議」上方，讓「建議」和其他卡一樣貼齊卡片底部、四張卡橫向對齊
  const dmLink = DENGUEMAP_OF_DISEASE[it.disease]?.card && site.config?.denguemapUrl ? html`<p class="c-sit-card__dm">${denguemapButton(ctx, { view: 'map', type: 'local', label: t('denguemap.short'), cls: 'c-sit-card__dmlink' })}</p>` : '';
  const open = () => html`<article class="c-sit-card c-sit-card--${it.status} c-sit-card--${variant} c-sit-card--style-${style}">`;
  if (style === 'minimal') {
    return html`${open()}
  ${head}
  <p class="c-sit-card__line">${arrow}<b class="c-sit-card__num">${sitField(ctx, it, 'metricValue')}</b>${trendSr} <span>${sitField(ctx, it, 'metricLabel')}</span>${demo}</p>
  ${when}
  ${dmLink}
</article>`;
  }
  if (style === 'advice') {
    return html`${open()}
  ${head}
  <p class="c-sit-card__lead">${sitField(ctx, it, 'advice')}</p>
  <p class="c-sit-card__line">${arrow}<b class="c-sit-card__num">${sitField(ctx, it, 'metricValue')}</b>${trendSr} <span>${sitField(ctx, it, 'metricLabel')}${sitField(ctx, it, 'deltaText') ? `，${sitField(ctx, it, 'deltaText')}` : ''}</span>${demo}</p>
  ${when}
  ${dmLink}
</article>`;
  }
  if (style === 'chart') {
    const labels = it.weeklyLabels ?? [];
    const title = `${name} · ${sitField(ctx, it, 'metricLabel')} · ${t('situation.weekly', { n: it.weekly.length })}：${it.weekly.map((v, i) => `${labels[i] ? `${labels[i]} ` : ''}${v ?? t('sit.missing')}`).join('、')}`;
    return html`${open()}
  ${head}
  ${metric}
  <figure class="c-sit-card__spark">${raw(sparklineSvg(it.weekly, { color: `var(--status-${it.status})`, width: 220, height: 44, title, missing: t('sit.missing') }))}<figcaption>${labels.length ? html`<span>${labels[0]}</span><span>${t('situation.weekly', { n: it.weekly.length })}</span><span>${labels[labels.length - 1]}</span>` : t('situation.weekly', { n: it.weekly.length })}</figcaption></figure>
  ${desc}
  ${when}
  ${dmLink}
  ${advice}
</article>`;
  }
  return html`${open()}
  ${head}
  ${metric}
  ${desc}
  ${when}
  ${dmLink}
  ${advice}
</article>`;
}

/* ───────── 元件 9：數字的來源卡 ───────── */
/** 行內：數字旁的小來源標籤 */
export function numberSource(ctx, { source, dataDate, href = null, illustrative = false }) {
  const { t, fmtDate } = ctx;
  return html`<span class="c-number-source">${illustrative ? html`<b>${t('illustrative')}</b> · ` : ''}${t('source')}：${href ? html`<a href="${href}">${source}</a>` : source}${dataDate ? html` · ${t('dataDate')} ${fmtDate(dataDate)}` : ''}</span>`;
}
/** 展開卡：正本、資料日、Owner、授權、CSV/JSON/API 連結 */
export function sourceCard(ctx, o) {
  const { t, fmtDate } = ctx;
  const { title = t('source.card'), canonicalUrl, dataDate, owner, license, links = [], note = '', open = false } = o;
  return html`<details class="c-source-card" data-group="ondemand" ${open ? raw('open') : ''}>
  <summary>${title}</summary>
  <dl>
    ${canonicalUrl ? html`<div><dt>${t('source.canonical')}</dt><dd><a href="${canonicalUrl}" rel="noopener">${canonicalUrl}</a></dd></div>` : ''}
    ${dataDate ? html`<div><dt>${t('dataDate')}</dt><dd>${fmtDate(dataDate)}</dd></div>` : ''}
    ${owner ? html`<div><dt>Owner</dt><dd>${owner}</dd></div>` : ''}
    ${license ? html`<div><dt>${t('prov.license')}</dt><dd>${licenseLabel(ctx, license)}</dd></div>` : ''}
    ${links.length ? html`<div><dt>${t('source.formats')}</dt><dd>${links.map((l) => html`<a class="c-source-card__fmt" href="${l.href}"${l.title ? html` title="${l.title}"` : ''}>${l.label}</a> `)}</dd></div>` : ''}
  </dl>
  ${note ? html`<p class="muted">${note}</p>` : ''}
</details>`;
}
/** 由 dataset 內容項產生來源卡 */
export function datasetSourceCard(ctx, ds, o = {}) {
  if (!ds) return '';
  const links = [];
  // 第七十五輪（檢測碼 HM1240401C）：「CSV／JSON／API」這類短連結並列在同一格，各自給說明資料集名稱的 title（含可見文字）
  const dsTitle = L(ctx, ds, 'title');
  for (const f of ds.formats ?? []) links.push({ label: f, href: ds.canonicalUrl, title: ctx.t('a11y.link.dsFmt', { dataset: dsTitle, fmt: f }) });
  links.push({ label: 'API', href: ctx.url('/v1/datasets.json', { noLang: true }), title: ctx.t('a11y.link.dsApi', { dataset: dsTitle }) });
  return sourceCard(ctx, { title: `${ctx.t('source.card')} · ${L(ctx, ds, 'title')}`, canonicalUrl: ds.canonicalUrl, dataDate: ds.lastUpdated, owner: unitName(ctx, ds.owner), license: ds.license, links, note: ds.provenance ? `${ctx.t('source.mode')}：${ds.provenance.mode}${ds.provenance.fetchedAt ? ` · ${ds.provenance.fetchedAt}` : ''}` : '', ...o });
}

/* ───────── 元件 10：暫停橫幅 ───────── */
export function pausedBanner(ctx) {
  const { t, url, site } = ctx;
  if (!site.gov?.pausedAI) return '';
  const st = site.governance?.aiStatus ?? {};
  return html`<div class="c-banner--paused" role="status"><div class="wrap c-banner--paused__in"><strong>${t('alert.paused.t')}</strong> <span>${t('alert.paused')}${st.reason ? ` ${st.reason}` : ''}</span> <a href="${url('/policy/ai/')}">${t('alert.paused.more')}</a></div></div>`;
}

/* ───────── 元件 11：對象與範圍標記 ───────── */
export function scopeTags(ctx, item, { region = true } = {}) {
  const { t } = ctx;
  const aud = item?.audience ?? ['public'];
  return html`<span class="c-scope-tags">${aud.includes('public') ? html`<span class="c-scope-tag c-scope-tag--public">${t('scope.public')}</span>` : ''}${aud.includes('professional') ? html`<span class="c-scope-tag c-scope-tag--pro">${t('scope.pro')}</span>` : ''}${region ? html`<span class="c-scope-tag c-scope-tag--region">${t('scope.region')}</span>` : ''}</span>`;
}
/** 民眾版／專業版切換（頁面右上） */
export function viewToggle(ctx) {
  const { t } = ctx;
  return html`<div class="c-viewtoggle" role="group" aria-label="${t('view.label')}"><button type="button" data-view-set="public" aria-pressed="true">${t('view.public')}</button><button type="button" data-view-set="pro" aria-pressed="false">${t('view.pro')}</button></div>`;
}

/* ───────── 元件 6：回報與稽核編號 ───────── */
export function feedback(ctx, { auditId = '', page = null, label = null } = {}) {
  const { t } = ctx;
  const fid = uid('fb-');
  return html`<div class="c-feedback" data-feedback data-audit-id="${auditId}" data-page="${page ?? ctx.path ?? ''}">
  <span class="c-feedback__meta">${label ?? t('feedback.q')}</span>
  <button type="button" class="c-feedback__btn" data-act="helpful" aria-pressed="false">${t('feedback.helpful')} <span class="c-feedback__count" aria-hidden="true"></span></button>
  <details class="c-feedback__report" data-group="ondemand">
    <summary>${t('feedback.report')}</summary>
    <form class="c-feedback__form" data-feedback-form>
      <label for="${fid}">${t('feedback.what')}</label>
      <textarea id="${fid}" name="text" rows="3" required></textarea>
      <p class="muted">${t('feedback.idnote')} <code data-audit-slot>${auditId || '—'}</code></p>
      <button type="submit" class="c-btn c-btn--sm">${t('feedback.send')}</button>
      <p class="c-feedback__done" role="status" hidden>${t('feedback.thanks')}</p>
    </form>
  </details>
  ${auditId ? html`<span class="c-feedback__id">${t('feedback.id')} <code>${auditId}</code></span>` : ''}
</div>`;
}

/* ───────── 問題框 ───────── */
export function askBox(ctx, { id = uid('q-'), placeholder = null, disease = null, vaccine = null, task = null, size = 'lg', note = null, value = '', btn = null, label = null } = {}) {
  const { t, url } = ctx;
  return html`<form class="c-askbox c-askbox--${size}" action="${url('/ask/')}" method="get" role="search">
  <label class="sr-only" for="${id}">${label ?? t('home.h1')}</label>
  <input id="${id}" name="q" type="search" value="${value}" placeholder="${placeholder ?? t('home.placeholder')}" autocomplete="off" enterkeyhint="search">
  ${disease ? html`<input type="hidden" name="disease" value="${disease}">` : ''}
  ${vaccine ? html`<input type="hidden" name="vaccine" value="${vaccine}">` : ''}
  ${task ? html`<input type="hidden" name="task" value="${task}">` : ''}
  <button type="submit" class="c-askbox__btn">${btn ?? t('home.ask')}</button>
  ${note ? html`<p class="c-askbox__note">${note}</p>` : ''}
</form>`;
}

/* ───────── 判定與其他小元件 ───────── */
export function verdictPill(ctx, verdict, { outdated = false } = {}) {
  const v = outdated ? 'outdated' : verdict;
  return html`<span class="c-verdict c-verdict--${v}">${ctx.t(`verdict.${v}`)}</span>`;
}
/** lang：與頁面語言不同的文字（外語頁上只有中文的類別名稱）由呼叫端傳入，標在 pill 本身 */
export function pill(text, kind = 'neutral', lang = null) { return html`<span class="c-pill c-pill--${kind}"${lang ? raw(` lang="${lang}"`) : ''}>${text}</span>`; }

export function taskCard(ctx, task, { foreign = false } = {}) {
  const { t, url } = ctx;
  if (foreign) {
    const subs = t('home.foreign.sub').split(' · ');
    return html`<a class="c-task c-task--foreign" href="${url('/ask/')}?q=${encodeURIComponent(t('home.foreign.q'))}"><strong class="c-task__t">${t('home.foreign.label')}</strong><span class="c-task__zh" lang="zh-TW">${t('home.foreign.zh')}</span><ul class="c-task__subs">${subs.map((s) => html`<li>${s}</li>`)}</ul></a>`;
  }
  const subs = t(`task.${task.key}.sub`).split(' · ');
  return html`<a class="c-task" href="${url(`/tasks/${task.key}/`)}"><strong class="c-task__t">${t(`task.${task.key}.label`)}</strong><ul class="c-task__subs">${subs.map((s) => html`<li>${s}</li>`)}</ul></a>`;
}

/** 單一分頁頂部：H1 + 說明 + 範圍標記 */
export function pageHead(ctx, { trail = [], h1, lead = '', tags = '', actions = '' }) {
  return html`${trail.length ? breadcrumb(ctx, trail) : ''}
<header class="c-pagehead"><div class="c-pagehead__main"><h1>${h1}</h1>${lead ? html`<p class="lead">${lead}</p>` : ''}${tags}</div>${actions ? html`<div class="c-pagehead__actions">${actions}</div>` : ''}</header>`;
}

export function sectionHead(ctx, { id, title, more = null, moreHref = null, note = null }) {
  return html`<div class="c-sechead"><h2 id="${id}">${title}</h2>${note ? html`<span class="c-sechead__note">${note}</span>` : ''}${more ? html`<a class="c-sechead__more" href="${moreHref}">${more}</a>` : ''}</div>`;
}

/** 通用清單項：標題 + 日期 */
export function dated(ctx, item, { type = true } = {}) {
  return html`<li><time datetime="${item.publishedAt}">${ctx.fmtDate(item.publishedAt)}</time> ${type && item.newsType ? html`<span class="c-pill c-pill--neutral">${ctx.t(`news.type.${item.newsType}`)}</span> ` : ''}${titleLink(ctx, item)}</li>`;
}

/** 資料集序列 → 圖（SVG 字串由呼叫端用 charts.js 產） */
export function seriesOf(ds) { return ds?.series?.points?.length ? ds.series : null; }

export function mdLine(s) { return String(s ?? '').replace(/\n+/g, ' '); }

/* ═════════════ 第二輪（C2）：影音、專區、申請、公告、機關型區塊共用元件 ═════════════ */

/** 圖片路徑 → 可用的 src（站內路徑走 basePath；外部網址原樣） */
export function imgSrc(ctx, p) {
  if (!p) return null;
  if (/^(https?:)?\/\//.test(p) || p.startsWith('data:')) return p;
  return ctx.url(p.startsWith('/') ? p : `/${p}`, { noLang: true });
}

/** 秒數 → m:ss / h:mm:ss */
export function fmtDur(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(r).padStart(2, '0')}`;
}

const dayDiff = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000);
/** 距離截止日剩幾天（負數＝已過） */
export const daysUntil = (today, iso) => (iso ? dayDiff(today, iso) : null);
/** 距截止日天數：治理引擎的 gov.daysToDeadline 優先 */
export const daysLeft = (site, n) => (typeof n.gov?.daysToDeadline === 'number' ? n.gov.daysToDeadline : daysUntil(site.today, n.deadlineAt));

/**
 * 倒數 span（第四十八輪，Issue #97）：建置時用 site.today 算好的文字當沒有 JS 時的後備，並附 data-deadline／data-kind，
 * 載入 ui.js 後由 countdown.js 以瀏覽器現在的日期（台灣日界線）重算。後備文字後面接「（以 YYYY-MM-DD 計）」，只有沒有 JS 時看得到。
 * admin：後台頁不載入 ui.js 的重算，直接標「以建置日計」（admin 模板自己處理）。
 */
export function countdownEl(ctx, { cls, kind = 'left', deadline, text }) {
  return html`<span class="${cls}" data-deadline="${deadline}" data-kind="${kind}">${text}</span><span class="c-asof">${ctx.t('notice.asof', { date: ctx.site.today })}</span>`;
}

/** 公告是否已截止：治理引擎的 gov.closed 優先，否則由欄位推算 */
export function isClosed(site, n) {
  if (n.gov && typeof n.gov.closed === 'boolean') return n.gov.closed;
  return !!n.deadlineAt && n.deadlineAt < site.today;
}
export function isClosingSoon(site, n) {
  if (isClosed(site, n)) return false;
  if (n.gov && typeof n.gov.closingSoon === 'boolean') return n.gov.closingSoon;
  const d = daysLeft(site, n);
  return d != null && d >= 0 && d <= 7;
}
export const NOTICE_TYPES = ['recruit', 'procurement', 'other'];
export const isNotice = (n) => NOTICE_TYPES.includes(n.newsType);
export const HOME_NEWS_TYPES = ['press', 'clarification', 'letter'];

/** 專區是否已結束 */
export function isTopicEnded(site, tp) {
  if (tp.gov && typeof tp.gov.ended === 'boolean') return tp.gov.ended;
  return !!tp.endAt && tp.endAt < site.today;
}

/** 影音是否依據已修訂的正本（過時）：gov.mediaOutdated 優先；否則由 basedOn 現行版 effectiveAt 與 producedAt 比對 */
export function isMediaOutdated(site, m) {
  if (m.gov && typeof m.gov.mediaOutdated === 'boolean') return m.gov.mediaOutdated;
  if (m.gov?.annotations?.some((a) => a.kind === 'based-on-revised')) return true;
  return !!currentBasis(site, m, true);
}
/** basedOn 的現行版；onlyNewer＝只回傳比 producedAt 更新的現行版 */
/** 參照（內容 id，或文件 family id）→ 內容項；family 取現行版 */
export function refItem(site, ref) {
  const d = site.byId.get(ref);
  if (d) return d;
  const docs = site.collections.documents ?? [];
  return docs.find((x) => x.family === ref && x.isCurrent && x.status === 'published') ?? docs.find((x) => x.family === ref) ?? null;
}
export function currentBasis(site, m, onlyNewer = false) {
  for (const ref of m.basedOn ?? []) {
    const d = refItem(site, ref);
    if (!d) continue;
    const cur = d.type === 'document'
      ? (d.isCurrent ? d : site.collections.documents.find((x) => x.family === d.family && x.isCurrent && x.status === 'published') ?? d)
      : d;
    if (!onlyNewer) return cur;
    if (cur?.effectiveAt && m.producedAt && cur.effectiveAt > m.producedAt) return cur;
  }
  return null;
}

/** 單位統計：相容 site.gov.byOwner 為陣列或物件；缺資料時自行由 site.all 計算 */
export function ownerStats(site, id) {
  const b = site.gov?.byOwner;
  let row = null;
  if (Array.isArray(b)) row = b.find((r) => (r.unit ?? r.id) === id);
  else if (b && typeof b === 'object') row = b[id];
  if (row) return { content: row.content ?? row.published ?? 0, whitelist: row.whitelist ?? 0, types: row.types ?? null, latest: row.latestReviewedAt ?? null };
  const own = (site.all ?? []).filter((i) => i.owner === id);
  return { content: own.length, whitelist: own.filter((i) => i.gov?.whitelist?.effective).length, types: null, latest: own.map((i) => i.reviewedAt).filter(Boolean).sort().pop() ?? null };
}

/* ───── 影音：海報（無圖時的示意海報）與卡片 ───── */
export function posterArt(label = '') {
  return raw(`<svg viewBox="0 0 320 180" class="c-media-card__svg" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid slice"><rect width="320" height="180" fill="#e5efe9"/><circle cx="260" cy="40" r="56" fill="#cfe3d8"/><circle cx="50" cy="150" r="46" fill="#cfe3d8"/><circle cx="160" cy="90" r="26" fill="#1b5e3f"/><path d="M152 78l22 12-22 12z" fill="#fff"/>${label ? `<text x="160" y="160" text-anchor="middle" font-size="12" fill="#164d37">${esc(label)}</text>` : ''}</svg>`);
}
export function posterImg(ctx, m, { loading = 'lazy' } = {}) {
  const src = imgSrc(ctx, m.poster);
  return src ? html`<img class="c-media-card__img" src="${src}" alt="" width="320" height="180" loading="${loading}">` : posterArt();
}

/** 影音卡：海報 16:9、時長角標、過時標記、「依 … 製作」小字；整張卡可點（標題連結拉伸） */
export function mediaCard(ctx, m, { tag = 'li', level = 3 } = {}) {
  const { t } = ctx;
  const outdated = isMediaOutdated(ctx.site, m);
  const open = tag === 'li' ? '<li' : '<div';
  const close = tag === 'li' ? '</li>' : '</div>';
  const diseases = (m.diseases ?? []).join(' ');
  return raw(`${open} class="c-media-card${outdated ? ' c-media-card--outdated' : ''}" data-disease="${esc(diseases)}" data-task="${esc((m.tasks ?? []).join(' '))}" data-cap="${esc((m.captions ?? []).join(' '))}" data-outdated="${outdated ? '1' : '0'}">${html`
  <div class="c-media-card__poster">${posterImg(ctx, m)}${m.durationSeconds ? html`<span class="c-media-card__dur"><span class="sr-only">${t('media.duration')} </span>${fmtDur(m.durationSeconds)}</span>` : ''}${outdated ? html`<span class="c-media-card__flag">${t('media.outdated.tag')}</span>` : ''}</div>
  <div class="c-media-card__body">
    ${raw(`<h${level} class="c-media-card__t">`)}${titleLink(ctx, m)}${raw(`</h${level}>`)}
    ${m.basedOnVersionLabel ? html`<p class="c-media-card__basis">${t('media.basedOn.short', { v: m.basedOnVersionLabel })}</p>` : ''}
  </div>`}${close}`);
}

/* ───── 服務：八圖示入口 ───── */
const SVC_ICONS = {
  report: '<path d="M3 10v4h3l5 4V6L6 10z"/><path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/>',
  lab: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M7.5 15h9"/>',
  media: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>',
  data: '<path d="M4 20V10m6 10V4m6 16v-7m4 7H2"/>',
  apply: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
  research: '<circle cx="11" cy="11" r="6"/><path d="M16 16l5 5"/>',
  publications: '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13M9 7h6"/>',
  fund: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
};
export const svcIcon = (name, size = 28) => raw(`<svg class="c-services__ic" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${SVC_ICONS[name] ?? ''}</svg>`);

export const SERVICE_ITEMS = [
  { key: 'report', path: '/report/' }, { key: 'lab', path: '/lab/' }, { key: 'media', path: '/media/' }, { key: 'data', path: '/data/' },
  { key: 'apply', path: '/apply/' }, { key: 'research', path: '/research/' }, { key: 'publications', path: '/publications/' }, { key: 'fund', path: '/apply/' },
];
/** 「應用專區」八圖示（/services/ 與 /pro/ 共用） */
export function servicesGrid(ctx, { heading = null } = {}) {
  const { t, url, site } = ctx;
  const hasFund = (site.collections.services ?? []).some((s) => s.slug === 'vaccine-fund-donation' && s.status === 'published');
  return html`<nav class="c-services" aria-label="${heading ?? t('services.title')}"><ul class="c-services__grid">${SERVICE_ITEMS.map((s) => {
    const path = s.key === 'fund' && hasFund ? '/apply/vaccine-fund-donation/' : s.path;
    return html`<li><a class="c-services__item" href="${url(path)}">${svcIcon(s.key)}<span class="c-services__t">${t(`services.${s.key}`)}</span><span class="c-services__sub">${t(`services.${s.key}.sub`)}</span></a></li>`;
  })}</ul></nav>`;
}

/* ───── 公告列（人才招募／採購／其他） ───── */
export function deadlinePill(ctx, n) {
  const { t, site, fmtDate } = ctx;
  if (!n.deadlineAt) return html`<span class="c-pill c-pill--neutral">${t('notice.nodeadline')}</span>`;
  const closed = isClosed(site, n);
  const d = daysLeft(site, n);
  if (closed) return html`<span class="c-deadline c-deadline--closed">${t('notice.closed.on', { date: fmtDate(n.deadlineAt) })}</span>`;
  const soon = isClosingSoon(site, n);
  const txt = d === 0 ? t('notice.today') : t('notice.daysleft', { n: d });
  return countdownEl(ctx, { cls: `c-deadline ${soon ? 'c-deadline--soon' : 'c-deadline--open'}`, deadline: n.deadlineAt, text: txt });
}
export function noticeRow(ctx, n) {
  const { t, fmtDate, site } = ctx;
  const closed = isClosed(site, n);
  return html`<li class="c-notice${closed ? ' c-notice--closed' : ''}" data-type="${n.newsType}" data-state="${closed ? 'closed' : 'open'}">
  <div class="c-notice__main">
    <p class="c-notice__t"><span class="c-pill c-pill--${n.newsType === 'recruit' ? 'info' : n.newsType === 'procurement' ? 'warn' : 'neutral'}">${t(`news.type.${n.newsType}`)}</span> ${titleLink(ctx, n)}</p>
    <p class="c-notice__meta muted">${n.refNo ? html`${t('notice.refNo')}：${n.refNo} · ` : ''}${t('news.published')} ${fmtDate(n.publishedAt)} · ${unitLink(ctx, n.owner)}${n.positions ? ` · ${t('notice.positions')}：${n.positions}` : ''}${n.budgetNtd ? ` · ${t('notice.budget')}：${Number(n.budgetNtd).toLocaleString('en-US')}` : ''}</p>
  </div>
  <div class="c-notice__side">${deadlinePill(ctx, n)}${n.applyUrl && !closed ? html`<a class="c-btn c-btn--sm c-btn--ghost" href="${n.applyUrl}" rel="noopener">${n.newsType === 'procurement' ? t('notice.bid') : t('notice.apply')} ↗</a>` : ''}</div>
</li>`;
}

/* ───── 專區卡 ───── */
export function topicCard(ctx, tp) {
  const { t } = ctx;
  const img = imgSrc(ctx, tp.image);
  const fb = isFallbackLink(ctx, tp);
  const tt = localText(ctx, tp, 'title');
  const ts = localText(ctx, tp, 'summary');
  return html`<li class="c-topiccard">
  <a class="c-topiccard__a" href="${hrefFor(ctx, tp)}"${fb ? raw(' hreflang="zh-TW"') : ''}>
    <span class="c-topiccard__img">${img ? html`<img src="${img}" alt="" width="96" height="96" loading="lazy">` : raw('<svg viewBox="0 0 96 96" aria-hidden="true" focusable="false"><rect width="96" height="96" fill="#e5efe9"/><circle cx="48" cy="44" r="18" fill="#1b5e3f"/><path d="M40 44h16M48 36v16" stroke="#fff" stroke-width="5" stroke-linecap="round"/></svg>')}</span>
    <span class="c-topiccard__body"><strong class="c-topiccard__t">${tt.zhOnly ? html`${zhOnlyTag(ctx)} ` : ''}${langSpan(ctx, tt)}</strong>${ts.text && !ts.zhOnly ? html`<span class="c-topiccard__s">${langSpan(ctx, ts)}</span>` : ''}${tp.endAt ? html`<span class="c-topiccard__until">${t('topic.until', { date: ctx.fmtDate(tp.endAt) })}</span>` : ''}</span>
  </a>
</li>`;
}

/* ───── 第四十輪（#74）：現行官網的多語兒童預防接種時程表 PDF ───── */
/** 現行官網「多國語言版兒童預防接種時程」頁。開發環境連不到 www.cdc.gov.tw，網址依同事提供、未經實際開啟核對（verified:false）。
 *  確認後把 verified 改 true，標示就會消失；網址失效由外部連結每日檢查（npm run fetch -- --check-links）開待辦。 */
export const MULTILINGUAL_SCHEDULE_PDF = { url: 'https://www.cdc.gov.tw/Category/Page/TxRW-x3WzvPhvEtxM628GA', verified: false, langs: ['en', 'vi', 'id'] };
/** 疫苗相關頁的外語連出卡（只在 en／vi／id 出現：這三語有官方多語版時程表的主要讀者——外籍配偶、移工家庭） */
export function multilingualScheduleCard(ctx) {
  const P = MULTILINGUAL_SCHEDULE_PDF;
  if (!P.langs.includes(ctx.lang)) return '';
  const { t } = ctx;
  return html`<aside class="c-alert c-alert--info c-mlsched" aria-labelledby="mlsched-h">
  <h2 id="mlsched-h" class="c-alert__t">${t('vaccines.mlsched.t')}</h2>
  <p>${t('vaccines.mlsched.d')}</p>
  <p>${extLink(ctx, P.url, t('vaccines.mlsched.cta'), { cls: 'c-btn c-btn--sm' })}${P.verified ? '' : html` <span class="c-pill c-pill--warn">${t('link.unverified')}</span>`}</p>
</aside>`;
}

/* ───── 外部連結標記 ───── */
/**
 * 第一百輪（#231）：防疫專線 1922 的非語音管道（疾管署「與我聯繫」頁列的聽語障服務免付費傳真與電子郵件）。
 * 號碼與信箱只存在 content/pages/contact.json 的 contactInfo（單一來源），聯絡頁、通報專區民眾提示、404 等處共用這一行。
 * 寫明不是即時服務、緊急請撥 119、不要寄不必要的個資；不做成表單，本站不收這些訊息。
 */
export function nonVoiceLine(ctx) {
  const ci = ctx.site.byId.get('page.contact')?.contactInfo ?? {};
  if (!ci.ttyFax && !ci.ttyEmail) return '';
  const { t } = ctx;
  return html`<p class="c-nonvoice"><b>${t('contact.nonvoice.t')}</b> ${ci.ttyFax ? html`${t('contact.nonvoice.fax')} <span translate="no">${ci.ttyFax}</span>` : ''}${ci.ttyFax && ci.ttyEmail ? ' · ' : ''}${ci.ttyEmail ? html`${t('contact.nonvoice.mail')} <a href="mailto:${ci.ttyEmail}" translate="no">${ci.ttyEmail}</a>` : ''}<br><span class="muted">${t('contact.nonvoice.note')}</span></p>`;
}

export function extLink(ctx, href, label, { cls = '' } = {}) {
  return html`<a${cls ? raw(` class="${cls}"`) : ''} href="${href}" rel="noopener">${label}<span aria-hidden="true"> ↗</span><span class="sr-only"> (${ctx.t('external')})</span></a>`;
}

/** 通用：把 markdown 變機讀 .md 的標頭引言列 */
export function mdHeader(ctx, item, extra = '') {
  const owner = unitName(ctx, item.owner);
  const lines = [`> 權責單位：${owner} · 最後審閱：${item.reviewedAt}${item.gov?.nextReviewAt ? ` · 下次審閱：${item.gov.nextReviewAt}` : ''} · 授權：${item.license} · ID：${item.id}${extra ? ` · ${extra}` : ''}`];
  for (const a of item.gov?.annotations ?? []) lines.push(`> ⚠ ${a.text}`);
  return lines;
}

/** 專業頁頂的 scope tag（「專業內容」） */
export function proScope(ctx) {
  return html`<span class="c-scope-tags"><span class="c-scope-tag c-scope-tag--pro">${ctx.t('scope.pro')}</span></span>`;
}

/** Banner 狀態：gov.campaignStatus 優先 */
export function campaignState(site, b) {
  if (b.gov?.campaignStatus) return b.gov.campaignStatus;
  if (b.endAt && b.endAt < site.today) return 'ended';
  if (b.startAt && b.startAt > site.today) return 'upcoming';
  return 'active';
}

/** 頁內問題框（D2 的 inline.js 接手送出：導向 /ask/，專業頁帶 view=pro）。每頁只能有一個 #ask-inline。 */
export function inlineAsk(ctx, { mode = 'public', placeholder = '', label = '', examples = [] } = {}) {
  const { t, url } = ctx;
  return html`<form id="ask-inline" class="c-askbox c-askbox--md c-askinline" data-ask-inline="${mode}" action="${url('/ask/')}" method="get" role="search">
  ${mode === 'pro' ? html`<input type="hidden" name="view" value="pro">` : ''}
  <label class="sr-only" for="ask-inline-q">${label || t('home.h1')}</label>
  <input id="ask-inline-q" name="q" type="search" placeholder="${placeholder}" autocomplete="off" enterkeyhint="search">
  <button type="submit" class="c-askbox__btn">${t('home.ask')}</button>
  ${examples.length ? html`<p class="c-askbox__note">${examples.map((q) => html`<button type="button" class="c-chip" data-ask-inline-q="${q}">${q}</button> `)}</p>` : ''}
</form>`;
}

/* ───────── 疫苗及流感藥劑地圖（vaxmap-next）深連結 ─────────
   可分享網址用 hash：#g=flu,covid&p=…&today=1&stock=1&city=…&dist=…&q=…&id=…&map=lat,lng,z&lang=en
   群組 g：flu／covid／pcv／antiviral；產品 p：flu、mod_adult、mod_child、novavax、pcv20、pcv21、antiviral。
   本站語言 → vaxmap 語系：zh-TW 不帶，其餘同碼（en、ja、vi、id、th、tl；vaxmap 另有 ko，本站沒有）。
   規則與參數表見 docs/vaxmap-integration.md。 */
export const VAXMAP_LANG = { 'zh-TW': null, en: 'en', ja: 'ja', vi: 'vi', id: 'id', th: 'th', tl: 'tl' };
/** 本站疫苗主檔 id → vaxmap 群組；沒有對應的疫苗（MMR、HPV、B 肝、水痘、EV71…）改連「接種資訊」專區 */
export const VAXMAP_GROUP_OF = { 'vaccine.influenza': 'flu', 'vaccine.covid-19': 'covid', 'vaccine.pneumococcal': 'pcv' };
const VAXMAP_GROUPS = ['flu', 'covid', 'pcv', 'antiviral'];
const VAXMAP_PRODUCTS = ['flu', 'mod_adult', 'mod_child', 'novavax', 'pcv20', 'pcv21', 'antiviral'];
const VAXMAP_NEW_WINDOW = { 'zh-TW': '開新視窗', en: 'opens in a new window', ja: '新しいウィンドウで開きます', tl: 'magbubukas sa bagong window', vi: 'mở cửa sổ mới', id: 'membuka jendela baru', th: 'เปิดในหน้าต่างใหม่' };
export const VAXMAP_INFO_LABEL = { 'zh-TW': '接種資訊（vaxmap）', en: 'Vaccination info (vaxmap)', ja: '接種情報（vaxmap）', tl: 'Impormasyon sa pagbabakuna (vaxmap)', vi: 'Thông tin tiêm chủng (vaxmap)', id: 'Info vaksinasi (vaxmap)', th: 'ข้อมูลการฉีดวัคซีน (vaxmap)' };
const _list = (v) => (Array.isArray(v) ? v : v ? [v] : []);

/**
 * 回傳 vaxmap-next 深連結。
 * opts: { group, product, city, dist, q, today, stock, lang, info, anchor }
 *  - group／product 可傳字串或陣列；不認得的值丟棄（與 vaxmap decodeState 一致，不會產生壞網址）。
 *  - info: true → 接種資訊專區 info.html#<anchor>&lang=…
 *  - lang: 預設取 ctx.lang；傳 null 強制不帶。
 */
export function vaxmapLink(ctx, { group, product, city, dist, q, today, stock, lang, info, anchor } = {}) {
  const cfg = ctx.site.config;
  const lg = lang === undefined ? VAXMAP_LANG[ctx.lang] ?? null : (lang === 'zh-TW' ? null : lang);
  const p = [];
  if (info) {
    if (anchor) p.push(String(anchor).replace(/[^\w-]/g, ''));
    if (lg) p.push(`lang=${encodeURIComponent(lg)}`);
    return (cfg.vaxmapInfoUrl ?? `${cfg.vaxmapUrl}info.html`) + (p.length ? `#${p.join('&')}` : '');
  }
  const g = _list(group).filter((x) => VAXMAP_GROUPS.includes(x));
  const pr = _list(product).filter((x) => VAXMAP_PRODUCTS.includes(x));
  if (g.length) p.push(`g=${g.join(',')}`);
  if (pr.length) p.push(`p=${pr.join(',')}`);
  if (today) p.push('today=1');
  if (stock) p.push('stock=1');
  if (city) { p.push(`city=${encodeURIComponent(city)}`); if (dist) p.push(`dist=${encodeURIComponent(dist)}`); }
  if (q) p.push(`q=${encodeURIComponent(String(q).slice(0, 60))}`);
  if (lg) p.push(`lang=${encodeURIComponent(lg)}`);
  return cfg.vaxmapUrl + (p.length ? `#${p.join('&')}` : '');
}

/** 疫苗主檔 item → 對應的 vaxmap 連結（有群組帶 #g=，沒有的疫苗連接種資訊專區） */
export function vaxmapLinkForVaccine(ctx, vaccine, opts = {}) {
  const group = VAXMAP_GROUP_OF[vaccine?.id];
  return group ? vaxmapLink(ctx, { group, ...opts }) : vaxmapLink(ctx, { info: true, anchor: 'where', ...opts });
}

/** 開新視窗的按鈕：<a class="c-btn" target="_blank" rel="noopener">文字 ↗ （開新視窗）</a>；cls 預設 'c-btn' */
export function vaxmapButton(ctx, { label, cls = 'c-btn', ...linkOpts } = {}) {
  const href = vaxmapLink(ctx, linkOpts);
  const nw = VAXMAP_NEW_WINDOW[ctx.lang] ?? VAXMAP_NEW_WINDOW.en;
  const text = label ?? (linkOpts.info ? (VAXMAP_INFO_LABEL[ctx.lang] ?? VAXMAP_INFO_LABEL.en) : ctx.t('vaccines.where.cta'));
  // 第八十輪：data-map-sheet ⇒ 一般點擊在本站滑出全螢幕面板（src/client/map-sheet.js）；Ctrl／⌘／Shift／中鍵與沒有 JS 時維持 target=_blank 開新視窗。
  // 接種資訊專區（info.html）是長文頁，不放進面板。
  const sheet = linkOpts.info ? '' : html` data-map-sheet="vaxmap" data-map-title="${ctx.t('mapsheet.title.vaxmap')}" data-map-close="${ctx.t('mapsheet.close')}"`;
  return html`<a class="${cls}" href="${href}"${sheet} target="_blank" rel="noopener" title="${nw}">${text} ↗<span class="sr-only">${ctx.lang === 'zh-TW' ? `（${nw}）` : ` (${nw})`}</span></a>`;
}

/* ───────── 第五十七輪：登革熱地圖（denguemap）深連結 ─────────
   可分享網址用 hash 路由：#/map?county=64000&type=local；視圖 map／clusters／vector／trends／imported／about。
   county＝內政部 5 碼縣市代碼；type＝local／imported／all（只在 map、trends 有意義）；country＝ISO 3166-1 alpha-2 小寫（只在 imported）。
   地圖只有中、英兩語：本站 zh-TW 不帶（嵌入時明帶 lang=zh，免得地圖依瀏覽器語言自己切成英文）、其他語言一律 lang=en。
   嵌入模式（embed:true）：?embed=1&theme=light|dark&lang=zh|en 放在 search（地圖也接受放在 hash 的 query）。規則與參數表見 docs/denguemap-integration.md。 */
export const DENGUEMAP_VIEWS = ['map', 'clusters', 'vector', 'trends', 'imported', 'about'];
/**
 * 哪些疾病頁有登革熱地圖入口（與 vaxmap 的 VAXMAP_GROUP_OF 同一作法：先寫在程式，第二階段改成疾病主檔欄位）。
 *  card：疫情區塊放疫情小卡、態勢卡加地圖連結；vectorIn：在哪個區塊放「蚊媒地圖」按鈕。
 * 屈公病與登革熱同為埃及斑蚊、白線斑蚊傳播，病媒蚊風險地圖同樣適用；病例數是登革熱的，所以屈公病頁不放小卡。
 */
export const DENGUEMAP_OF_DISEASE = { 'disease.dengue': { card: true }, 'disease.chikungunya': { vectorIn: 'prevention' } };
const DENGUEMAP_TYPES = ['local', 'imported', 'all'];
const DENGUEMAP_TYPE_VIEWS = new Set(['map', 'trends']);
export const denguemapLang = (lang) => (lang === 'zh-TW' || lang === 'zh' ? null : 'en');

/**
 * 回傳登革熱地圖深連結。opts: { view, county, type, country, lang, embed, theme }
 *  - 不認得的 view 退回 map；county 必須 5 碼數字、type 必須在白名單、country 必須兩個小寫字母，否則丟棄（與地圖的 params.ts 一致，不會產生壞網址）。
 *  - lang：預設取 ctx.lang；傳 null 強制不帶；可直接傳 'zh'／'en'。
 *  - embed：true ⇒ ?embed=1&lang=zh|en（必帶語言）＋theme（light／dark，其他值丟棄）。
 */
export function denguemapLink(ctx, { view = 'map', county, type, country, lang, embed = false, theme } = {}) {
  const cfg = ctx.site.config;
  const v = DENGUEMAP_VIEWS.includes(view) ? view : 'map';
  const lg = lang === undefined ? denguemapLang(ctx.lang) : lang === null ? null : denguemapLang(lang);
  const hq = [];
  if (county != null && /^\d{5}$/.test(String(county))) hq.push(`county=${county}`);
  if (type && DENGUEMAP_TYPES.includes(type) && DENGUEMAP_TYPE_VIEWS.has(v)) hq.push(`type=${type}`);
  if (country && v === 'imported' && /^[a-z]{2}$/.test(String(country))) hq.push(`country=${country}`);
  const sq = [];
  if (embed) {
    sq.push('embed=1');
    if (theme === 'light' || theme === 'dark') sq.push(`theme=${theme}`);
    sq.push(`lang=${lg ?? 'zh'}`);
  } else if (lg) hq.push(`lang=${lg}`);
  return `${cfg.denguemapUrl}${sq.length ? `?${sq.join('&')}` : ''}#/${v}${hq.length ? `?${hq.join('&')}` : ''}`;
}

/** 開新視窗的按鈕（與 vaxmapButton 同一套「開新視窗 ↗」標示）；label 必填（各入口的用語不同） */
export function denguemapButton(ctx, { label, cls = 'c-btn', ...linkOpts } = {}) {
  const href = denguemapLink(ctx, { ...linkOpts, embed: false });
  const nw = VAXMAP_NEW_WINDOW[ctx.lang] ?? VAXMAP_NEW_WINDOW.en;
  // 第八十輪：面板裡載入嵌入模式（?embed=1&lang=zh|en，與 denguemapEmbed 同一套 denguemapLink 規則，client 不重算網址）
  const embedSrc = denguemapLink(ctx, { ...linkOpts, embed: true });
  return html`<a class="${cls}" href="${href}" data-map-sheet="denguemap" data-map-title="${ctx.t('mapsheet.title.denguemap')}" data-map-close="${ctx.t('mapsheet.close')}" data-map-src="${embedSrc}" target="_blank" rel="noopener" title="${nw}">${label ?? ctx.t('denguemap.open')} ↗<span class="sr-only">${ctx.lang === 'zh-TW' ? `（${nw}）` : ` (${nw})`}</span></a>`;
}

/* ───────── 第八十輪：我的縣市、附近接種點（docs/map-integration.md §2） ───────── */

/**
 * 縣市表資料島：<script type="application/json" id="cdc-counties">，ui.js 讀成 window.CDC.counties（src/client/county-pref.js 用）。
 * 為什麼用資料島而不是 inline script：type=application/json 不會執行，CSP 不必加雜湊；每頁約 1.6 KB（gzip 後幾百位元組）。
 * site.counties 沒有（單元測試的最小 site）就不輸出。
 */
export function countiesIsland(ctx) {
  const list = ctx.site?.counties;
  if (!Array.isArray(list) || !list.length) return '';
  return raw(`<script type="application/json" id="cdc-counties">${jsonScript(list.map((c) => ({ code: c.code, name: c.name, nameEn: c.nameEn, aliases: c.aliases ?? [] })))}</script>`);
}

/** 縣市顯示名：中文頁用中文名，其他語言用英文名（外語頁的 option 標 lang="en"） */
export const countyLabel = (ctx, c) => (ctx.lang === 'zh-TW' ? c.name : c.nameEn);

/**
 * 可重複使用的縣市選單：有標籤的 <select data-county-picker>（22 縣市＋「全國／不指定」）。
 * src/client/county-picker.js 把頁上每一個 [data-county-picker] 與 county-pref.js（localStorage cdc.county）雙向同步；
 * 沒有 JS 時選單照樣顯示但不影響任何東西（伺服器端不知道使用者的縣市）。opts: { id, label, hint, cls }
 */
export function countyPicker(ctx, { id = uid('county-'), label = null, hint = false, cls = '' } = {}) {
  const list = ctx.site?.counties ?? [];
  const { t } = ctx;
  const foreign = ctx.lang !== 'zh-TW';
  return html`<div class="c-county-picker${cls ? ` ${cls}` : ''}"><label for="${id}">${label ?? t('county.picker.label')}</label>
<select id="${id}" name="county" data-county-picker${hint ? html` aria-describedby="${id}-hint"` : ''}><option value="">${t('county.picker.all')}</option>${list.map((c) => html`<option value="${c.code}"${foreign ? raw(' lang="en"') : ''}>${countyLabel(ctx, c)}</option>`)}</select>${hint ? html`<p class="c-county-picker__hint muted" id="${id}-hint">${t('county.picker.hint')}</p>` : ''}</div>`;
}

/** 附近接種點的資料島：client 只用短鍵讀（vaxsites.js），不把 vaxsites.* 放進每頁的 i18n.<lang>.js */
const VAXSITES_KEYS = ['pick', 'loading', 'error', 'stale', 'none', 'list', 'shown', 'open.now', 'open.today', 'closed', 'stock', 'nostock', 'call', 'appt', 'onmap', 'km', 'all.ready', 'all', 'datatime', 'geo', 'geo.busy', 'geo.on', 'geo.denied', 'geo.county', 'group.flu', 'group.covid', 'group.pcv', 'group.antiviral'];

/**
 * 「附近接種點」元件（流感／新冠／肺鏈疫苗頁）。伺服器只輸出容器、選單、資料島與 noscript 說明；
 * 地圖深連結按鈕（無 JS 後備）由呼叫端照舊輸出在元件下方。清單在瀏覽器由 src/client/vaxsites.js 依縣市抓 v1/vaccine-sites/{code}.json 產生。
 * groups：第一個是預設；多於一個時顯示切換（流感疫苗頁＝流感疫苗＋流感抗病毒藥劑）。
 */
export function vaxSites(ctx, { groups = ['flu'], id = 'vaxsites' } = {}) {
  const { t, url, site } = ctx;
  const cfg = site?.config ?? {};
  if (!cfg.vaxmapUrl || !site?.counties?.length) return '';
  const gs = groups.filter((g) => VAXMAP_GROUPS.includes(g));
  if (!gs.length) return '';
  // 佔位（{county} 等）留給瀏覽器端填：把每個佔位「替換成自己」
  const keep = Object.fromEntries(['county', 'group', 'n', 'ready', 'shown', 'km', 'time'].map((k) => [k, `{${k}}`]));
  const S = Object.fromEntries(VAXSITES_KEYS.map((k) => [k, t(`vaxsites.${k}`, keep)]));
  S.mapTitle = t('mapsheet.title.vaxmap');
  S.mapClose = t('mapsheet.close');
  S.newwin = VAXMAP_NEW_WINDOW[ctx.lang] ?? VAXMAP_NEW_WINDOW.en;
  const cfgIsland = { groups: gs, api: url('/v1/vaccine-sites/', { noLang: true }), vaxmap: cfg.vaxmapUrl, maxAgeHours: cfg.vaxmapMaxAgeHours ?? 36, lang: ctx.lang, counties: Object.fromEntries(site.counties.map((c) => [c.code, countyLabel(ctx, c)])) };
  return html`<section class="c-vaxsites" id="${id}" aria-labelledby="${id}-h" data-vaxsites>
  <h3 id="${id}-h">${t('vaxsites.h')}</h3>
  <p class="c-vaxsites__lead">${t('vaxsites.lead')}</p>
  <noscript><p class="muted">${t('vaxsites.noscript')}</p></noscript>
  <div class="c-vaxsites__ui" data-vaxsites-ui hidden>
    ${gs.length > 1 ? html`<fieldset class="c-vaxsites__groups"><legend>${t('vaxsites.group')}</legend>${gs.map((g, i) => html`<label class="c-vaxsites__group"><input type="radio" name="${id}-g" value="${g}"${i === 0 ? raw(' checked') : ''}> ${t(`vaxsites.group.${g}`)}</label>`)}</fieldset>` : ''}
    <div class="c-vaxsites__controls">${countyPicker(ctx, { id: `${id}-county`, hint: true })}<button type="button" class="c-btn c-btn--ghost c-vaxsites__geo" data-vaxsites-geo aria-describedby="${id}-geo">${t('vaxsites.geo')}</button></div>
    <p class="c-vaxsites__geomsg muted" id="${id}-geo" data-vaxsites-geomsg></p>
    <p class="c-vaxsites__status" role="status" aria-live="polite" data-vaxsites-status></p>
    <div class="c-vaxsites__out" data-vaxsites-out></div>
    <p class="c-vaxsites__note muted" data-vaxsites-note hidden><span data-vaxsites-time></span> ${t('vaxsites.disclaimer')} <span class="c-vaxsites__src">${t('vaxsites.source')}</span></p>
  </div>
  <script type="application/json" data-vaxsites-cfg>${raw(jsonScript({ ...cfgIsland, S }))}</script>
</section>`;
}

/* ═════════════ 第五輪（V2）：舊網址對應（三層露出）與舊網址正規化 ═════════════ */

/**
 * 舊網址正規化（建置端與瀏覽器端共用：本函式以 toString() 嵌進頁面，所以必須自成一體、不引用外部變數、只用 ES5 語法）。
 * 規則同 v1/legacy-map.json 的 key：小寫、無網域、無 hash、無尾斜線、去掉 page 參數（其餘 query 保留）。
 * 回傳候選 key 陣列，第 [0] 個是「正規化後的完整網址」；其後依序為：解碼版、query 排序版、只含路徑版。
 */
export function legacyKeys(input, exactOnly) {
  function norm(raw, mode) {
    var s = String(raw == null ? '' : raw).trim();
    if (mode === 'dec') { try { s = decodeURIComponent(s); } catch (e) { /* 保留原字串 */ } }
    if (mode === 'enc') { try { s = encodeURI(decodeURI(s)); } catch (e) { /* 保留原字串 */ } }
    s = s.replace(/#.*$/, '').replace(/^[a-z][a-z0-9+.-]*:\/\/[^\/?]*/i, '').replace(/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?=[\/?]|$)/i, '');
    if (!s) return null;
    if (s.charAt(0) !== '/' && s.charAt(0) !== '?') s = '/' + s;
    var i = s.indexOf('?');
    var path = (i < 0 ? s : s.slice(0, i)).replace(/\/+$/, '') || '/';
    var qs = (i < 0 ? '' : s.slice(i + 1)).split('&').filter(function (p) { return p && p.split('=')[0].toLowerCase() !== 'page'; });
    return { path: path.toLowerCase(), qs: qs.map(function (x) { return x.toLowerCase(); }) };
  }
  var modes = ['enc', 'raw', 'dec'];
  var out = [];
  function add(k) { if (k && out.indexOf(k) < 0) out.push(k); }
  modes.forEach(function (m) { var n = norm(input, m); if (n) add(n.path + (n.qs.length ? '?' + n.qs.join('&') : '')); });
  if (exactOnly) return out;
  modes.forEach(function (m) { var n = norm(input, m); if (n && n.qs.length > 1) add(n.path + '?' + n.qs.slice().sort().join('&')); });
  modes.forEach(function (m) { var n = norm(input, m); if (n) add(n.path); });
  return out;
}
/** 建置端用：單一舊網址 → 正規化 key（與 legacy-map.json 的 key 相同規則） */
export const legacyKey = (u) => legacyKeys(u)[0] ?? null;

/** 瀏覽器端查詢程式（/legacy/ 與 404 共用）：legacyIndex(map) 建索引、legacyFind(idx, input) 查、legacyWord(input) 取路徑最後一段 */
export const LEGACY_LOOKUP_JS = `${legacyKeys.toString()}
function legacyIndex(map){var idx={};Object.keys(map||{}).forEach(function(k){var ks=legacyKeys(k,true);ks.forEach(function(n){if(!Object.prototype.hasOwnProperty.call(idx,n))idx[n]=map[k];});});return idx;}
function legacyFind(idx,input){var ks=legacyKeys(input);for(var i=0;i<ks.length;i++){if(Object.prototype.hasOwnProperty.call(idx,ks[i]))return{key:ks[i],to:idx[ks[i]]};}return null;}
function legacyWord(input){var k=(legacyKeys(input)[0]||'').split('?')[0].split('/').filter(Boolean).pop()||'';try{k=decodeURIComponent(k);}catch(e){}return k.replace(/\\.(aspx?|html?|php|pdf)$/i,'').replace(/[-_+]+/g,' ').trim().slice(0,60);}`;

/** 取 item.gov.legacy；沒有資料或 show === false 回傳 null（完全不輸出） */
export function legacyOf(item) {
  const lg = item?.gov?.legacy;
  if (!lg || lg.show === false) return null;
  const items = Array.isArray(lg.items) ? lg.items.filter((x) => x && (x.oldTitle || x.oldUrl)) : [];
  if (!items.length) return null;
  return { ...lg, items, urls: lg.urls ?? items.map((x) => x.oldUrl).filter(Boolean) };
}
export const LEGACY_REQ_KEYS = ['owner', 'reviewedAt', 'reviewPeriod', 'aiWhitelist', 'languages', 'structuredData', 'basedOn', 'license', 'machineReadable', 'accessibility', 'versionChain', 'linkCheck'];
export const LEGACY_STATUS_KIND = { migrated: 'ok', merged: 'info', archived: 'neutral', pending: 'warn', dropped: 'neutral' };
export const hasPlaceholder = (u) => /[{}]/.test(String(u ?? ''));
/** 舊網址顯示字：去掉 https:// 與尾斜線 */
const showUrl = (u) => String(u ?? '').replace(/^https?:\/\//i, '').replace(/\/$/, '');

/** 移轉後新增的治理要求 chip：已知 key 用 i18n，未知 key 原樣顯示 */
export function legacyReqChips(ctx, reqs = []) {
  return reqs.length ? html`<span class="c-legacy__reqs" aria-label="${ctx.t('legacy.req.t')}">${reqs.map((k) => {
    const key = `legacy.req.${k}`;
    const txt = ctx.t(key);
    return html`<span class="c-chip c-chip--req">${txt === key ? k : txt}</span>`;
  })}</span>` : '';
}

/**
 * 舊網址對應（三層露出）：預設層一句「本頁取代舊網站 N 個頁面」＋按需層 details（舊標題、舊網址外連、狀態、新增治理要求）
 * ＋專業層連到 /legacy/?u=。item.gov.legacy 不存在或 show 為 false 時完全不輸出。所有型別頁經 provenance() 自動帶出。
 */
export function legacyDisclosure(ctx, item) {
  const lg = legacyOf(item);
  if (!lg) return '';
  const { t, url } = ctx;
  const n = lg.items.length;
  const unverified = lg.items.filter((x) => x.verified === false).length;
  // 揭露截止日：gov.legacy 若帶 showUntil 優先；否則取包含此頁為 target 的移轉清單之 showLegacyUntil（最晚者）
  const until = lg.showUntil ?? lg.showLegacyUntil
    ?? (ctx.site.migration?.lists ?? []).filter((l) => (l.items ?? []).some((i) => i.target === item.id)).map((l) => l.showLegacyUntil).filter(Boolean).sort().pop() ?? null;
  // 第四十九輪：舊網站的頁面標題、路徑與備註是中文原文（舊站頁名＝專有名稱），外語頁標 lang="zh-TW"：螢幕閱讀器切換語音，中文比例檢查也不會把它當成漏譯
  const zh = (txt) => (ctx.lang === 'zh-TW' || !txt ? txt : html`<span lang="zh-TW">${txt}</span>`);
  return html`<div class="c-legacy" data-legacy="${n}">
  <p class="c-legacy__line"><span class="c-legacy__ic" aria-hidden="true">↪</span> ${t('legacy.line', { n })}</p>
  <details class="c-legacy__more" data-group="ondemand">
    <summary>${t('legacy.summary')}</summary>
    ${unverified ? html`<p class="c-legacy__unv"><span aria-hidden="true">△</span> ${t('legacy.unverified')} (${unverified}/${n})</p>` : ''}
    <ul class="c-legacy__list">${lg.items.map((it) => {
      const st = it.status ?? 'migrated';
      const ph = hasPlaceholder(it.oldUrl);
      return html`<li class="c-legacy__item">
        <p class="c-legacy__row"><strong class="c-legacy__title">${it.oldTitle ? zh(it.oldTitle) : showUrl(it.oldUrl)}</strong> <span class="c-pill c-pill--${LEGACY_STATUS_KIND[st] ?? 'neutral'}">${t(`legacy.status.${st}`)}</span></p>
        ${it.oldPath ? html`<p class="c-legacy__path muted">${zh(it.oldPath)}</p>` : ''}
        ${it.oldUrl ? html`<p class="c-legacy__url"><span class="c-legacy__k">${t('legacy.oldurl')}</span> ${ph ? html`<code>${showUrl(it.oldUrl)}</code> <span class="muted">${t('legacy.placeholder')}</span>` : html`<a href="${it.oldUrl}" rel="nofollow noopener">${showUrl(it.oldUrl)}<span aria-hidden="true"> ↗</span><span class="sr-only"> (${t('external')})</span></a>`}${!ph ? html`<span class="c-pro-only"> · <a href="${url('/legacy/')}?u=${encodeURIComponent(it.oldUrl)}">${t('legacy.pro.lookup')} →</a></span>` : ''}</p>` : ''}
        ${it.note ? html`<p class="c-legacy__note">${zh(it.note)}</p>` : ''}
        ${legacyReqChips(ctx, it.newRequirements ?? [])}
      </li>`;
    })}</ul>
    <p class="c-legacy__foot muted">${until ? html`${t('legacy.until', { date: ctx.fmtDate(until) })} · ` : ''}<a href="${url('/legacy/')}">${t('legacy.finder')} →</a></p>
  </details>
</div>`;
}

/**
 * 檔案資產區（第八輪）：列出內容宣告的附件與資料檔（assets[]），略過已經在 attachments／pdfUrl／forms 顯示過的檔，
 * 讓 PDF 的可及性版本（.md）、資料檔（CSV）等也有連結。內文圖片（kind image）不列。
 */
export function assetsBlock(ctx, item) {
  const list = Array.isArray(item?.assets) ? item.assets : [];
  if (!list.length) return '';
  const { t, url } = ctx;
  const already = new Set([
    ...(item.attachments ?? []).map((a) => String(a.url ?? '')),
    ...(item.forms ?? []).map((f) => String(f.href ?? f.url ?? '')),
    String(item.pdfUrl ?? ''),
  ].map((u) => u.replace(/^https?:\/\/[^/]+/, '').replace(/^\/[a-z]{2}(?=\/files\/)/, '')));
  const base = `/files/${item.id}/`;
  const rows = list.filter((a) => a.kind !== 'image' && !already.has(`${base}${a.file}`));
  if (!rows.length) return '';
  const kindLabel = (k) => t(`assets.kind.${k}`);
  const fmtBytes = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : b ? `${b} B` : '');
  return html`<details class="c-assets" data-group="ondemand"><summary>${t('assets.t')}（${rows.length}）</summary>
  <ul class="c-linklist c-assets__list">${rows.map((a) => html`<li><a href="${url(`${base}${a.file}`)}" download>${a.label ?? a.file}</a> <span class="c-pill c-pill--neutral">${kindLabel(a.kind)}</span>${a.bytes ? html` <span class="muted">${fmtBytes(a.bytes)}</span>` : ''}${a.machineReadable ? html` ${pill(t('assets.mr'), 'ok')}` : ''}${a.accessibleAlt ? html` <a class="muted" href="${url(`${base}${a.accessibleAlt}`)}">${t('assets.alt')}</a>` : ''}</li>`)}</ul>
</details>`;
}
