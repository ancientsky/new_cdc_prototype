// /report/：通報專區。法定傳染病通報時限表由主檔 master/diseases.json 自動推導（主檔改了表就改）；NIDRS 外部連結、流程、法規、表單。
import { html } from '../../../scripts/lib/render.mjs';
import { ldFor, pageHead, inlineAsk, hrefFor, L, publishedOf, diseaseName, diseasePage, extLink, proScope, askBox, nonVoiceLine } from './_partials.mjs';
import { resolveDoc } from './lab.mjs';

export const NIDRS_URL = 'https://nidrs.cdc.gov.tw/';
// 第一百輪（#229）：時限表逐列核對的官方依據。主檔（content/master/diseases.json）是本表與智慧問答、JSON-LD 的單一來源，
// 這裡只放「核對依據」給讀者點開對照；官方表改版時：先改主檔、再改這裡的版本日，tests/round100-report.test.mjs 會擋四個曾錯的列。
export const NOTIFY_TABLE_SOURCE = { url: 'https://www.cdc.gov.tw/File/Get/Kr81vvRsJv6TALQHoI9Bpg', revised: '2026-04-02' };
// 第一百輪（#223）：NIDRS 異常或診所沒有帳號時的備援路徑，全部取自疾管署 NIDRS 專區（2026-12 核對；原型草擬、待疫情中心確認）。
export const NIDRS_FALLBACK = {
  page: 'https://www.cdc.gov.tw/Category/MPage/g2B1VbUeuu_gEgdYmNiiKw',
  vpn: 'https://nidrsvpn.cdc.gov.tw/vpn_login',
  flow: 'https://www.cdc.gov.tw/File/Get/lfzrEyscZuRu_VJB9W3K8g',
  form: 'https://www.cdc.gov.tw/File/Get/1_ani4j3CHq7K31U5wcsQQ',
  itDuty: '02-2351-0982',
};
export function meta(ctx) { return { title: ctx.t('report.title'), description: ctx.t('report.lead'), jsonLd: ldFor(ctx, null, [{ label: ctx.t('report.title') }]), scripts: ['/assets/js/answer/inline.js'] }; }

/** 通報時限表：優先沿用治理引擎的 site.gov.notifyTable（由主檔算出，每列有 notifyLabel、path、labtestPath、caseDefinitionPath）；沒有時直接由主檔推導。 */
export function notifyTable(site) {
  const nt = site.gov?.notifyTable;
  const master = new Map(site.master.diseases.map((d) => [d.id, d]));
  if (Array.isArray(nt) && nt.length && nt[0]?.diseases) {
    return nt.map((g) => {
      const diseases = g.diseases.map((d) => ({ ...(master.get(d.id) ?? {}), ...d }));
      return { category: g.legalCategory ?? g.category, diseases, hours: [...new Set(diseases.map((d) => d.notifyWithinHours).filter((h) => h != null))].sort((a, b) => a - b) };
    });
  }
  const cats = new Map();
  for (const d of site.master.diseases) { if (!cats.has(d.legalCategory)) cats.set(d.legalCategory, []); cats.get(d.legalCategory).push(d); }
  return [...cats.entries()].sort((a, b) => a[0] - b[0]).map(([category, list]) => ({
    category,
    diseases: list.sort((a, b) => (a.zhuyin ?? a.name).localeCompare(b.zhuyin ?? b.name, 'zh-TW') || a.name.localeCompare(b.name, 'zh-TW')),
    hours: [...new Set(list.map((d) => d.notifyWithinHours).filter((h) => h != null))].sort((a, b) => a - b),
  }));
}

export function hoursText(ctx, h) {
  const { t } = ctx;
  if (h == null) return t('report.within.rule');
  if (h === 0) return t('report.within.imm');
  if (h % 168 === 0) return t('report.within.w', { n: h / 168 });
  return t('report.within.h', { n: h });
}

function steps(ctx) {
  const { t } = ctx;
  return html`<ol class="c-steps c-steps--compact">${[1, 2, 3, 4].map((n) => html`<li class="c-steps__item"><span class="c-steps__n" aria-hidden="true">${n}</span><div class="c-steps__body"><h3 class="c-steps__t"><span class="sr-only">${t('apply.step', { n })}：</span>${t(`report.flow.${n}.t`)}</h3><p>${t(`report.flow.${n}.d`)}</p></div></li>`)}</ol>`;
}

/** 第一百輪（#223）：NIDRS 無法使用、診所沒有帳號時怎麼辦。純 HTML（沒有 JS 也看得到），每一步連官方文件；不收任何病人資料 */
function fallback(ctx) {
  const { t } = ctx;
  const F = NIDRS_FALLBACK;
  return html`<section class="c-block c-nidrs-fallback" id="nidrs-fallback" aria-labelledby="rp-fb"><h2 id="rp-fb">${t('report.fb.t')}</h2>
  <ol class="c-linklist">
    <li><b>${t('report.fb.vpn.t')}</b> ${t('report.fb.vpn')} ${extLink(ctx, F.vpn, t('report.fb.vpn.link'))}</li>
    <li><b>${t('report.fb.down.t')}</b> ${t('report.fb.down', { tel: F.itDuty })}</li>
    <li><b>${t('report.fb.urgent.t')}</b> ${t('report.fb.urgent')} ${extLink(ctx, F.form, t('report.fb.form'))}</li>
  </ol>
  <p class="muted">${t('report.fb.public')}</p>
  <p class="muted">${t('report.fb.note')} ${extLink(ctx, F.flow, t('report.fb.flow'))} · ${extLink(ctx, F.page, t('report.fb.page'))}</p>
</section>`;
}

export function render(ctx) {
  const { site, t, url } = ctx;
  const table = notifyTable(site);
  const labByDisease = new Map();
  for (const lt of publishedOf(site, 'labtests')) { if (!labByDisease.has(lt.disease)) labByDisease.set(lt.disease, []); labByDisease.get(lt.disease).push(lt); }
  const notifServices = publishedOf(site, 'services').filter((s) => s.serviceType === 'notification');
  const total = table.reduce((n, g) => n + g.diseases.length, 0);
  return html`${pageHead(ctx, { trail: [{ label: t('report.title') }], h1: t('report.title'), lead: t('report.lead'), tags: proScope(ctx) })}
<section class="c-callout c-callout--hotline" aria-labelledby="rp-pub"><h2 id="rp-pub">${t('report.public.t')}</h2>
  <p>${t('report.public')} <a class="c-btn c-btn--sm c-callout__btn" href="tel:1922">1922</a></p>
  ${nonVoiceLine(ctx)}</section>

<div class="c-grid2">
  <section class="c-aside-card c-nidrs" aria-labelledby="rp-nidrs"><h2 id="rp-nidrs">${t('report.nidrs.t')}</h2>
    <p>${t('report.nidrs')}</p>
    <p><a class="c-btn" href="${NIDRS_URL}" rel="noopener" target="_blank">${t('report.nidrs.go')} ↗</a></p>
    <p class="muted">${t('report.nidrs.note')} <a href="#nidrs-fallback">${t('report.fb.t')} →</a></p></section>
  <section class="c-aside-card" aria-labelledby="rp-ask"><h2 id="rp-ask">${t('report.ask.t')}</h2>
    ${inlineAsk(ctx, { mode: 'pro', placeholder: t('report.ask.ph'), label: t('report.ask.t') })}
    <p class="muted">${t('report.ask.note')}</p></section>
</div>

${fallback(ctx)}

<section class="c-block" aria-labelledby="rp-flow"><h2 id="rp-flow">${t('report.flow.t')}</h2>${steps(ctx)}</section>

<section class="c-block" aria-labelledby="rp-table"><h2 id="rp-table">${t('report.table.t')}</h2>
  <p class="muted">${t('report.table.note', { n: total, date: site.today })}</p>
  <p class="c-alert c-alert--info" role="note" data-notify-source>${t('report.table.official', { date: ctx.fmtDate(NOTIFY_TABLE_SOURCE.revised) })} ${extLink(ctx, NOTIFY_TABLE_SOURCE.url, t('report.table.official.link'))}</p>
  <nav class="c-chips-wrap" aria-label="${t('report.table.t')}"><ul class="c-chips c-chips--wrap">${table.map((g) => html`<li><a class="c-chip" href="#category-${g.category}">${t('disease.cat', { n: g.category })} (${g.diseases.length})</a></li>`)}</ul></nav>
  ${table.map((g) => html`<section class="c-notifycat" id="category-${g.category}" aria-labelledby="h-category-${g.category}">
    <h3 id="h-category-${g.category}">${t('disease.cat', { n: g.category })} <span class="c-pill c-pill--info">${g.hours.length ? g.hours.map((h) => hoursText(ctx, h)).join(' / ') : t('report.within.rule')}</span></h3>
    <div class="c-tablewrap" role="region" tabindex="0" aria-label="${t('a11y.scrollTable')}"><table class="c-table c-notifytable"><caption class="sr-only">${t('disease.cat', { n: g.category })}</caption>
      <thead><tr><th scope="col">${t('report.col.name')}</th><th scope="col">${t('report.col.en')}</th><th scope="col">${t('report.col.within')}</th><th scope="col">${t('report.col.page')}</th><th scope="col">${t('report.col.casedef')}</th><th scope="col">${t('report.col.lab')}</th></tr></thead>
      <tbody>${g.diseases.map((d) => {
    const page = diseasePage(ctx, d.id);
    const cd = page?.professional?.caseDefinitionDoc ? resolveDoc(site, page.professional.caseDefinitionDoc) : null;
    const labs = labByDisease.get(d.id) ?? [];
    const legal = ctx.lang === 'zh-TW' ? d.legalName : (d.legalNameEn ?? null);
    return html`<tr id="n-${d.slug}"><th scope="row">${diseaseName(ctx, d)}${legal && legal !== diseaseName(ctx, d) ? html`<br><span class="muted c-notifytable__legal">${t('report.legal', { name: legal })}</span>` : ''}</th><td lang="en">${d.nameEn}</td><td>${hoursText(ctx, d.notifyWithinHours)}</td>
      <td>${page ? html`<a href="${hrefFor(ctx, page)}">${t('report.col.page')} →</a>` : html`<span class="muted">—</span>`}</td>
      <td>${cd?.doc ? html`<a href="${hrefFor(ctx, cd.doc)}">${cd.doc.version ?? cd.doc.title}</a>` : html`<span class="muted">—</span>`}</td>
      <td>${labs.length ? labs.map((lt) => html`<a href="${hrefFor(ctx, lt)}">${t('report.col.lab')} →</a> `) : html`<span class="muted">—</span>`}</td></tr>`;
  })}</tbody></table></div></section>`)}
  <p class="muted">${t('report.table.src')}</p>
</section>

<div class="c-grid2">
  <section class="c-block" aria-labelledby="rp-law"><h2 id="rp-law">${t('report.law.t')}</h2>
    <ul class="c-linklist"><li>${t('report.law.1')}</li><li>${t('report.law.2')}</li><li>${extLink(ctx, 'https://law.moj.gov.tw/', t('report.law.db'))}</li></ul></section>
  <section class="c-block" aria-labelledby="rp-forms"><h2 id="rp-forms">${t('report.forms.t')}</h2>
    <ul class="c-linklist">${notifServices.map((s) => html`<li><a href="${hrefFor(ctx, s)}">${L(ctx, s, 'title')}</a></li>`)}<li><a href="${url('/documents/')}">${t('report.forms.docs')}</a></li><li><a href="${url('/lab/')}">${t('lab.title')}</a></li></ul></section>
</div>
`;
}

export function pages() { return ['zh-TW', 'en'].map((lang) => ({ path: '/report/', lang, props: {} })); }
void askBox;
