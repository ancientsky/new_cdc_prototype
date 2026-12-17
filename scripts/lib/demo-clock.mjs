// 示範時鐘（第八十一輪，docs/demo-clock.md）：原型示範站凍結的「今天」只寫在這一個地方。
//
// 為什麼需要：以前 2026-10-01 分別寫死在 pages.yml、content-pr.yml（兩處）、tests/helpers.mjs 與幾十個測試裡，
// 要把示範日往後挪就得一處一處找，漏一處就會出現「CI 用新日期、預覽用舊日期」這種很難察覺的不一致。
// 現在：
//   - 工作流程設 BUILD_TODAY=demo（pages.yml 仍可用 repo variable 覆寫成某個日期），建置讀到 demo 就換成 DEMO_TODAY；
//   - 測試從這裡 import DEMO_TODAY（tests/helpers.mjs 的 govern() 預設值也是它）；
//   - `npm run demo:clock -- --to=YYYY-MM-DD` 列出換日後會改變狀態的示範案例，加 --write 依規則搬動治理日期並改寫本檔。
// 正式環境不設 BUILD_TODAY（以真實日期計算），本檔只影響原型示範與測試。
// 排程發布（publishAt／unpublishAt、節慶主題、互動模組）一律以真實時間判斷，不受示範時鐘影響。
import { todayISO } from './render.mjs';

/** 原型示範站凍結的「今天」（YYYY-MM-DD）。要換日請用 `npm run demo:clock -- --to=…`，不要只改這一行。 */
export const DEMO_TODAY = '2026-12-17';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 決定這次建置的「今天」：--today= 參數 ＞ BUILD_TODAY 環境變數 ＞ 真實日期（UTC）。
 * 值為 `demo` ⇒ DEMO_TODAY；其他值必須是 YYYY-MM-DD（打錯字時直接報錯，不要悄悄用錯的日期建站）。
 * @param {unknown} arg  命令列 --today 的值（沒有給就是 undefined／true）
 * @param {string | undefined} env  BUILD_TODAY
 */
export function resolveToday(arg, env = process.env.BUILD_TODAY) {
  const v = typeof arg === 'string' && arg ? arg : env || '';
  if (!v) return todayISO();
  if (v === 'demo') return DEMO_TODAY;
  if (!ISO_DAY.test(v)) throw new Error(`BUILD_TODAY／--today 必須是 YYYY-MM-DD 或 demo，收到：${v}`);
  return v;
}
