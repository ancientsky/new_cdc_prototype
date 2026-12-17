// 新聞稿／致醫界通函／澄清：列表（類型與年份篩選）與詳頁（自動加註、附件、疫情宣告）。
import { html, raw } from '../../../scripts/lib/render.mjs';
import { md } from '../../../scripts/lib/markdown.mjs';
import { langAvailable } from '../../../scripts/lib/pages.mjs';
import { ldFor, breadcrumb, pageHead, sectionHead, provenance, alerts, pageData, scopeTags, feedback, translationBadge, statusTag, hrefFor, isFallbackLink, L, unitName, publishedOf, byDateDesc, slugOf, diseasePage, diseaseName, sitField, itemPath, pill, alertBox, isNotice, isClosed, isClosingSoon, deadlinePill, extLink, titleLink, localText, langSpan, localized } from './_partials.mjs';
import { pick, langAttr, shownNote, zhText } from './_listing.mjs';
import { kindOf, dedupeClarifications, KIND_FEED, KIND_PARAM } from '../../client/news-kinds.js';

// 第一百零四輪：分類規則搬到 src/client/news-kinds.js（首頁頁籤、RSS、這裡共用）
export { kindOf };
const KINDS = ['press', 'letter', 'clarification', 'other'];

export function meta(ctx, props = {}) {
  if (props.item) { const n = props.item; return { title: L(ctx, n, 'title'), description: L(ctx, n, 'summary'), item: n, jsonLd: ldFor(ctx, n, [{ label: ctx.t('nav.news'), href: '/news/' }, { label: L(ctx, n, 'title') }]) }; }
  return { title: ctx.t('nav.news'), description: ctx.t('news.desc'), jsonLd: ldFor(ctx, null, [{ label: ctx.t('nav.news') }]) };
}

function listPage(ctx) {
  const { site, t, fmtDate } = ctx;
  // 第一百零四輪：新聞型澄清稿與澄清專區同一件事時只列一次（以前「澄清 (11)」其中 2 則是重複）
  const items = dedupeClarifications([...publishedOf(site, 'news').filter((n) => !isNotice(n)), ...publishedOf(site, 'clarifications')]).sort(byDateDesc);
  const years = [...new Set(items.map((n) => n.publishedAt.slice(0, 4)))].sort().reverse();
  const count = (k) => items.filter((n) => kindOf(n) === k).length;
  // 第一百零四輪：每一類都有自己的 RSS（對應舊站三個獨立頻道）；類型篩選同步到網址 ?type=，可分享、加書籤、從首頁頁籤直接帶過來
  const feed = (k) => ctx.url(KIND_FEED[k], { noLang: true });
  return html`${pageHead(ctx, { trail: [{ label: t('nav.news') }], h1: t('nav.news'), lead: t('news.lead'), actions: html`<a class="c-btn c-btn--ghost c-btn--sm" href="${feed('all')}">RSS</a> <a class="c-btn c-btn--ghost c-btn--sm" href="${ctx.url('/v1/news.json', { noLang: true })}">JSON API</a>` })}
<p class="c-note c-note--inline">${t('news.notices.hint')} <a href="${ctx.url('/notices/')}">${t('notices.title')} →</a></p>
<div class="c-filterbars">
  <div class="c-filterbar" role="group" aria-label="${t('news.filter.type')}" data-filterbar="news-list" data-key="kind" data-param="${KIND_PARAM}">
    <button type="button" data-v="" aria-pressed="true">${t('all')} (${items.length})</button>
    ${KINDS.filter((k) => count(k)).map((k) => html`<button type="button" data-v="${k}" aria-pressed="false">${t(`news.type.${k}`)} (${count(k)})</button>`)}
  </div>
  <div class="c-filterbar" role="group" aria-label="${t('news.filter.year')}" data-filterbar="news-list" data-key="year">
    <button type="button" data-v="" aria-pressed="true">${t('news.filter.allyears')}</button>
    ${years.map((y) => html`<button type="button" data-v="${y}" aria-pressed="false">${y}</button>`)}
  </div>
</div>
<p class="c-newsfeeds muted">${t('news.feeds')} <a href="${feed('all')}" type="application/rss+xml">${t('all')}</a> · ${KINDS.filter((k) => KIND_FEED[k]).map((k, i) => html`${i ? ' · ' : ''}<a href="${feed(k)}" type="application/rss+xml">${t(`news.type.${k}`)}</a>`)} · <a href="${ctx.url('/subscribe/')}">${t('news.feeds.more')}</a></p>
<p class="muted" data-filter-count="news-list" aria-live="polite"></p>
<ul class="c-newsfull" id="news-list">${items.map((n) => {
    const fb = isFallbackLink(ctx, n);
    return html`<li data-kind="${kindOf(n)}" data-year="${n.publishedAt.slice(0, 4)}"><time datetime="${n.publishedAt}">${fmtDate(n.publishedAt)}</time><div><p class="c-newsfull__t">${pill(t(`news.type.${kindOf(n)}`), kindOf(n) === 'clarification' ? 'warn' : kindOf(n) === 'letter' ? 'info' : 'neutral')} ${titleLink(ctx, n)}${n.letterNo ? html` <span class="muted">${t('news.letterNo', { n: n.letterNo })}</span>` : ''}</p>${(() => { const s = localText(ctx, n, 'summary'); return fb && s.zhOnly ? '' : html`<p class="muted">${langSpan(ctx, s)}</p>`; })()}</div></li>`;
  })}</ul>
${items.length ? '' : html`<p class="c-empty">${t('none')}</p>`}`;
}

function detail(ctx, n) {
  const { site, t, fmtDate, lang } = ctx;
  const kind = kindOf(n);
  // 第四十九輪：標題、摘要、本文各自依「頁面語言 → 英文 → 中文」取；沒有譯文的欄位保持中文並標 lang="zh-TW"（狀態寫 machine 但尚無譯文的新聞原本整頁中文卻掛著「機器翻譯」標記）
  const ti = pick(ctx, n, 'title');
  const su = pick(ctx, n, 'summary');
  const bo = pick(ctx, n, 'bodyMarkdown');
  const body = bo.text ?? n.bodyMarkdown;
  const att = localized(ctx, n).attachments ?? n.attachments;
  const diseases = (n.diseases ?? []).map((d) => ({ id: d, page: diseasePage(ctx, d), dm: site.diseaseMasterById.get(d) }));
  const decl = n.situationDeclaration;
  const sit = decl ? site.situation.items.find((i) => i.disease === decl.disease) : null;
  const dm = decl ? site.diseaseMasterById.get(decl.disease) : null;
  const langStatus = n.languages?.[lang]?.status;
  const notice = isNotice(n);
  const closed = notice && isClosed(site, n);
  return html`${breadcrumb(ctx, [notice ? { label: t('notices.title'), href: '/notices/' } : { label: t('nav.news'), href: '/news/' }, { label: ti.text }])}
<article class="c-article">
  <header class="c-pagehead"><div class="c-pagehead__main">
    <p class="c-article__meta">${pill(t(`news.type.${n.newsType === 'recruit' || n.newsType === 'procurement' ? n.newsType : kind}`), kind === 'letter' || notice ? 'info' : 'neutral')} <time datetime="${n.publishedAt}">${t('news.published')} ${fmtDate(n.publishedAt)}</time> · ${t('news.unit')}：${unitName(ctx, n.owner)}${n.letterNo ? ` · ${t('news.letterNo', { n: n.letterNo })}` : ''}</p>
    <h1${langAttr(ctx, ti)}>${ti.text}</h1>
    <p class="lead"${langAttr(ctx, su)}>${su.text}</p>
    ${scopeTags(ctx, n)}
    ${langStatus && lang !== 'zh-TW' ? html`<p>${translationBadge(ctx, langStatus === 'reviewed' ? 'reviewed' : 'machine')}</p>` : ''}
    ${closed && !n.gov?.annotations?.some((a) => a.kind === 'closed') ? alertBox('ended', html`<strong class="c-alert__t">${t('notice.closed.t')}</strong> ${t('notice.closed.msg', { date: fmtDate(n.deadlineAt) })}`, { role: 'status' }) : ''}
    ${alerts(ctx, n)}
    ${provenance(ctx, n)}
  </div></header>
  <div class="c-cols c-cols--2">
    <div class="c-cols__main">
      ${shownNote(ctx, bo)}<div class="c-prose"${langAttr(ctx, bo)}>${raw(md(body))}</div>
      ${att?.length ? html`<section class="c-block"><h2>${t('news.attach')}</h2><ul class="c-linklist">${att.map((a) => html`<li><a href="${/^https?:/.test(a.url) ? a.url : ctx.url(a.url)}" rel="noopener">${att === n.attachments ? zhText(ctx, a.label) : a.label} ↗</a> ${a.machineReadable ? pill(t('news.attach.mr'), 'ok') : ''}</li>`)}</ul></section>` : ''}
      ${feedback(ctx, { page: ctx.path })}
    </div>
    <aside class="c-cols__side">
      ${notice ? html`<section class="c-aside-card c-noticebox${closed ? ' c-noticebox--closed' : isClosingSoon(site, n) ? ' c-noticebox--soon' : ''}"><h2>${n.newsType === 'procurement' ? t('notice.box.proc') : n.newsType === 'recruit' ? t('notice.box.rec') : t('notice.box.other')}</h2>
        <dl class="c-deflist c-deflist--sm">
          <div><dt>${t('notice.deadline')}</dt><dd>${n.deadlineAt ? html`<time datetime="${n.deadlineAt}">${fmtDate(n.deadlineAt)}</time> ${deadlinePill(ctx, n)}` : t('notice.nodeadline')}</dd></div>
          ${n.refNo ? html`<div><dt>${t('notice.refNo')}</dt><dd>${n.refNo}</dd></div>` : ''}
          ${n.positions ? html`<div><dt>${t('notice.positions')}</dt><dd>${n.positions}</dd></div>` : ''}
          ${n.budgetNtd ? html`<div><dt>${t('notice.budget')}</dt><dd>NT$ ${Number(n.budgetNtd).toLocaleString('en-US')}</dd></div>` : ''}
        </dl>
        ${n.applyUrl && !closed ? html`<p><a class="c-btn c-btn--block" href="${n.applyUrl}" rel="noopener">${n.newsType === 'procurement' ? t('notice.bid') : t('notice.apply')} ↗</a></p>` : ''}
        ${n.applyUrl && closed ? html`<p class="muted">${extLink(ctx, n.applyUrl, t('notice.orig'))}</p>` : ''}
        <p><a href="${ctx.url('/notices/')}">${t('notices.title')} →</a></p></section>` : ''}
      ${decl ? html`<section class="c-aside-card c-decl"><h2>${t('news.decl')}</h2><p><b>${diseaseName(ctx, dm)}</b>：${n.i18n?.[ctx.lang]?.declText ?? zhText(ctx, decl.text)}</p>
        ${sit ? html`<p class="muted">${t('news.decl.now')} ${statusTag(ctx, sit)} · ${sitField(ctx, sit, 'metricLabel')} ${sitField(ctx, sit, 'metricValue')}</p>` : ''}
        <a href="${ctx.url('/situation/')}">${t('home.situation.more')} →</a></section>` : ''}
      ${diseases.length ? html`<section class="c-aside-card"><h2>${t('news.related')}</h2><ul class="c-linklist">${diseases.map((d) => html`<li>${d.page ? html`<a href="${hrefFor(ctx, d.page)}">${L(ctx, d.page, 'title')}</a>` : diseaseName(ctx, d.dm)}</li>`)}</ul></section>` : ''}
      ${pageData(ctx, n, { schema: 'NewsArticle', api: '/v1/news.json', mdPath: `${itemPath(n).replace(/\/$/, '')}.md` })}
    </aside>
  </div>
</article>`;
}

export function render(ctx, props = {}) { return props.item ? detail(ctx, props.item) : listPage(ctx); }

export function markdown(ctx, { item: n }) {
  const lines = [`# ${L(ctx, n, 'title')}`, '', `> 發布日：${n.publishedAt} · 承辦單位：${unitName(ctx, n.owner)} · 最後審閱：${n.reviewedAt} · 授權：${n.license} · ID：${n.id}${n.letterNo ? ` · 通函號：${n.letterNo}` : ''}`];
  for (const a of n.gov?.annotations ?? []) lines.push(`> ⚠ ${a.text}`);
  if (n.deadlineAt || n.refNo || n.applyUrl) lines.push(`> 截止日：${n.deadlineAt ?? '—'}${n.refNo ? ` · 字號：${n.refNo}` : ''}${n.positions ? ` · 名額：${n.positions}` : ''}${n.budgetNtd ? ` · 預算：NT$ ${n.budgetNtd}` : ''}${n.applyUrl ? ` · 報名／投標：${n.applyUrl}` : ''}`);
  if (n.gov?.closed || (n.deadlineAt && n.deadlineAt < ctx.site.today)) lines.push(`> 本公告已於 ${n.deadlineAt} 截止。`);
  lines.push('', L(ctx, n, 'bodyMarkdown') ?? n.bodyMarkdown ?? '');
  if (n.situationDeclaration) lines.push('', `## 疫情宣告`, '', `${n.situationDeclaration.disease}：${n.situationDeclaration.text}`);
  for (const a of n.attachments ?? []) lines.push('', `- 附件：[${a.label}](${a.url})`);
  return lines.join('\n') + '\n';
}

export function pages(site) {
  const out = [{ path: '/news/', lang: '*', props: {} }];
  for (const L_ of site.config.langs) for (const n of site.collections.news) if (n.status === 'published' && langAvailable(site, n, L_.code)) out.push({ path: `/news/${slugOf(n)}/`, lang: L_.code, props: { item: n }, md: true });
  return out;
}
void sectionHead;
