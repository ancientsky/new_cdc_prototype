// @ts-check
// 受聘僱外國人定期健康檢查日期查詢（第九十輪，規格 FE-30）：前台工具與測試共用的規則。
//
// 規則（2026-12-15 讀取現行官網「受聘僱外國人定期健康檢查日期查詢」頁的說明與計算程式）：
//   - 第二類外國人（移工）：起計日＝聘僱許可生效日；定期健檢在滿 6、18、30 個月之日前後 30 日內。
//   - 外國技術人力，國外引進聘僱：來臺首三年起計日＝入國日，同樣滿 6、18、30 個月之日前後 30 日內；
//     滿三年後依職業別：家庭看護／多元陪伴照顧服務技術員不必每年健檢（展延、轉換、接續聘僱時出示 3 年內的胸部 X 光與身體檢查合格證明），
//     其他技術工作者回歸職業安全衛生法，不再依受聘僱外國人健康檢查管理辦法做定期健檢。
//   - 外國技術人力，境內聘僱：首次以技術人力身分申請聘僱許可時完成聘僱健檢或補充健檢，之後不必每年定期健檢（不計算日期）。
//
// 「滿 N 個月之日」：與起計日相當的那一天；該月沒有相當日（例：8/31 加 6 個月）時取該月最後一天。
// 舊站程式用 JavaScript setMonth()，遇到這種情況會溢位到下個月（8/31 → 3/3），與民法第 121 條第 2 項但書
// 「於最後之月，無相當日者，以其月之末日」不同；本工具取月末，差異只發生在 29–31 日起計，請檢疫組確認（docs/foreign-worker-health-check.md）。

export const FHC_MONTHS = [6, 18, 30];
export const FHC_WINDOW_DAYS = 30;
/** 身分別：base＝起計日名稱；periodic＝是否計算定期健檢日期 */
export const FHC_CATEGORIES = /** @type {const} */ ({
  'second-class': { base: 'permit', periodic: true },
  'skilled-abroad': { base: 'entry', periodic: true },
  'skilled-domestic': { base: null, periodic: false },
});

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m：1–12
const toUtc = (s) => new Date(`${s}T00:00:00Z`);
const fromUtc = (d) => iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());

/** 解析使用者輸入：YYYY-MM-DD、YYYY/MM/DD、YYYY.M.D 都收；不存在的日期（2025/02/30）回 null */
export function parseDate(input) {
  const m = String(input ?? '').trim().match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (!m) return null;
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return iso(y, mo, d);
}

/** 起計日加 n 個月的「相當日」；沒有相當日取月末 */
export function addMonths(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const total = (m - 1) + n;
  const ny = y + Math.floor(total / 12);
  const nm = (total % 12 + 12) % 12 + 1;
  return iso(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}
export function addDays(date, n) { const t = toUtc(date); t.setUTCDate(t.getUTCDate() + n); return fromUtc(t); }
export const daysBetween = (a, b) => Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86400000);

/**
 * 三次定期健檢的期間與相對今天的狀態。
 * status：done（期間已過）、now（今天就在期間內）、next（下一個要做的）、later（之後）
 * @returns {{ months: number, target: string, start: string, end: string, status: 'done'|'now'|'next'|'later', daysToStart: number, daysToEnd: number }[]}
 */
export function fhcSchedule(base, today) {
  let nextMarked = false;
  return FHC_MONTHS.map((months) => {
    const target = addMonths(base, months);
    const start = addDays(target, -FHC_WINDOW_DAYS);
    const end = addDays(target, FHC_WINDOW_DAYS);
    const daysToStart = today ? daysBetween(today, start) : 0;
    const daysToEnd = today ? daysBetween(today, end) : 0;
    let status = 'later';
    if (today && daysToEnd < 0) status = 'done';
    else if (today && daysToStart <= 0) { status = 'now'; nextMarked = true; }
    else if (!nextMarked) { status = 'next'; nextMarked = true; }
    return { months, target, start, end, status: /** @type {any} */ (status), daysToStart, daysToEnd };
  });
}

/** 起計日的合理範圍檢查（回傳問題代碼，前台翻成各語言） */
export function baseProblem(base, today) {
  if (!base) return 'format';
  if (today && base > addDays(today, 366)) return 'future';
  if (today && base < addMonths(today, -40)) return 'old'; // 30 個月＋30 天早就過了：仍可算，但提醒滿三年後規定不同
  return '';
}

/** 行事曆檔（.ics）：三個健檢期間各一個全天事件，開始前 14 天提醒。CRLF、75 字元摺行依 RFC 5545 */
export function fhcIcs(base, rows, { title = '受聘僱外國人定期健康檢查', labels = [], stamp = '20260101T000000Z', url = '' } = {}) {
  const esc = (s) => String(s).replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const fold = (line) => { const out = []; let s = line; while (s.length > 74) { out.push(s.slice(0, 74)); s = ` ${s.slice(74)}`; } out.push(s); return out.join('\r\n'); };
  const d = (s) => s.replace(/-/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Taiwan CDC prototype//fhc//ZH', 'CALSCALE:GREGORIAN'];
  rows.forEach((r, i) => {
    lines.push('BEGIN:VEVENT', `UID:fhc-${d(base)}-${r.months}m@cdc-prototype`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d(r.start)}`, `DTEND;VALUE=DATE:${d(addDays(r.end, 1))}`,
      `SUMMARY:${esc(`${title}（${labels[i] ?? `${r.months}`}）`)}`, `DESCRIPTION:${esc(`${r.start} ～ ${r.end}${url ? `\n${url}` : ''}`)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'TRIGGER:-P14D', 'END:VALARM', 'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/*
 * 第一百輪（#215）：換身分別或改日期之後，舊結果、分享網址與行事曆檔不能還留著。
 * 畫面上的結果記成 shown = { cat, base }（算出它的身分別與起計日）；目前的輸入跟它不一樣 ⇒ 結果作廢（收起、拿掉網址參數、不給下載）。
 */
/** 換身分別時日期能不能留著：只有兩邊的起計日是同一種（都是聘僱許可生效日，或都是入國日）才留；不同定義的日期留著就會被拿去算錯 */
export const fhcKeepDate = (from, to) => !!FHC_CATEGORIES[from]?.base && FHC_CATEGORIES[from]?.base === FHC_CATEGORIES[to]?.base;
/** 畫面上的結果是否仍對應目前的身分別與日期欄 */
export const fhcFresh = (shown, cat, raw) => !!shown && shown.cat === cat && FHC_CATEGORIES[cat]?.periodic === true && shown.base === parseDate(raw);
/** 分享（書籤）網址：shown 有值 ⇒ 帶 cat 與 d；null ⇒ 兩個都拿掉（其他參數與 #hash 原樣保留） */
export function fhcShareUrl(href, shown) {
  const u = new URL(href);
  if (shown) { u.searchParams.set('cat', shown.cat); u.searchParams.set('d', shown.base); } else { u.searchParams.delete('cat'); u.searchParams.delete('d'); }
  return u.href;
}
