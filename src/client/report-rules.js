// @ts-check
// 定期報告與公開揭露（第八十九輪，規格 FE-35、FE-37、MIG-09）：建置、前台與後台共用的規則。
//
// 為什麼「一個系列一筆內容、期數放 issues[]」而不是每期一筆：
//   - 舊站腸病毒週報有 517 期、疫情監測速訊 918 期，每期只是「第幾週＋一個 PDF」，沒有自己的內文。每期一筆會讓內容庫多出
//     一千多個沒有審閱意義的檔案，治理儀表板（審閱期限、權責單位）也會被灌爆。
//   - 審閱與權責是「系列」層級的事：誰負責出刊、多久出一次、目前是否暫停。期數只要檢查格式（期別不重複、期間合理、檔案網址正確）。
//   - 同一個型別容納「定期報告」（週報、速訊）與「公開揭露」（捐款徵信、基金出國計畫執行情形）：兩者的形狀完全相同
//     （系列 → 依期間排列的檔案），差別只在前台分區與用詞，不值得維護兩套型別、兩套後台。
//
// 期別日期：週報的「第幾週」依疾管署疫情週（週日到週六，第 1 週是含 1 月 4 日的那一週；與舊站腸病毒週報上標的日期逐期比對一致）。
// 舊站檔名沒寫日期的期別由 epiWeekStart() 推算，資料上標 periodComputed:true，前台照樣顯示，權責單位核對時可一眼看出哪些是推算的。

/** @typedef {{ label: string, year: number, week?: number, periodStart?: string, periodEnd?: string, periodComputed?: boolean, publishedAt?: string, fileUrl: string, fileType?: string, sizeKb?: number, note?: string }} ReportIssue */
/** @typedef {{ id?: string, slug?: string, title?: string, kind?: string, frequency?: string, seriesState?: string, stateNote?: string, issues?: ReportIssue[] }} ReportSeries */

export const REPORT_KINDS = /** @type {Record<string, string>} */ ({ 'periodic-report': '定期報告', disclosure: '公開揭露' });
export const REPORT_KIND_NOTES = /** @type {Record<string, string>} */ ({
  'periodic-report': '週報、速訊等固定出刊的監測報告，每期一個檔案。',
  disclosure: '依規定主動公開的徵信與執行情形，例如捐款徵信、基金出國計畫執行情形。',
});
export const FREQUENCIES = /** @type {Record<string, string>} */ ({ weekly: '每週', monthly: '每月', quarterly: '每季', 'half-yearly': '每半年', yearly: '每年', irregular: '不定期' });
export const SERIES_STATES = /** @type {Record<string, string>} */ ({ active: '出刊中', paused: '暫停出刊', ended: '已停刊' });
export const FILE_TYPES = ['pdf', 'xlsx', 'ods', 'docx', 'odt', 'csv', 'html'];

/** 逾期門檻（天）：最新一期的期末日過了這麼久還沒有下一期，出刊中的系列就提醒權責單位。比出刊週期寬鬆，避免假日、補登造成誤報 */
export const OVERDUE_DAYS = /** @type {Record<string, number>} */ ({ weekly: 21, monthly: 60, quarterly: 135, 'half-yearly': 240, yearly: 450 });

const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s) => new Date(`${s}T00:00:00Z`);
const addDays = (s, n) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return isoOf(d); };
const daysBetween = (a, b) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);

/** 疫情週第 w 週的週日（YYYY-MM-DD）。第 1 週＝含 1 月 4 日的那一週（週日起算） */
export function epiWeekStart(year, w) {
  const j1 = new Date(Date.UTC(year, 0, 1));
  const wd = j1.getUTCDay(); // 週日 0
  const start = new Date(j1);
  start.setUTCDate(wd <= 3 ? 1 - wd : 1 + (7 - wd));
  start.setUTCDate(start.getUTCDate() + (w - 1) * 7);
  return isoOf(start);
}

/** 某天落在哪一年第幾個疫情週 */
export function epiWeekOf(date) {
  const y = Number(date.slice(0, 4));
  for (const year of [y + 1, y, y - 1]) {
    const s = epiWeekStart(year, 1);
    if (date >= s) return { year, week: Math.floor(daysBetween(s, date) / 7) + 1 };
  }
  return { year: y, week: 1 };
}

const sortKey = (i) => `${i.periodEnd ?? i.periodStart ?? `${i.year}-12-31`}|${String(i.week ?? 0).padStart(2, '0')}`;
/** 新到舊 */
export function sortIssues(issues = []) { return [...issues].sort((a, b) => sortKey(b).localeCompare(sortKey(a)) || b.label.localeCompare(a.label, 'zh-Hant')); }
export const latestIssue = (series) => sortIssues(series?.issues ?? [])[0] ?? null;

/** 依年份分組（新到舊）：[{ year, issues }] */
export function issuesByYear(issues = []) {
  const by = new Map();
  for (const i of sortIssues(issues)) { if (!by.has(i.year)) by.set(i.year, []); by.get(i.year).push(i); }
  return [...by.entries()].sort((a, b) => b[0] - a[0]).map(([year, list]) => ({ year, issues: list }));
}

/** 哪一期涵蓋這一天（找不到就回最接近、在這天之後的那一期，再不然 null） */
export function issueFor(series, date) {
  const list = sortIssues(series?.issues ?? []).filter((i) => i.periodStart && i.periodEnd);
  const hit = list.find((i) => i.periodStart <= date && date <= i.periodEnd);
  if (hit) return { issue: hit, exact: true };
  const after = [...list].reverse().find((i) => i.periodStart > date);
  return after ? { issue: after, exact: false } : null;
}

/** 下一期的建議期別與期間（後台「新增一期」預填用；不定期回 null） */
export function nextIssueSuggestion(series) {
  const last = latestIssue(series);
  if (!last?.periodEnd) return null;
  const start = addDays(last.periodEnd, 1);
  const f = series.frequency;
  if (f === 'weekly') {
    const { year, week } = epiWeekOf(start);
    return { year, week, periodStart: start, periodEnd: addDays(start, 6), label: weeklyLabel(series, year, week) };
  }
  const months = { monthly: 1, quarterly: 3, 'half-yearly': 6, yearly: 12 }[f ?? ''];
  if (!months) return null;
  const s = parse(start);
  const e = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + months, 0));
  const year = s.getUTCFullYear();
  const roc = year - 1911;
  const m1 = s.getUTCMonth() + 1;
  const m2 = e.getUTCMonth() + 1;
  const span = f === 'half-yearly' ? (m1 === 1 ? '上半年' : '下半年') : f === 'yearly' ? '年度' : `${m1}-${m2}月`;
  return { year, periodStart: start, periodEnd: isoOf(e), label: `${roc}年${span}${series.issueLabelSuffix ?? ''}` };
}

/** 週報期別文字：沿用系列最新一期的寫法（民國「115年第30週」或西元「2026 年第 48 週」） */
export function weeklyLabel(series, year, week) {
  const last = latestIssue(series);
  if (last && /^\d{3}年/.test(last.label)) return `${year - 1911}年第${week}週`;
  return `${year} 年第 ${week} 週`;
}

/** 下一期預計涵蓋的期間（前台「下一期」提示；只有出刊中的每週／每月等系列） */
export function nextExpected(series) {
  if ((series?.seriesState ?? 'active') !== 'active') return null;
  return nextIssueSuggestion(series);
}

/** 出刊中的系列是否逾期：最新一期期末日距今超過 OVERDUE_DAYS */
export function overdueDays(series, today) {
  if ((series?.seriesState ?? 'active') !== 'active') return 0;
  const limit = OVERDUE_DAYS[series.frequency ?? ''];
  const last = latestIssue(series);
  if (!limit || !last?.periodEnd || !today) return 0;
  const gap = daysBetween(last.periodEnd, today);
  return gap > limit ? gap : 0;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** 單一期的問題（後台即時檢查與建置共用） */
export function issueProblems(i) {
  const out = [];
  if (!i?.label?.trim()) out.push('缺期別名稱');
  if (!Number.isInteger(i?.year) || i.year < 1990 || i.year > 2100) out.push('年份要是西元年（例：2026）');
  if (!/^https:\/\/[^\s]+$/.test(i?.fileUrl ?? '') && !/^\/files\//.test(i?.fileUrl ?? '')) out.push('檔案網址要是 https:// 開頭（或新站檔案庫 /files/…）');
  for (const k of ['periodStart', 'periodEnd', 'publishedAt']) if (i?.[k] && !DATE.test(i[k])) out.push(`${k} 日期格式要是 YYYY-MM-DD`);
  if (i?.periodStart && i?.periodEnd && i.periodStart > i.periodEnd) out.push('期間的開始日晚於結束日');
  if (i?.periodEnd && Number.isInteger(i?.year) && Math.abs(Number(i.periodEnd.slice(0, 4)) - i.year) > 1) out.push('年份和期間對不上');
  if (i?.week != null && (!Number.isInteger(i.week) || i.week < 1 || i.week > 53)) out.push('週次要在 1–53 之間');
  return out;
}

/** 整個系列的問題：每期格式、期別重複、同一個檔案掛兩期、暫停／停刊沒寫原因 */
export function reportSeriesProblems(series) {
  const out = [];
  const issues = series?.issues ?? [];
  const labels = new Map();
  const files = new Map();
  issues.forEach((i, n) => {
    for (const p of issueProblems(i)) out.push(`第 ${n + 1} 期「${i?.label ?? ''}」：${p}`);
    if (labels.has(i.label)) out.push(`期別「${i.label}」重複（第 ${labels.get(i.label) + 1} 與第 ${n + 1} 期）`); else labels.set(i.label, n);
    if (files.has(i.fileUrl)) out.push(`第 ${files.get(i.fileUrl) + 1} 與第 ${n + 1} 期指向同一個檔案`); else files.set(i.fileUrl, n);
  });
  if ((series?.seriesState ?? 'active') !== 'active' && !series?.stateNote?.trim()) out.push(`系列狀態是「${SERIES_STATES[series.seriesState] ?? series.seriesState}」，請在 stateNote 寫原因（民眾會看到）`);
  if (series?.kind && !REPORT_KINDS[series.kind]) out.push(`未知的種類 ${series.kind}`);
  if (series?.frequency && !FREQUENCIES[series.frequency]) out.push(`未知的出刊頻率 ${series.frequency}`);
  return out;
}

/** 期間文字：2026/11/29–12/05；跨年寫全 */
export function periodText(i) {
  if (!i?.periodStart || !i?.periodEnd) return '';
  const [y1, m1, d1] = i.periodStart.split('-');
  const [y2, m2, d2] = i.periodEnd.split('-');
  return y1 === y2 ? `${y1}/${m1}/${d1}–${m2}/${d2}` : `${y1}/${m1}/${d1}–${y2}/${m2}/${d2}`;
}
/** 短期間（週格子用）：11/29–12/05 */
export function shortPeriod(i) {
  if (!i?.periodStart || !i?.periodEnd) return '';
  return `${i.periodStart.slice(5).replace('-', '/')}–${i.periodEnd.slice(5).replace('-', '/')}`;
}
