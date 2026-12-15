// 定期報告與公開揭露 /reports/ 與 /reports/<slug>/（第八十九輪，規格 FE-35、FE-37、MIG-09）。
// 版面依 Yulun 2026-12-15「方便、美觀、吸引人，同時注意無障礙」：
//   - 一進頁面先看到「最新一期」大卡片與下載鈕：九成的人只要最新一期，不必在幾百個連結裡找。
//   - 「找某一天的報告」：輸入日期就跳出涵蓋那天的那一期（週報有 900 多期，用日期找比捲動快）；沒有 JS 時這格不出現，下方完整清單照樣可用。
//   - 每週出刊的系列用「週格子」排（一年一格一週），一眼看出哪幾週有出刊、哪幾週暫停；其他頻率用清單。
//     每個格子是一個連結，可見文字只有「第 48 週」，但螢幕閱讀器念完整名稱（系列＋期別＋期間＋檔案格式），不靠格子位置猜意思。
//   - 年份跳轉列 + 舊年份收在 <details>：清單不會長到捲不完，鍵盤使用者用 Tab 也不必經過幾百個連結。
//   - 檔案目前仍放在現行官網（/File/Get/…），搬遷時改存新站檔案庫；連結都在同一個分頁開，不另開視窗（無障礙規範不鼓勵無預警開新視窗）。
import { html, raw } from '../../../scripts/lib/render.mjs';
import { ldFor, pageHead, unitLink, alerts, provenance, pageData, feedback } from './_partials.mjs';
import { REPORT_KINDS, REPORT_KIND_NOTES, FREQUENCIES, SERIES_STATES, latestIssue, issuesByYear, periodText, shortPeriod, nextExpected } from '../../client/report-rules.js';

const KIND_ORDER = ['periodic-report', 'disclosure'];
const seriesOf = (site) => [...(site.collections.reports ?? [])].filter((r) => r.status === 'published').sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.title.localeCompare(b.title, 'zh-Hant'));
const FILE_LABEL = { pdf: 'PDF', xlsx: 'Excel', ods: 'ODS', docx: 'Word', odt: 'ODT', csv: 'CSV', html: '網頁' };
const fileLabel = (i) => FILE_LABEL[i.fileType ?? 'pdf'] ?? 'PDF';
const OPEN_YEARS = 2; // 最近兩個年份直接展開，其餘收合

export function pages(site) {
  return [{ path: '/reports/', props: {} }, ...seriesOf(site).map((r) => ({ path: `/reports/${r.slug}/`, props: { id: r.id } }))];
}

export function meta(ctx, props = {}) {
  const item = props.id ? ctx.site.byId.get(props.id) : null;
  if (!item) return { title: '定期報告與公開揭露', description: '腸病毒疫情週報、疫情監測速訊等定期報告，以及捐款徵信、基金出國計畫執行情形等公開揭露資料，依期別整理、可訂閱 RSS。', styles: ['/assets/styles/subscribe.css'], jsonLd: ldFor(ctx, null, [{ label: '定期報告與公開揭露' }]), pagefind: { type: 'page', audience: ['public', 'professional'] } };
  return {
    title: item.title, description: item.summary, item, scripts: ['/assets/js/reports.js'], styles: ['/assets/styles/subscribe.css'],
    jsonLd: ldFor(ctx, item, [{ label: '定期報告與公開揭露', href: '/reports/' }, { label: item.title }]), pagefind: { type: 'page', audience: item.audience },
  };
}

function statePill(r) {
  const s = r.seriesState ?? 'active';
  return html`<span class="c-pill c-pill--${s === 'active' ? 'ok' : s === 'paused' ? 'warn' : 'neutral'}">${SERIES_STATES[s]}</span>`;
}

function indexPage(ctx) {
  const { site, url, fmtDate } = ctx;
  const all = seriesOf(site);
  return html`${pageHead(ctx, { trail: [{ label: '定期報告與公開揭露' }], h1: '定期報告與公開揭露', lead: '固定出刊的監測報告與依規定主動公開的徵信資料，依期別整理。每個系列都能下載最新一期、用日期找舊的一期，並訂閱 RSS。' })}
<nav class="c-rep-jump" aria-label="跳到分類"><ul class="c-linkrow">${KIND_ORDER.map((k) => html`<li><a class="c-btn c-btn--sm c-btn--ghost" href="#kind-${k}">${REPORT_KINDS[k]}（${all.filter((r) => r.kind === k).length}）</a></li>`)}</ul></nav>
${KIND_ORDER.map((k) => {
    const list = all.filter((r) => r.kind === k);
    if (!list.length) return '';
    return html`<section class="c-rep-kind" aria-labelledby="kind-${k}"><h2 id="kind-${k}">${REPORT_KINDS[k]}</h2><p class="muted">${REPORT_KIND_NOTES[k]}${k === 'disclosure' ? html` 其他依法主動公開的項目見<a href="${url('/policy/foia/')}">政府資訊公開</a>。` : ''}</p>
<ul class="c-rep-cards">${list.map((r) => {
      const last = latestIssue(r);
      const years = issuesByYear(r.issues);
      return html`<li class="c-card c-rep-card"><h3 class="c-card__t"><a href="${url(`/reports/${r.slug}/`)}">${r.title}</a></h3>
  <p class="c-rep-card__meta">${statePill(r)} <span>${FREQUENCIES[r.frequency] ?? r.frequency}</span> · <span>${r.issues.length} 期</span>${years.length > 1 ? html` · <span>${years.at(-1).year}–${years[0].year}</span>` : ''}</p>
  <p>${r.summary}</p>
  ${last ? html`<p class="c-rep-card__last"><span class="muted">最新一期</span> <a href="${last.fileUrl}">${last.label}${last.periodStart ? html`<span class="sr-only">（${periodText(last)}）</span>` : ''}<span class="c-rep-ft">${fileLabel(last)}</span></a></p>` : ''}
  <p class="muted">${unitLink(ctx, r.owner)}${r.verification?.status === 'pending' ? html` · <span class="c-pill c-pill--warn">待權責單位核對</span>` : ''} · 審閱 <time datetime="${r.reviewedAt}">${fmtDate(r.reviewedAt)}</time></p></li>`;
    })}</ul></section>`;
  })}
${all.length ? '' : html`<p class="muted">目前沒有上架的系列。</p>`}`;
}

/** 一期的完整無障礙名稱（螢幕閱讀器念這個；可見文字可以很短） */
const fullName = (r, i) => `${r.title} ${i.label}${i.periodStart ? `（${periodText(i)}）` : ''}，${fileLabel(i)}`;

function weekGrid(r, year, issues) {
  const sorted = [...issues].sort((a, b) => (a.week ?? 0) - (b.week ?? 0));
  // 第一期到最後一期之間沒出刊的週補一個灰色格子（不是連結）：一眼看出哪幾週沒有報告，不必自己數
  const have = new Set(sorted.map((i) => i.week));
  const weeks = sorted.length && sorted.every((i) => i.week) ? Array.from({ length: sorted.at(-1).week - sorted[0].week + 1 }, (_, n) => sorted[0].week + n) : null;
  const cells = weeks ? weeks.map((w) => (have.has(w) ? sorted.find((i) => i.week === w) : { gap: w })) : sorted;
  // 可見文字（第 N 週、日期）就在連結名稱裡，前後用 sr-only 補系列名與格式：符合 WCAG 2.5.3（可見標籤包含在無障礙名稱中）
  return html`<ol class="c-rep-weeks" aria-label="${year} 年各週（${issues.length} 期${weeks && weeks.length > issues.length ? `，${weeks.length - issues.length} 週未出刊` : ''}）">${cells.map((i) => (i.gap ? html`<li><span class="c-rep-week c-rep-week--gap"><span class="c-rep-week__n">第 ${i.gap} 週</span> <span class="c-rep-week__d">未出刊</span></span></li>` : html`<li><a class="c-rep-week${i.note ? ' c-rep-week--note' : ''}" href="${i.fileUrl}" data-s="${i.periodStart ?? ''}" data-e="${i.periodEnd ?? ''}" data-l="${i.label}"><span class="sr-only">${r.title} ${year} 年</span><span class="c-rep-week__n">第 ${i.week ?? '?'} 週</span> <span class="c-rep-week__d">${shortPeriod(i)}</span><span class="sr-only">，${fileLabel(i)}${i.periodComputed ? '，期間為推算' : ''}${i.note ? `。附註：${i.note}` : ''}</span></a></li>`))}</ol>`;
}

function issueList(r, issues) {
  return html`<ul class="c-rep-list">${issues.map((i) => html`<li><a href="${i.fileUrl}" data-s="${i.periodStart ?? ''}" data-e="${i.periodEnd ?? ''}" data-l="${i.label}">${i.label}<span class="c-rep-ft">${fileLabel(i)}</span></a>${i.periodStart ? html` <span class="muted">${periodText(i)}</span>` : ''}${i.note ? html` <span class="muted">（${i.note}）</span>` : ''}</li>`)}</ul>`;
}

export function render(ctx, props = {}) {
  const item = props.id ? ctx.site.byId.get(props.id) : null;
  if (!item) return indexPage(ctx);
  const { url, fmtDate } = ctx;
  const r = item;
  const last = latestIssue(r);
  const years = issuesByYear(r.issues);
  const next = nextExpected(r);
  const weekly = r.frequency === 'weekly';
  const feed = url(`/feeds/reports/${r.slug}.xml`, { noLang: true });
  const anyComputed = r.issues.some((i) => i.periodComputed);
  const datable = r.issues.some((i) => i.periodStart && i.periodEnd);
  return html`${pageHead(ctx, { trail: [{ label: '定期報告與公開揭露', href: '/reports/' }, { label: r.title }], h1: r.title, lead: r.summary })}
${alerts(ctx, r)}
${provenance(ctx, r)}
<p class="c-rep-card__meta">${statePill(r)} <span>${REPORT_KINDS[r.kind]}</span> · <span>${FREQUENCIES[r.frequency] ?? r.frequency}出刊</span> · <span>共 ${r.issues.length} 期</span> · ${unitLink(ctx, r.owner)}</p>
${(r.seriesState ?? 'active') !== 'active' && r.stateNote ? html`<p class="c-alert c-alert--${r.seriesState === 'paused' ? 'warn' : 'info'}" role="note"><strong>${SERIES_STATES[r.seriesState]}：</strong>${r.stateNote}</p>` : ''}
${last ? html`<section class="c-rep-latest" aria-labelledby="rep-latest-h">
  <h2 id="rep-latest-h" class="c-rep-latest__k">最新一期</h2>
  <p class="c-rep-latest__t">${last.label}</p>
  ${last.periodStart ? html`<p class="c-rep-latest__p">涵蓋 <time datetime="${last.periodStart}">${periodText(last)}</time>${last.periodComputed ? html` <span class="muted">（期間依疫情週推算）</span>` : ''}</p>` : ''}
  ${last.note ? html`<p class="c-rep-latest__note">${last.note}</p>` : ''}
  <p><a class="c-btn" href="${last.fileUrl}">下載最新一期<span class="sr-only">：${fullName(r, last)}</span><span aria-hidden="true">（${fileLabel(last)}）</span></a></p>
  ${next ? html`<p class="muted c-rep-latest__next">下一期預計涵蓋 ${periodText(next)}，出刊後會出現在這裡與 <a href="${feed}">RSS</a>。</p>` : ''}
</section>` : ''}
${datable ? html`<form class="c-rep-find" data-rep-find hidden aria-labelledby="rep-find-h">
  <h2 id="rep-find-h" class="c-rep-find__h">找某一天的報告</h2>
  <div class="c-rep-find__row"><div class="c-field"><label for="rep-date">日期</label><input class="c-input" type="date" id="rep-date" name="d" min="${years.at(-1).issues.at(-1).periodStart ?? ''}" max="${last?.periodEnd ?? ''}" aria-describedby="rep-date-h"><span class="c-field__hint" id="rep-date-h">選一天，就會找到涵蓋那天的那一期。</span></div>
  <button type="submit" class="c-btn c-btn--ghost">找這一期</button></div>
  <p class="c-rep-find__out" data-rep-out role="status" aria-live="polite"></p>
</form>` : ''}
<nav class="c-rep-years" aria-label="依年份跳轉"><h2 class="sr-only">各年份</h2><ul>${years.map((y) => html`<li><a href="#y${y.year}">${y.year}<span class="sr-only"> 年，${y.issues.length} 期</span></a></li>`)}</ul></nav>
${years.map((y, n) => {
    const body = weekly ? weekGrid(r, y.year, y.issues) : issueList(r, y.issues);
    const head = html`${y.year} 年<span class="c-rep-yearcount">${y.issues.length} 期</span>`;
    return n < OPEN_YEARS
      ? html`<section class="c-rep-year" id="y${y.year}" aria-labelledby="y${y.year}-h"><h2 id="y${y.year}-h" class="c-rep-year__h">${head}</h2>${body}</section>`
      : html`<details class="c-rep-year" id="y${y.year}" data-rep-year><summary class="c-rep-year__sum"><h2 class="c-rep-year__h2">${head}</h2></summary>${body}</details>`;
  })}
${anyComputed ? html`<p class="muted">標示「期間為推算」的期別：舊站檔名只寫週次，期間依疫情週（週日到週六，第 1 週含 1 月 4 日）推算，待權責單位核對。</p>` : ''}
<p class="c-linkrow"><a class="c-btn c-btn--sm c-btn--ghost" href="${feed}" type="application/rss+xml">訂閱 RSS</a> <a class="c-btn c-btn--sm c-btn--ghost" href="${url(`/v1/reports/${r.slug}.json`, { noLang: true })}">全部期別 JSON</a>${r.sourceUrl ? html` <a class="c-btn c-btn--sm c-btn--ghost" href="${r.sourceUrl}" rel="noopener">現行官網原頁 ↗</a>` : ''}</p>
<p class="muted">審閱 <time datetime="${r.reviewedAt}">${fmtDate(r.reviewedAt)}</time>。檔案目前仍由現行官網提供，網站搬遷時改存新站檔案庫，連結會一併更新。</p>
${feedback(ctx, { page: ctx.path })}
${pageData(ctx, r, { api: `/v1/reports/${r.slug}.json`, editPath: '/admin/periodic-reports/', extra: raw(`<li>RSS：<a href="${feed}"><code>/feeds/reports/${r.slug}.xml</code></a></li>`) })}`;
}
