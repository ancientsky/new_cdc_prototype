// 六任務入口頁：依內容 tasks 欄位聚合。
import { html } from '../../../scripts/lib/render.mjs';
import { config } from '../../../site.config.mjs';
import { ldFor, pageHead, sectionHead, askBox, sitCard, L, byDateDesc, verdictPill, pill, feedback, dated, unitName, titleLink } from './_partials.mjs';
import { quickLookup, adaptiveChanges, changeTiles, travelStyles } from './travel.mjs';

export function meta(ctx, { task }) {
  return { title: ctx.t(`task.${task.key}.label`), description: ctx.t(`task.${task.key}.sub`).replaceAll(' · ', '、'), jsonLd: ldFor(ctx, null, [{ label: ctx.t(`task.${task.key}.label`) }]) };
}

// 第四十輪（#73）：標題語言規則統一走 titleLink（本語言 → 英文 → 「僅有中文」標記）
const linkItem = (ctx, it, field = 'title') => html`<li>${titleLink(ctx, it, { field })}${it.reviewedAt ? html` <span class="muted">${ctx.t('prov.reviewed')} ${ctx.fmtDate(it.reviewedAt)}</span>` : ''}</li>`;

export function render(ctx, { task }) {
  const { site, t, url } = ctx;
  const k = task.key;
  const has = (i) => i.status === 'published' && i.tasks?.includes(k);
  const diseases = site.collections.diseases.filter(has);
  const faqs = site.collections.faq.filter(has);
  const vaccines = site.collections.vaccines.filter(has);
  const news = site.collections.news.filter(has).sort(byDateDesc).slice(0, 6);
  const clars = site.collections.clarifications.filter(has).sort(byDateDesc);
  const datasets = site.collections.datasets.filter(has);
  const docs = site.collections.documents.filter((d) => d.isCurrent && has(d));
  const blocks = [];
  const sec = (id, title, list, render_) => (list.length ? html`<section class="c-taskblock" aria-labelledby="tb-${id}"><h2 id="tb-${id}">${title} <span class="muted">(${list.length})</span></h2><ul class="c-linklist">${list.map(render_)}</ul></section>` : '');
  blocks.push(sec('dis', t('nav.diseases'), diseases, (d) => linkItem(ctx, d)));
  blocks.push(sec('vac', t('nav.vaccines'), vaccines, (d) => linkItem(ctx, d)));
  blocks.push(sec('faq', t('nav.faq'), faqs, (f) => linkItem(ctx, f, f.question ? 'question' : 'title')));
  blocks.push(sec('doc', t('nav.documents'), docs, (d) => linkItem(ctx, d)));
  blocks.push(sec('clar', t('nav.factcheck'), clars, (c) => html`<li>${verdictPill(ctx, c.verdict, { outdated: c.gov?.stale?.length > 0 })} ${titleLink(ctx, c)}</li>`));
  blocks.push(sec('data', t('nav.data'), datasets, (d) => html`<li><a href="${url('/data/')}#${d.id}">${L(ctx, d, 'title')}</a> <span class="muted">${t('data.col.updated')} ${d.lastUpdated ? ctx.fmtDate(d.lastUpdated) : '—'}</span></li>`));
  blocks.push(news.length ? html`<section class="c-taskblock" aria-labelledby="tb-news"><h2 id="tb-news">${t('nav.news')}</h2><ul class="c-newslist">${news.map((n) => dated(ctx, n))}</ul></section>` : '');

  let hero = '';
  if (k === 'situation') {
    hero = html`<section aria-labelledby="ts-h">${sectionHead(ctx, { id: 'ts-h', title: t('home.situation'), more: `${t('home.situation.more')} →`, moreHref: url('/situation/'), note: t('home.situation.note', { date: ctx.fmtDate(site.situation.publishedAt), source: site.situation.source }) })}<div class="c-sit-scroll"><div class="c-sit-grid">${site.situation.items.map((it) => sitCard(ctx, it))}</div></div></section>`;
  } else if (k === 'travel') {
    const cd = adaptiveChanges(site, ctx.today);
    hero = html`${travelStyles}<div class="tv"><section aria-labelledby="tt-h">${sectionHead(ctx, { id: 'tt-h', title: t('travel.lookup.t'), more: `${t('travel.task.go')} →`, moreHref: url('/travel/') })}
      <p class="tv-lookup__sub">${t('travel.lookup.sub')}</p>
      ${quickLookup(ctx)}</section>
      <section aria-labelledby="tt-ch-h">${sectionHead(ctx, { id: 'tt-ch-h', title: t('travel.chg.t', { days: cd?.days ?? 30 }), more: `${t('nav.travel')} →`, moreHref: url('/travel/') })}
      ${cd ? changeTiles(ctx, cd.counts) : html`<p class="muted">${t('travel.chg.none')}</p>`}</section></div>`;
  } else if (k === 'vaccines') {
    hero = html`<section class="vxs-entry" aria-labelledby="tv-map"><div><h2 id="tv-map">${t('vxs.entry.t')}</h2><p>${t('vxs.entry.d')}</p></div><a class="c-btn" href="${url('/vaccines/schedule/')}">${t('vxs.entry.cta')} →</a></section>`;
  } else if (k === 'symptoms') {
    // 第九十八輪（#201）：首頁頭號任務「症狀對照／該不該就醫」以前只有疾病清單，沒有跨疾病的就醫判斷。
    // 指引頁目前只有中文：外語頁不放入口（避免連到不存在的語言版本），等權責單位決定是否翻譯
    const guide = site.byId.get('page.symptom-care-guide');
    if (guide?.status === 'published' && ctx.lang === 'zh-TW') hero = html`<section class="vxs-entry" aria-labelledby="tsy-h"><div><h2 id="tsy-h">${L(ctx, guide, 'title')}</h2><p>${L(ctx, guide, 'summary')}</p></div><a class="c-btn" href="${url('/tasks/symptoms/when-to-see-doctor/')}">${t('symptoms.guide.cta')} →</a></section>`;
  } else if (k === 'rumor') {
    hero = html`<section><a class="c-btn" href="${url('/factcheck/')}">${t('factcheck.submit')} →</a></section>`;
  } else if (k === 'data') {
    hero = html`<section><a class="c-btn" href="${url('/data/')}">${t('nav.data')} →</a></section>`;
  }
  return html`${pageHead(ctx, { trail: [{ label: t(`task.${k}.label`) }], h1: t(`task.${k}.label`), lead: t(`task.${k}.sub`).replaceAll(' · ', ' · ') })}
<section class="c-ask-inline" aria-label="${t('home.h1')}">${askBox(ctx, { id: 'tk', size: 'md', task: k, placeholder: t(`task.${k}.ph`) })}</section>
${hero}
<div class="c-taskgrid">${blocks}</div>
${feedback(ctx, { page: ctx.path })}`;
}

export function pages(site) {
  return (site.config.tasks ?? config.tasks).map((task) => ({ path: `/tasks/${task.key}/`, lang: '*', props: { task } }));
}
void unitName; void pill;
