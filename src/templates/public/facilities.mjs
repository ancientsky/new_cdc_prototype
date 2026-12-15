// 院所名單 /facilities/ 與 /facilities/<slug>/（第八十八輪，規格 FE-31、FE-36）。
// 原則：
//   - 表格在手機寬度改成一列一張卡（CSS），同時在每個 th／td 補 role（table/row/cell…）：改 display 會讓部分瀏覽器丟掉表格語意，明寫 role 才保得住。
//   - 沒有 JS 也能用：整份名單就是一張依縣市排序的表格；facilities.js 載入後才出現縣市／服務篩選（隱藏不符的列，不重畫表格）。
//   - 下載與上傳同一種 CSV（/facilities/<slug>.csv，scripts/lib/emit-api.mjs 產生）；「列印／存成 PDF」用瀏覽器列印＋列印樣式，
//     不在建置時產 PDF：名單一改 PDF 就得重產，而瀏覽器存 PDF 永遠是當下篩選的那一份，民眾通常只要自己縣市的幾家。
//   - 目前只有中文（院所名稱與地址沒有官方外文版）；pages() 不給 lang，外語頁的連結由 makeUrl 退回中文正本。
import { html, raw } from '../../../scripts/lib/render.mjs';
import { ldFor, pageHead, unitLink, alerts, provenance, pageData, feedback } from './_partials.mjs';
import { FACILITY_KINDS, countiesIn } from '../../client/facility-rules.js';

const listsOf = (site) => [...(site.collections.facilities ?? [])].filter((f) => f.status === 'published').sort((a, b) => a.title.localeCompare(b.title, 'zh-Hant'));

export function pages(site) {
  const lists = listsOf(site);
  return [{ path: '/facilities/', props: {} }, ...lists.map((f) => ({ path: `/facilities/${f.slug}/`, props: { id: f.id } }))];
}

export function meta(ctx, props = {}) {
  const item = props.id ? ctx.site.byId.get(props.id) : null;
  if (!item) return { title: '院所名單', description: '旅遊醫學門診、愛滋指定醫事機構、類流感特別門診等院所名單，可依縣市篩選、下載 CSV。', styles: ['/assets/styles/subscribe.css'], jsonLd: ldFor(ctx, null, [{ label: '院所名單' }]), pagefind: { type: 'page', audience: ['public'] } };
  return {
    title: item.title, description: item.summary, item, scripts: ['/assets/js/facilities.js'], styles: ['/assets/styles/subscribe.css'],
    jsonLd: ldFor(ctx, item, [{ label: '院所名單', href: '/facilities/' }, { label: item.title }]), pagefind: { type: 'page', audience: item.audience },
  };
}

function indexPage(ctx) {
  const { site, url, fmtDate } = ctx;
  const lists = listsOf(site);
  return html`${pageHead(ctx, { trail: [{ label: '院所名單' }], h1: '院所名單', lead: '各類合約、指定與服務院所。每份名單都可依縣市篩選、下載 CSV，並標明權責單位與資料日。' })}
<ul class="c-faclist">${lists.map((f) => html`<li class="c-card"><h2 class="c-card__t"><a href="${url(`/facilities/${f.slug}/`)}">${f.title}</a></h2>
  <p>${f.summary}</p>
  <p class="muted">${FACILITY_KINDS[f.kind] ?? f.kind} · ${f.rows.length} 家 · 資料日 <time datetime="${f.dataDate}">${fmtDate(f.dataDate)}</time> · ${unitLink(ctx, f.owner)}${f.verification?.status === 'pending' ? html` · <span class="c-pill c-pill--warn">待權責單位核對</span>` : ''}</p></li>`)}</ul>
${lists.length ? '' : html`<p class="muted">目前沒有上架的院所名單。</p>`}`;
}

export function render(ctx, props = {}) {
  const item = props.id ? ctx.site.byId.get(props.id) : null;
  if (!item) return indexPage(ctx);
  const { site, url, fmtDate } = ctx;
  const counties = countiesIn(item.rows, site.counties ?? []);
  const order = new Map((site.counties ?? []).map((c, i) => [c.name, i]));
  const rows = [...item.rows].sort((a, b) => (order.get(a.county) ?? 99) - (order.get(b.county) ?? 99));
  const svc = Object.entries(item.services ?? {});
  const csvHref = url(`/facilities/${item.slug}.csv`, { noLang: true });
  const svcCount = (k) => item.rows.filter((r) => (r.services ?? []).includes(k)).length;
  return html`${pageHead(ctx, { trail: [{ label: '院所名單', href: '/facilities/' }, { label: item.title }], h1: item.title, lead: item.summary })}
${alerts(ctx, item)}
${provenance(ctx, item)}
<p class="muted">資料日 <time datetime="${item.dataDate}">${fmtDate(item.dataDate)}</time> · 共 ${item.rows.length} 家${item.sourceUrl ? html` · <a href="${item.sourceUrl}" rel="noopener">名單來源 ↗</a>` : ''}</p>
${item.contactNote ? html`<p class="c-alert c-alert--info" role="note">${item.contactNote}</p>` : ''}
<form class="c-facfilter" data-fac-filter hidden aria-label="篩選院所">
  <div class="c-field c-facfilter__q"><label for="fac-q">找院所</label><input class="c-input" id="fac-q" name="q" type="search" autocomplete="off" placeholder="醫院名稱、地址或科別" aria-describedby="fac-q-h"><span class="c-field__hint" id="fac-q-h">輸入一部分就好，例：慈濟、中山路。</span></div>
  <div class="c-field"><label for="fac-county">縣市</label>
    <select class="c-input" id="fac-county" name="county"><option value="">全部縣市（${item.rows.length} 家）</option>${counties.map((c) => html`<option value="${c.name}">${c.name}（${item.rows.filter((r) => r.county === c.name).length} 家）</option>`)}</select></div>
  ${svc.length ? html`<fieldset class="c-field"><legend>服務</legend>${svc.map(([k, label]) => html`<label class="c-checkrow"><input type="checkbox" name="service" value="${k}"><span>${label}（${svcCount(k)} 家）</span></label>`)}</fieldset>` : ''}
  <p class="c-facfilter__count" role="status" aria-live="polite" data-fac-live></p>
  <p class="c-facfilter__mine muted" data-fac-mine hidden></p>
</form>
<p class="c-linkrow c-facactions"><a class="c-btn c-btn--sm c-btn--ghost" href="${csvHref}" download>下載 CSV（Excel 可開）</a> <button type="button" class="c-btn c-btn--sm c-btn--ghost" data-fac-print hidden>列印／存成 PDF</button>
  <a class="c-btn c-btn--sm c-btn--ghost" href="${url(`/v1/facilities/${item.slug}.json`, { noLang: true })}">JSON</a></p>
<div class="c-tablewrap c-facwrap" role="region" tabindex="0" aria-label="${item.title}（表格）"><table class="c-table c-factable" data-fac-table role="table">
  <caption class="sr-only">${item.title}，共 ${item.rows.length} 家，依縣市排序</caption>
  <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">縣市</th><th scope="col" role="columnheader">院所名稱</th><th scope="col" role="columnheader">科別</th><th scope="col" role="columnheader">電話</th><th scope="col" role="columnheader">地址</th>${svc.map(([, label]) => html`<th scope="col" role="columnheader">${label}</th>`)}</tr></thead>
  <tbody role="rowgroup">${rows.map((r) => html`<tr role="row" data-county="${r.county}" data-services="${(r.services ?? []).join(' ')}" data-q="${[r.name, r.address, r.department ?? '', r.district ?? ''].join(' ')}">
    <td role="cell" class="c-factable__county" data-label="縣市">${r.county}</td><th scope="row" role="rowheader" class="c-factable__name">${r.name}</th><td role="cell" data-label="科別">${r.department ?? ''}</td>
    <td role="cell" data-label="電話"><a href="tel:${String(r.phone).split(/\s*[#、,]/)[0].replace(/[^\d+]/g, '')}">${r.phone}</a></td><td role="cell" data-label="地址">${r.address}</td>
    ${svc.map(([k, label]) => ((r.services ?? []).includes(k) ? html`<td role="cell" class="c-factable__svc" data-label="${label}"><span class="c-pill c-pill--ok">${label}</span></td>` : html`<td role="cell" class="c-factable__none" data-label="${label}"><span class="sr-only">無</span></td>`))}</tr>`)}</tbody>
</table></div>
<p class="muted" data-fac-empty hidden>這個條件下沒有院所。</p>
${feedback(ctx, { page: ctx.path })}
${pageData(ctx, item, { api: `/v1/facilities/${item.slug}.json`, editPath: '/admin/facilities/', extra: raw(`<li>CSV：<a href="${csvHref}"><code>${item.slug}.csv</code></a></li>`) })}`;
}
