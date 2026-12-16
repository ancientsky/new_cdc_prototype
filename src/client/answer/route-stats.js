// 答案引擎分支：統計問答（資料集 series 的加總／最高／最低／平均；/data/ 的統計問答與答案頁 stats 意圖）。
// 第四十九輪自 core.js 原封不動搬出，改成「問到這類問題才 import()」，大多數問題（症狀、疫苗、出國、態勢…）不必下載這段程式；
// 為什麼這樣拆、拆了什麼、沒拆什麼，見 docs/ask-search-llm.md §14。
// 由 core.js createEngine 內的 route('stats') 建立：ctx 是同一個引擎閉包裡的狀態與共用函式（不是另一份引擎）。
//
// 第一百輪（ChatGPT Dot #237／#240／#241，ARCHITECTURE 101.1，docs/ask-search-llm.md §25）：
//   - 期間：明確年份對任何粒度都過濾（2025 年的週資料只回 2025 年的週）；問的期間比資料粒度細（年資料問「近 3 個月」）⇒ 不以別的期間替代，
//     回「這份資料只有年資料」並附來源。比資料粒度粗（週資料問「近 3 個月」）才換算，並註明換算。篩完沒有資料 ⇒ 「該期間無資料」，不退回最近 10 期。
//   - 率／占比不可加總：series.measure＝rate（或單位是 %、‰、率）時，「合計／平均」只在每一期都有分子分母（num／den）時算合併率；否則不算、列各期並說明。
//   - 數字旁標「示意／逾期／日期不明」：建置時（emit-api forAnswerDataset）帶 illustrative 與 expectedBy，這裡以引擎 today 判斷逾期；
//     標示寫進第一句（複製、分享、模型改寫都帶得到），畫面上數字磚與圖表旁另有標籤。
//   - 下載：只有建置時驗證過是檔案的網址（downloads[]）才標 CSV／JSON 下載；介紹頁標「資料集介紹頁」。
//   畫面（statsView）也放在這個分支：只有統計答案用得到，不必讓每一題都下載（render.js 的 statsBlock 只是轉呼叫）。
import { ownerNameOf } from './lexicon.js';
import { tokenize } from './text.js';

const ORDER = { day: 0, week: 1, month: 2, year: 3 };
/** 一個「問的單位」等於幾個「資料粒度」（只在問的單位比粒度粗時用） */
const PER = { year: { month: 12, week: 52, day: 365 }, month: { week: 52 / 12, day: 30 }, week: { day: 7 } };
const UNIT_ZH = { year: '年', month: '月', week: '週', day: '日' };
const RATE_RE = /%|‰|率|每十萬|per ?100|rate/i;
/** 率／占比：不能加總（#240） */
export const isRate = (se) => (se.measure ? se.measure === 'rate' : RATE_RE.test(`${se.unit ?? ''} ${se.label ?? ''}`));
/** 合併率：每一期都有分子分母才算；倍率以第一期 v／(num／den) 反推（% ⇒ 100），算不出就不算 */
export function pooledRate(pts) {
  if (!pts.length || !pts.every((p) => Number(p.num) >= 0 && Number(p.den) > 0)) return null;
  const k = Math.round(Number(pts[0].v) / (Number(pts[0].num) / Number(pts[0].den)));
  if (!(k > 0)) return null;
  const n = pts.reduce((s, p) => s + Number(p.num), 0); const d = pts.reduce((s, p) => s + Number(p.den), 0);
  return Math.round((n / d) * k * 10) / 10;
}
/** 資料品質旗標（#241）：示意、逾期（today 晚於 expectedBy）、日期不明（沒有 lastUpdated） */
export function qualityOf(ds, se, today) {
  const q = {};
  if (se.illustrative ?? /示意/.test(se.note ?? '')) q.illustrative = true;
  if (!ds.lastUpdated) q.dateUnknown = true;
  else if (ds.expectedBy && today && today > ds.expectedBy) { q.stale = true; q.expectedBy = ds.expectedBy; }
  return q;
}
const QTEXT = {
  'zh-TW': { illustrative: '示意數字（非正式統計）', stale: (e) => `資料逾期（應於 ${e} 前更新）`, dateUnknown: '資料日期不明' },
  en: { illustrative: 'Illustrative figures (not official statistics)', stale: (e) => `Data overdue (update expected by ${e})`, dateUnknown: 'Data date unknown' },
};
export function qualityLabels(q, lang) {
  const T = QTEXT[lang] ?? QTEXT.en;
  return [q.illustrative && T.illustrative, q.stale && T.stale(q.expectedBy), q.dateUnknown && T.dateUnknown].filter(Boolean);
}

export default function createStatsRoute(ctx) {
  const { datasets, diseaseById, units } = ctx;
  const today = () => ctx.todayRt?.();

  // ── 統計 ──
  const GRAN = { year: /(年|歷年|每年|year|năm)/i, week: /(週|周|星期|week|tuần)/i, month: /(月|month|tháng)/i, day: /(日|天|每日|day|ngày)/i };
  function seriesList(ds) { const s = ds.series; if (!s) return []; return (Array.isArray(s) ? s : [s]).map((x, i) => ({ ...x, _i: i })); }
  function matchSeries(q, entities) {
    const dIds = entities.diseases.map((d) => d.id);
    const qb = new Set(tokenize(q, { query: true }));
    let best = null;
    for (const ds of datasets) for (const se of seriesList(ds)) {
      let s = 0;
      const dsDiseases = ds.diseases ?? [];
      if (dIds.length) {
        if (dsDiseases.some((d) => dIds.includes(d)) || dIds.some((id) => (ds.title ?? '').includes(diseaseById.get(id)?.name ?? '@@'))) s += 5; else continue;
      }
      for (const t of tokenize(`${se.label ?? ''} ${ds.title ?? ''}`)) if (qb.has(t)) s += 1;
      const g = Object.entries(GRAN).find(([, re]) => re.test(q))?.[0];
      if (g && se.granularity === g) s += 2;
      if (/本土/.test(q) && /本土/.test(se.label ?? '')) s += 2;
      if (/境外/.test(q) && /境外/.test(se.label ?? '')) s += 2;
      if (/本土/.test(q) && /境外/.test(se.label ?? '')) s -= 3;
      if (/境外/.test(q) && /本土/.test(se.label ?? '')) s -= 3;
      if (!best || s > best.s) best = { ds, se, s };
    }
    return best && best.s >= 3 ? best : null;
  }
  function statsAnswer(q, entities, range, lang) {
    const m = matchSeries(q, entities);
    if (!m) return null;
    const { ds, se } = m;
    const zh = lang === 'zh-TW';
    const all = [...(se.points ?? [])];
    let pts = all;
    const yearOf = (t) => Number(String(t).slice(0, 4));
    const notes = [];
    const g = se.granularity;
    let gap = null; // 問的期間這份資料答不了：{ kind: 'granularity' | 'empty', asked }
    if (range.from != null) pts = pts.filter((p) => yearOf(p.t) >= range.from && yearOf(p.t) <= range.to);
    else if (range.years.length) pts = pts.filter((p) => range.years.includes(yearOf(p.t))); // #237：任何粒度都依年份過濾
    else if (range.n != null) {
      const u = range.unit ?? 'year';
      if (ORDER[u] < ORDER[g]) { gap = { kind: 'granularity', asked: range.text ?? `${range.n}${UNIT_ZH[u]}` }; pts = []; }
      else {
        const n = Math.max(1, Math.round(u === g ? range.n : range.n * (PER[u]?.[g] ?? 1)));
        if (u !== g) notes.push(zh ? `「${range.text ?? ''}」以${UNIT_ZH[g]}資料換算為最近 ${n} ${UNIT_ZH[g]}` : `"${range.text ?? ''}" converted to the latest ${n} ${g}(s)`);
        if (pts.length < n) notes.push(zh ? `資料僅有 ${pts.length} 個時間點` : `Only ${pts.length} data points available`);
        pts = pts.slice(-n);
      }
    } else if (pts.length > 10) pts = pts.slice(-10);
    if (!pts.length && !gap) gap = { kind: 'empty', asked: range.text ?? (range.from != null ? `${range.from}–${range.to}` : range.years.map((y) => (zh ? `${y} 年` : y)).join('、')) };
    const unit = se.unit ?? '';
    const fmt = (v) => (typeof v === 'number' ? v.toLocaleString('en-US') : String(v));
    const tLabel = (t) => (g === 'year' && /^\d{4}$/.test(String(t)) ? (zh ? `${t} 年` : String(t)) : String(t));
    const sid = ds.id;
    const label = se.label ?? ds.title;
    const quality = qualityOf(ds, se, today());
    const qLabels = qualityLabels(quality, zh ? 'zh-TW' : 'en');
    const source = {
      id: sid, contentId: sid, type: 'dataset', title: ds.title, url: ds.canonicalUrl ?? ds.portalUrl, owner: ds.owner, ownerName: ds.ownerName ?? ownerNameOf(units, ds.owner),
      reviewedAt: ds.lastUpdated ?? ds.reviewedAt, dataDate: ds.lastUpdated ?? null, license: ds.license ?? 'OGDL-1.0', formats: ds.formats ?? ds.format ?? [], isCurrent: true,
      portalUrl: ds.portalUrl, mirrors: ds.mirrors ?? [], schemaUrl: ds.schemaUrl ?? null, apiUrl: '/v1/datasets.json', provenance: ds.provenance ?? null, note: se.note ?? null, lang: 'zh-TW',
      downloads: ds.downloads ?? [], quality,
    };
    const sentences = [];
    // 品質標示放第一句：複製、分享、模型改寫都會帶到，不會只剩一個沒有註記的數字
    if (qLabels.length) sentences.push({ text: zh ? `注意：${qLabels.join('；')}。` : `Note: ${qLabels.join('; ')}.`, cite: [sid], quality: true });
    if (gap) {
      const span = all.length ? `${tLabel(all[0].t)}–${tLabel(all.at(-1).t)}` : '';
      const text = gap.kind === 'granularity'
        ? (zh ? `${label}：這份資料只有以「${UNIT_ZH[g]}」為單位的統計，無法回答「${gap.asked}」；不以其他期間替代。資料涵蓋 ${span}。` : `${label}: this dataset is only available per ${g}, so it cannot answer "${gap.asked}". No other period is substituted. Coverage: ${span}.`)
        : (zh ? `${label}：「${gap.asked}」沒有資料；不以其他期間替代。資料涵蓋 ${span}。` : `${label}: no data for "${gap.asked}". No other period is substituted. Coverage: ${span}.`);
      sentences.push({ text, cite: [sid] });
      return { stats: { dataset: { id: ds.id, title: ds.title }, label, unit, granularity: g, points: [], aggregate: null, range, notes, note: se.note ?? null, gap, quality }, sentences, source };
    }
    let aggregate = null;
    const rate = isRate(se);
    const wantSum = /(總共|合計|加總|一共|總計|累計|共有|total|in total|altogether|tổng)/i.test(q);
    const wantAvg = !wantSum && /(平均|average|mean)/i.test(q);
    if ((wantSum || wantAvg) && rate) {
      // #240：率不能相加，各期分母不同，簡單平均也不是合併率
      const pooled = pooledRate(pts);
      if (pooled != null) aggregate = { kind: 'pooled', value: pooled };
      else notes.push(zh ? `${label}是比率，各期分母不同，不能相加或直接平均；以下列出各期數值` : `${label} is a rate with different denominators each period; it cannot be summed or simply averaged. Values per period are listed below`);
    } else if (wantSum) aggregate = { kind: 'sum', value: pts.reduce((s, p) => s + (Number(p.v) || 0), 0) };
    else if (/(最高|最多|最嚴重|高峰是|peak|highest|most)/i.test(q)) { const p = pts.reduce((a, b) => (Number(b.v) > Number(a.v) ? b : a)); aggregate = { kind: 'max', value: p.v, t: p.t }; }
    else if (/(最低|最少|lowest|fewest)/i.test(q)) { const p = pts.reduce((a, b) => (Number(b.v) < Number(a.v) ? b : a)); aggregate = { kind: 'min', value: p.v, t: p.t }; }
    else if (wantAvg) aggregate = { kind: 'avg', value: Math.round((pts.reduce((s, p) => s + (Number(p.v) || 0), 0) / pts.length) * 10) / 10 };
    if (aggregate) {
      const span = `${tLabel(pts[0].t)}–${tLabel(pts.at(-1).t)}`;
      const text = zh
        ? { sum: `${label}：${span}合計 ${fmt(aggregate.value)} ${unit}。`, pooled: `${label}：${span}合併計算（各期分子加總÷分母加總）為 ${fmt(aggregate.value)} ${unit}。`, max: `${label}：${span}間最高為 ${tLabel(aggregate.t)}，${fmt(aggregate.value)} ${unit}。`, min: `${label}：${span}間最低為 ${tLabel(aggregate.t)}，${fmt(aggregate.value)} ${unit}。`, avg: `${label}：${span}平均每期 ${fmt(aggregate.value)} ${unit}。` }[aggregate.kind]
        : { sum: `${label}: ${span} total ${fmt(aggregate.value)} ${unit}.`, pooled: `${label}: pooled ${span} (sum of numerators ÷ sum of denominators) ${fmt(aggregate.value)} ${unit}.`, max: `${label}: highest in ${aggregate.t}, ${fmt(aggregate.value)} ${unit}.`, min: `${label}: lowest in ${aggregate.t}, ${fmt(aggregate.value)} ${unit}.`, avg: `${label}: average ${fmt(aggregate.value)} ${unit} per period.` }[aggregate.kind];
      sentences.push({ text, cite: [sid] });
    } else if (rate && (wantSum || wantAvg)) sentences.push({ text: `${notes.at(-1)}${zh ? '。' : '.'}`, cite: [sid] });
    for (const p of pts) sentences.push({ text: zh ? `${tLabel(p.t)}：${fmt(p.v)} ${unit}` : `${p.t}: ${fmt(p.v)} ${unit}`, cite: [sid] });
    return { stats: { dataset: { id: ds.id, title: ds.title }, label, unit, granularity: g, points: pts, aggregate, range, notes, note: se.note ?? null, quality }, sentences, source };
  }
  return { statsAnswer };
}

// ───────── 畫面（render.js statsBlock 轉呼叫；h 是 render.js 傳進來的共用函式，這裡不 import 瀏覽器模組，Node 評估也載得動） ─────────
const VIEW = {
  'zh-TW': { landing: '資料集介紹頁（非下載檔）', download: '下載', viaLanding: '請由介紹頁下載', pooled: '合併率', noData: '該期間無資料' },
  en: { landing: 'Dataset page (not a file)', download: 'Download', viaLanding: 'download from the dataset page', pooled: 'Pooled rate', noData: 'No data for this period' },
};

/** 元件 9：數字的來源卡（#241：只有驗證過的檔案網址才標下載；介紹頁另標） */
export function numberSourceView(src, h) {
  const { L, esc, link, ownerLabel, LICENSE_LABEL, lang } = h;
  const V = VIEW[lang] ?? VIEW.en;
  const formats = (src.formats ?? []).join(' / ');
  const dl = (src.downloads ?? []).map((d) => link(d.url, `${V.download} ${d.format ?? ''}`.trim()));
  return `<details class="c-number-source c-source-card" open><summary>${esc(L('numberSource'))}</summary><dl class="c-deflist c-deflist--sm">
    <div><dt>${esc(L('canonical'))}</dt><dd>${link(src.url, src.title)} <span class="muted">${esc(V.landing)}</span></dd></div>
    <div><dt>${esc(L('dataDate'))}</dt><dd>${esc(src.dataDate ?? '—')}</dd></div>
    <div><dt>${esc(L('dataOwner'))}</dt><dd>${esc(ownerLabel(src))}</dd></div>
    <div><dt>${esc(L('license'))}</dt><dd>${esc(LICENSE_LABEL[src.license] ?? src.license ?? '')}</dd></div>
    <div><dt>${esc(L('formats'))}</dt><dd>${esc(formats || '—')}${dl.length ? ` · ${dl.join(' · ')}` : ` <span class="muted">（${esc(V.viaLanding)}）</span>`} · ${link(src.apiUrl ?? '/v1/datasets.json', 'API')}</dd></div>
    ${src.provenance?.mode ? `<div><dt>provenance</dt><dd>${esc(src.provenance.mode)} · ${esc(src.provenance.fetchedAt ?? '')}</dd></div>` : ''}
  </dl>${src.note ? `<p class="muted">${esc(src.note)}</p>` : ''}</details>`;
}

/** 統計結果：品質標籤＋數字磚＋長條圖＋數字的來源卡（#241：標籤緊貼數字與圖表，不只放在來源卡裡） */
export async function statsView(result, h) {
  const { L, esc, barChart, lang } = h;
  const st = result.stats; const src = result.sources?.[0];
  if (!st) return '';
  const V = VIEW[lang] ?? VIEW.en;
  const fmt = (v) => (typeof v === 'number' ? v.toLocaleString('en-US') : String(v));
  const qs = qualityLabels(st.quality ?? {}, lang === 'zh-TW' ? 'zh-TW' : 'en');
  const badges = qs.length ? `<p class="c-answer__stats-quality" role="note">${qs.map((t) => `<span class="c-tag c-tag--warn">${esc(t)}</span>`).join(' ')}</p>` : '';
  const agg = st.aggregate;
  const last = st.points.at(-1);
  const tile = agg ? `<div class="c-stat-tile"><span class="c-stat-tile__label">${esc(agg.kind === 'pooled' ? V.pooled : L(agg.kind === 'sum' ? 'total' : agg.kind))}${agg.t ? ` · ${esc(agg.t)}` : ''}</span><span class="c-stat-tile__num">${esc(fmt(agg.value))}</span><span class="c-stat-tile__sub">${esc(st.unit)}</span></div>`
    : last ? `<div class="c-stat-tile"><span class="c-stat-tile__label">${esc(last.t)}</span><span class="c-stat-tile__num">${esc(fmt(last.v))}</span><span class="c-stat-tile__sub">${esc(st.unit)}</span></div>`
      : `<div class="c-stat-tile"><span class="c-stat-tile__label">${esc(V.noData)}</span><span class="c-stat-tile__num">—</span></div>`;
  const chart = st.points.length ? await barChart(st.points.map((p) => Number(p.v)), { labels: st.points.map((p) => String(p.t)), unit: st.unit, title: qs.length ? `${st.label}（${qs.join('；')}）` : st.label, width: 520, height: 180 }) : '';
  const gapText = st.gap ? result.sentences?.find((s) => !s.quality)?.text ?? '' : '';
  return `<section class="c-answer__stats" aria-labelledby="stats-h"><h2 id="stats-h">${esc(L('statsH'))}：${esc(st.label)}</h2>
    ${badges}<div class="c-answer__stats-row">${tile}${chart ? `<div class="c-answer__chart">${chart}</div>` : ''}</div>
    ${gapText ? `<p>${esc(gapText)}</p>` : ''}
    ${st.points.length ? `<table class="c-table c-table--sm"><caption class="sr-only">${esc(st.label)}</caption><thead><tr><th scope="col">${esc(st.granularity ?? '')}</th><th scope="col">${esc(st.unit)}</th></tr></thead><tbody>${st.points.map((p) => `<tr><th scope="row">${esc(p.t)}</th><td>${esc(fmt(p.v))}</td></tr>`).join('')}</tbody></table>` : ''}
    <p class="c-answer__nopredict">${esc(L('noPredict'))}${st.notes?.length ? ` ${esc(st.notes.join('；'))}` : ''}</p>
    ${src ? numberSourceView(src, h) : ''}
  </section>`;
}
