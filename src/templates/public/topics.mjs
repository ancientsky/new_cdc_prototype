// /topics/{slug}/：專區（取代現行小 Banner 連結列）。簡介、連結（外部標示、最後檢查日、失連警示）、相關內容；到期顯示「已結束」橫幅。
import { html, raw } from '../../../scripts/lib/render.mjs';
import { md } from '../../../scripts/lib/markdown.mjs';
import { langAvailable } from '../../../scripts/lib/pages.mjs';
import {
  ldFor, breadcrumb, provenance, alerts, alertBox, pageData, scopeTags, feedback, translationBadge, hrefFor, isFallbackLink, L, Lx, langOf, unitName, itemPath,
  isExternal, imgSrc, isTopicEnded, mediaCard, mdHeader, denguemapLink,
} from './_partials.mjs';
import { denguemapEmbed, denguemapCard } from './_denguemap.mjs';
import { leadOf } from './_partials.mjs';

const trailOf = (ctx, tp) => [{ label: ctx.t('topic.title'), href: '/services/' }, { label: L(ctx, tp, 'title') }];

export function meta(ctx, { item }) {
  // 第九十三輪：連結有分組（links[].group）的專區另載 topics.css（components.css 已貼近預算，見 docs/topic-hubs.md）
  const grouped = (item.links ?? []).some((l) => l.group);
  return { title: L(ctx, item, 'title'), description: L(ctx, item, 'summary'), item, jsonLd: ldFor(ctx, item, trailOf(ctx, item)), ...(grouped ? { styles: ['/assets/styles/topics.css'] } : {}) };
}

const isExt = (l) => (typeof l.external === 'boolean' ? l.external : isExternal(l.href));
/** 第九十三輪：連到現行官網（搬遷過渡期）的連結另標「現行官網」，讀者知道會離開新站、之後會改連新頁 */
export const isLegacyHref = (href) => /^https?:\/\/www\.cdc\.gov\.tw\//i.test(href ?? '');
/** 第九十三輪：PDF／檔案下載標示格式（WCAG 2.4.4：連結目的含檔案型態；臺灣規範要求標示檔案格式） */
// 第一百輪（#243）：圖檔連結（.jpg／.png）也標格式，讀者知道點下去是一張圖，不是網頁
export const fileKindOf = (l) => (/\.pdf(\?|#|$)/i.test(l.href ?? '') || /\.pdf$/i.test(l.label ?? '') ? 'PDF' : /\.(odt|ods|docx?|xlsx?|csv)$/i.exec(l.label ?? '')?.[1]?.toUpperCase() ?? (/\.(jpe?g|png)(\?|#|$)/i.exec(l.href ?? '')?.[1]?.toUpperCase().replace('JPEG', 'JPG') ?? null));
/** 第九十三輪：連結分組（保留第一次出現的順序）。沒有任何 group ⇒ 回傳 null（沿用單一清單） */
export function linkGroups(links) {
  if (!(links ?? []).some((l) => l.group)) return null;
  const order = [];
  const by = new Map();
  for (const l of links) {
    const g = l.group ?? '其他';
    if (!by.has(g)) { by.set(g, []); order.push(g); }
    by.get(g).push(l);
  }
  return order.map((name, i) => ({ name, key: `g${i + 1}`, links: by.get(name) }));
}

function linkRow(ctx, l, srcLang = 'zh-TW') {
  const { t, fmtDate, url } = ctx;
  const ext = isExt(l);
  const broken = l.status === 'broken';
  const href = l.href.startsWith('/') ? url(l.href) : l.href;
  const legacy = isLegacyHref(l.href);
  const kind = fileKindOf(l);
  // 第一百輪 #242：連結文字與備註沒有當頁語言譯文、退回來源語言時，lang 標在連結／備註上
  const lx = Lx(ctx, { sourceLang: srcLang, ...l }, 'label');
  const label = String(lx.text ?? '').replace(/\.pdf$/i, '');
  const nx = Lx(ctx, { sourceLang: srcLang, ...l }, 'note');
  return html`<li class="c-toplink${broken ? ' c-toplink--broken' : ''}">
  <p class="c-toplink__t">${broken ? html`<span class="c-toplink__dead"${langOf(ctx, lx)}>${label}</span>` : html`<a href="${href}"${ext ? raw(' rel="noopener"') : ''}${langOf(ctx, lx)}>${label}${kind ? html`<span class="sr-only">（${kind}）</span>` : ''}${ext ? html`<span aria-hidden="true"> ↗</span><span class="sr-only"> (${legacy ? t('topic.link.legacy') : t('external')})</span>` : ''}</a>`}
    ${kind ? html`<span class="c-pill c-pill--neutral" aria-hidden="true">${kind}</span> ` : ''}<span class="c-pill c-pill--${legacy ? 'warn' : ext ? 'neutral' : 'ok'}">${legacy ? t('topic.link.legacy') : ext ? t('topic.link.ext') : t('topic.link.int')}</span></p>
  ${l.note ? html`<p class="c-toplink__n"${langOf(ctx, nx)}>${nx.text ?? l.note}</p>` : ''}
  ${broken ? html`<p class="c-toplink__err" role="note"><strong>${t('topic.link.broken')}</strong></p>` : ''}
  ${l.lastCheckedAt ? html`<p class="c-toplink__chk muted">${t('topic.link.checked', { date: fmtDate(l.lastCheckedAt) })}${l.status === 'ok' ? ` · ${t('topic.link.ok')}` : ''}</p>` : ''}
</li>`;
}

/** 第二十八輪：分段本文（#s-{key}）。翻譯取 i18n[lang].blocks 同 key 的段落，沒有就用來源語言。
 *  第一百輪 #242：另回傳 headingLang／markdownLang＝這兩欄實際的語言（缺譯文、退回來源語言時＝sourceLang），
 *  模板把 lang 標在標題與段落上，螢幕報讀器才不會用越南語語音唸英文段落。 */
export function sectionOf(ctx, tp, sec) {
  const src = tp.sourceLang ?? 'zh-TW';
  const tr = ctx.lang === src ? null : (tp.i18n?.[ctx.lang]?.blocks ?? []).find((x) => x.key === sec.key);
  return {
    ...sec, heading: tr?.heading ?? sec.heading, markdown: tr?.markdown ?? sec.markdown,
    headingLang: tr?.heading != null ? ctx.lang : src, markdownLang: tr?.markdown != null ? ctx.lang : src,
  };
}
function sectionBlock(ctx, tp, sec0) {
  const sec = sectionOf(ctx, tp, sec0);
  const pro = sec.audience === 'professional';
  return html`<section class="c-block c-topic__sec${pro ? ' c-topic__sec--pro' : ''}" id="s-${sec.key}" aria-labelledby="s-${sec.key}-h">
  <h2 id="s-${sec.key}-h"><span${langOf(ctx, { lang: sec.headingLang })}>${sec.heading}</span>${pro ? html` <span class="c-pill c-pill--info">${ctx.t('topic.section.pro')}</span>` : ''}</h2>
  <div class="c-prose"${langOf(ctx, { lang: sec.markdownLang })}>${raw(md(sec.markdown))}</div>
</section>`;
}

/** 第九十三輪：連結區。有分組 ⇒ 頂端「快速跳到」分組膠囊（各附筆數）＋每組一個 h3 與清單；
 *  分組超過 4 組時其餘預設收合（details/summary，鍵盤與螢幕報讀器原生支援）。 */
function linksBlock(ctx, tp) {
  const { t } = ctx;
  const groups = linkGroups(tp.links);
  const legacyN = tp.links.filter((l) => isLegacyHref(l.href)).length;
  const legacyNote = legacyN ? html`<p class="c-topic__legacy" role="note"><strong>${t('topic.link.legacy.t')}</strong> ${t('topic.link.legacy.note', { n: legacyN })}</p>` : '';
  if (!groups) return html`<section class="c-block" aria-labelledby="tl-h"><h2 id="tl-h">${t('topic.links')}</h2>
        ${legacyNote}<ul class="c-toplinks">${tp.links.map((l) => linkRow(ctx, l, tp.sourceLang))}</ul>
        <p class="muted">${t('topic.links.note')}</p>
      </section>`;
  const OPEN = 4;
  return html`<section class="c-block c-topic__links" aria-labelledby="tl-h"><h2 id="tl-h">${t('topic.links')} <span class="c-topic__n">${t('topic.links.count', { n: tp.links.length })}</span></h2>
    <nav class="c-topic__jump" aria-label="${t('topic.links.jump')}"><ul>${groups.map((g) => html`<li><a href="#tl-${g.key}">${g.name}<span class="c-topic__chipn" aria-hidden="true">${g.links.length}</span><span class="sr-only">（${t('topic.links.count', { n: g.links.length })}）</span></a></li>`)}</ul></nav>
    ${legacyNote}
    ${groups.map((g, i) => (i < OPEN
      ? html`<section class="c-topic__grp" id="tl-${g.key}" aria-labelledby="tl-${g.key}-h"><h3 id="tl-${g.key}-h">${g.name}</h3><ul class="c-toplinks">${g.links.map((l) => linkRow(ctx, l, tp.sourceLang))}</ul></section>`
      : html`<details class="c-topic__grp c-topic__grp--more" id="tl-${g.key}"><summary><span class="c-topic__grph">${g.name}</span> <span class="muted">${t('topic.links.count', { n: g.links.length })}</span></summary><ul class="c-toplinks">${g.links.map((l) => linkRow(ctx, l, tp.sourceLang))}</ul></details>`))}
    <p class="muted">${t('topic.links.note')}</p>
  </section>`;
}

export function render(ctx, { item: tp }) {
  const { site, t, fmtDate, lang } = ctx;
  const ended = isTopicEnded(site, tp);
  const rel = (tp.contentIds ?? []).map((id) => site.byId.get(id)).filter((x) => x && x.status === 'published');
  const relMedia = rel.filter((x) => x.type === 'media');
  const relOther = rel.filter((x) => x.type !== 'media');
  const img = imgSrc(ctx, tp.image);
  const langStatus = tp.languages?.[lang]?.status;
  const bodyX = Lx(ctx, tp, 'introMarkdown');
  const body = bodyX.text ?? tp.introMarkdown ?? '';
  const titleX = Lx(ctx, tp, 'title');
  return html`${breadcrumb(ctx, trailOf(ctx, tp))}
<article class="c-article c-topic${ended ? ' c-topic--ended' : ''}">
  <header class="c-pagehead"><div class="c-pagehead__main">
    <p class="c-article__meta"><span class="c-pill c-pill--info">${t(`topic.kind.${tp.kind ?? 'resource-hub'}`)}</span>${tp.startAt ? html` <span>${fmtDate(tp.startAt)}${tp.endAt ? ` – ${fmtDate(tp.endAt)}` : ` ${t('topic.ongoing')}`}</span>` : ''}</p>
    <h1${langOf(ctx, titleX)}>${titleX.text}</h1>
    ${leadOf(ctx, tp)}
    ${ended && !tp.gov?.annotations?.some((a) => a.kind === 'ended') ? alertBox('ended', html`<strong class="c-alert__t">${t('topic.ended.t')}</strong> ${t('topic.ended', { date: fmtDate(tp.endAt) })}`, { role: 'status' }) : ''}
    ${scopeTags(ctx, tp, { region: false })}
    ${langStatus && lang !== 'zh-TW' ? html`<p>${translationBadge(ctx, langStatus === 'reviewed' ? 'reviewed' : 'machine')}</p>` : ''}
    ${alerts(ctx, tp)}
    ${provenance(ctx, tp, { showAi: true })}
  </div>${img ? html`<div class="c-topic__img"><img src="${img}" alt="" width="240" height="240" loading="eager"></div>` : ''}</header>
  <div class="c-cols c-cols--2">
    <div class="c-cols__main">
      ${body ? html`<div class="c-prose"${langOf(ctx, bodyX)}>${raw(md(body))}</div>` : ''}
      ${tp.embed?.kind === 'denguemap' ? html`${denguemapEmbed(ctx, { views: tp.embed.views })}${tp.embed.card ? denguemapCard(ctx, { heading: 'h2', topicLink: false }) : ''}` : ''}
      ${(tp.blocks ?? []).map((sec) => sectionBlock(ctx, tp, sec))}
      ${linksBlock(ctx, tp)}
      ${relMedia.length ? html`<section class="c-block" aria-labelledby="tm-h"><h2 id="tm-h">${t('home.media')}</h2><ul class="c-media-grid">${relMedia.map((m) => mediaCard(ctx, m))}</ul></section>` : ''}
      ${feedback(ctx, { page: ctx.path })}
    </div>
    <aside class="c-cols__side">
      <section class="c-aside-card"><h2>${t('topic.related')}</h2>
        ${relOther.length ? html`<ul class="c-linklist">${relOther.map((r) => { const rx = Lx(ctx, r, 'title'); return html`<li><a href="${hrefFor(ctx, r)}"${isFallbackLink(ctx, r) ? raw(' lang="zh-TW"') : rx.text != null ? langOf(ctx, rx) : ''}>${rx.text ?? r.question}</a> <span class="c-pill c-pill--neutral">${t(`type.${r.type}`)}</span></li>`; })}</ul>` : html`<p class="muted">${t('none')}</p>`}
      </section>
      ${pageData(ctx, tp, { schema: 'WebPage', api: '/v1/topics.json', mdPath: `${itemPath(tp).replace(/\/$/, '')}.md` })}
    </aside>
  </div>
</article>`;
}

export function markdown(ctx, { item: tp }) {
  const { site } = ctx;
  const lines = [`# ${L(ctx, tp, 'title')}`, '', ...mdHeader(ctx, tp, tp.endAt ? `專區期間：${tp.startAt ?? ''}～${tp.endAt}` : '')];
  if (isTopicEnded(site, tp)) lines.push(`> 本專區已於 ${tp.endAt} 結束，保留供查閱。`);
  lines.push('', L(ctx, tp, 'introMarkdown') ?? tp.introMarkdown ?? '');
  // 第五十七輪：嵌入的互動地圖在機讀版只給深連結（iframe 對 AI 與純文字讀者沒有意義）
  if (tp.embed?.kind === 'denguemap') lines.push('', '## 互動地圖（登革熱地圖，概念原型、非官方站）', '', ...(tp.embed.views ?? ['map']).map((v) => `- ${ctx.t(`denguemap.view.${v}`)}：${denguemapLink(ctx, { view: v })}`));
  for (const sec0 of tp.blocks ?? []) { const sec = sectionOf(ctx, tp, sec0); lines.push('', `## ${sec.heading}${sec.audience === 'professional' ? `（${ctx.t('topic.section.pro')}）` : ''}`, '', sec.markdown); }
  lines.push('', '## 連結', '');
  let lastGroup = null;
  for (const l of tp.links) {
    if (l.group && l.group !== lastGroup) { lines.push('', `### ${l.group}`, ''); lastGroup = l.group; }
    lines.push(`- [${L(ctx, l, 'label')}](${l.href.startsWith('/') ? ctx.url(l.href, { absolute: true, noLang: true }) : l.href})${l.note ? `：${l.note}` : ''}${l.status === 'broken' ? '（連結失效，已通知權責單位）' : ''}${l.lastCheckedAt ? `（最後檢查 ${l.lastCheckedAt}）` : ''}${isLegacyHref(l.href) ? '（現行官網）' : ''}`);
  }
  const rel = (tp.contentIds ?? []).map((id) => site.byId.get(id)).filter(Boolean);
  if (rel.length) lines.push('', '## 相關內容', '', ...rel.map((r) => `- ${r.title ?? r.question}：${ctx.url(itemPath(r), { absolute: true, noLang: true })}`));
  return lines.join('\n') + '\n';
}

export function pages(site) {
  const out = [];
  for (const L_ of site.config.langs) for (const tp of site.collections.topics ?? []) if (tp.status === 'published' && langAvailable(site, tp, L_.code)) out.push({ path: `/topics/${tp.slug}/`, lang: L_.code, props: { item: tp }, md: true });
  return out;
}
void unitName;
