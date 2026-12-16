// SVG 迷你圖：同構（Node 建置時與瀏覽器端皆可用），純函式、不碰 DOM。
// 用法：barChartSvg([4,6,9], { labels:['W33','W34','W35'], title:'本土病例', unit:'例' })
// 顏色走 CSS 變數（inline SVG 繼承頁面 tokens）；也可傳入任何 CSS 顏色字串。

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const num = (n) => (Math.round(n * 100) / 100).toString();
const fmt = (v) => (Math.abs(v) >= 10000 ? v.toLocaleString('en-US') : String(v));
// 第一百輪（#230）：缺報週（null、空字串、非數字）保留位置，不再被濾掉後把前後兩週畫成相鄰（W47 與 W49 看起來只差一週）。
// 長條圖該格不畫長條、標「未公布」；折線與迷你線在缺值處斷開；aria-label 的可讀資料寫「未公布」而不是 0。
const vOf = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
/** 依 null 切成連續段落：[a, b, null, c] → [[a, b], [c]] */
const segs = (pts) => { const out = []; let cur = null; for (const p of pts) { if (p == null) cur = null; else { if (!cur) out.push((cur = [])); cur.push(p); } } return out; };

/**
 * 長條圖。最後一根實心（最新值），其餘淡化；每根標值；底線 + 三條淡格線。
 * @param {number[]} values
 * @param {{labels?:string[],color?:string,width?:number,height?:number,unit?:string,title?:string,desc?:string,highlightLast?:boolean}} o
 */
export function barChartSvg(values, o = {}) {
  const { labels = [], color = 'var(--green-700)', width = 560, height = 200, unit = '', title = '', desc = '', highlightLast = true, missing = '未公布' } = o;
  const all = (values ?? []).map(vOf);
  const vals = all.filter((v) => v != null);
  if (!vals.length) return '';
  const n = all.length;
  const lastI = all.lastIndexOf(vals.at(-1));
  const pad = { t: 22, r: 8, b: 28, l: 8 };
  const max = Math.max(...vals, 1);
  const iw = width - pad.l - pad.r, ih = height - pad.t - pad.b;
  const slot = iw / n, bw = Math.min(40, slot * 0.64);
  const base = pad.t + ih;
  const grid = [0.5, 1].map((f) => `<line x1="${pad.l}" x2="${width - pad.r}" y1="${num(base - ih * f)}" y2="${num(base - ih * f)}" stroke="var(--line)" stroke-width="1" stroke-dasharray="3 4"/>`).join('');
  const everyLabel = n > 14 ? 2 : 1;
  const bars = all.map((v, i) => {
    const x = pad.l + i * slot + (slot - bw) / 2;
    const lab = labels[i] != null && i % everyLabel === (n - 1) % everyLabel ? `<text x="${num(x + bw / 2)}" y="${num(base + 17)}" text-anchor="middle" font-size="11" style="fill:var(--ink-3)">${esc(labels[i])}</text>` : '';
    if (v == null) return `<g class="c-chart__gap"><text x="${num(x + bw / 2)}" y="${num(base - 5)}" text-anchor="middle" font-size="10" style="fill:var(--ink-3)"><title>${esc(labels[i] ?? i + 1)}：${esc(missing)}</title>${esc(missing)}</text>${lab}</g>`;
    const h = Math.max(v > 0 ? 2 : 0, (v / max) * ih);
    const y = base - h;
    const last = i === lastI;
    const opacity = highlightLast && !last ? 0.5 : 1;
    const showVal = n <= 16 || last;
    return `<g><rect x="${num(x)}" y="${num(y)}" width="${num(bw)}" height="${num(h)}" rx="3" style="fill:${color};opacity:${opacity}"><title>${esc(labels[i] ?? i + 1)}：${esc(fmt(v))}${esc(unit)}</title></rect>`
      + (showVal ? `<text x="${num(x + bw / 2)}" y="${num(y - 5)}" text-anchor="middle" font-size="11" font-weight="${last ? 700 : 400}" style="fill:var(--ink-2)">${esc(fmt(v))}</text>` : '')
      + lab + '</g>';
  }).join('');
  const label = title || '長條圖';
  const table = all.map((v, i) => `${labels[i] ?? i + 1}: ${v == null ? missing : v + unit}`).join('；');
  return `<svg class="c-chart c-chart--bar" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(label)}：${esc(table)}" preserveAspectRatio="xMidYMid meet"><title>${esc(label)}</title>${desc ? `<desc>${esc(desc)}</desc>` : ''}${grid}<line x1="${pad.l}" x2="${width - pad.r}" y1="${base}" y2="${base}" stroke="var(--ink-3)" stroke-width="1"/>${bars}</svg>`;
}

/** 折線圖（含端點與標值，適合 4–24 點） */
export function lineChartSvg(values, o = {}) {
  const { labels = [], color = 'var(--green-700)', width = 560, height = 200, unit = '', title = '', missing = '未公布' } = o;
  const all = (values ?? []).map(vOf);
  const vals = all.filter((v) => v != null);
  if (!vals.length) return '';
  const n = all.length;
  const lastI = all.lastIndexOf(vals.at(-1));
  const pad = { t: 24, r: 16, b: 28, l: 16 };
  const min = Math.min(...vals, 0), max = Math.max(...vals, 1);
  const iw = width - pad.l - pad.r, ih = height - pad.t - pad.b;
  const X = (i) => pad.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const Y = (v) => pad.t + ih - ((v - min) / (max - min || 1)) * ih;
  const lines = segs(all.map((v, i) => (v == null ? null : `${num(X(i))},${num(Y(v))}`))).map((p) => `<polyline points="${p.join(' ')}" fill="none" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" style="stroke:${color}"/>`).join('');
  const dots = all.map((v, i) => (labels[i] != null ? `<text x="${num(X(i))}" y="${height - 8}" text-anchor="middle" font-size="11" style="fill:var(--ink-3)">${esc(labels[i])}</text>` : '') + (v == null ? `<text x="${num(X(i))}" y="${num(pad.t + ih)}" text-anchor="middle" font-size="10" style="fill:var(--ink-3)">${esc(missing)}</text>` : `<circle cx="${num(X(i))}" cy="${num(Y(v))}" r="${i === lastI ? 4.5 : 3}" style="fill:${i === lastI ? color : 'var(--white)'};stroke:${color}" stroke-width="2"><title>${esc(labels[i] ?? i + 1)}：${esc(fmt(v))}${esc(unit)}</title></circle>`
    + (n <= 12 || i === lastI ? `<text x="${num(X(i))}" y="${num(Y(v) - 9)}" text-anchor="middle" font-size="11" font-weight="${i === lastI ? 700 : 400}" style="fill:var(--ink-2)">${esc(fmt(v))}</text>` : ''))).join('');
  const label = title || '折線圖';
  const table = all.map((v, i) => `${labels[i] ?? i + 1}: ${v == null ? missing : v + unit}`).join('；');
  const grid = [0, 0.5, 1].map((f) => `<line x1="${pad.l}" x2="${width - pad.r}" y1="${num(pad.t + ih * f)}" y2="${num(pad.t + ih * f)}" stroke="var(--line)" stroke-dasharray="3 4"/>`).join('');
  return `<svg class="c-chart c-chart--line" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(label)}：${esc(table)}"><title>${esc(label)}</title>${grid}${lines}${dots}</svg>`;
}

/** 迷你趨勢線（無座標，卡片用） */
export function sparklineSvg(values, o = {}) {
  const { color = 'var(--green-700)', width = 120, height = 32, title = '', missing = '未公布' } = o;
  const all = (values ?? []).map(vOf);
  const vals = all.filter((v) => v != null);
  if (vals.length < 2) return '';
  const n = all.length, pad = 3, lastI = all.lastIndexOf(vals.at(-1));
  const min = Math.min(...vals), max = Math.max(...vals);
  const X = (i) => pad + (i / (n - 1)) * (width - pad * 2);
  const Y = (v) => pad + (height - pad * 2) - ((v - min) / (max - min || 1)) * (height - pad * 2);
  // 缺值處斷開；斷開後只剩一點的段落畫成小圓點，免得那一週整個看不見
  const lines = segs(all.map((v, i) => (v == null ? null : [X(i), Y(v)]))).map((p) => (p.length > 1 ? `<polyline points="${p.map(([x, y]) => `${num(x)},${num(y)}`).join(' ')}" fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" style="stroke:${color}"/>` : `<circle cx="${num(p[0][0])}" cy="${num(p[0][1])}" r="1.5" style="fill:${color}"/>`)).join('');
  const label = title || `近 ${n} 期趨勢：${all.map((v) => (v == null ? missing : v)).join('、')}`;
  return `<svg class="c-chart c-chart--spark" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(label)}">${lines}<circle cx="${num(X(lastI))}" cy="${num(Y(vals.at(-1)))}" r="3" style="fill:${color}"/></svg>`;
}

if (typeof window !== 'undefined') { window.CDC = window.CDC || {}; window.CDC.charts = { barChartSvg, lineChartSvg, sparklineSvg }; }
