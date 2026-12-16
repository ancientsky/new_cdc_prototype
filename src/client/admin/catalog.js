import { $, $$, followUnit, toCSV, downloadText, today } from './common.js';
import { downloadOds } from './ods.js';
const rows = $$('#c-table tbody tr');
function apply() {
  const q = $('#c-q').value.trim().toLowerCase(), cat = $('#c-cat').value, u = $('#c-unit').value, wl = $('#c-wl').value, fl = $('#c-flag').value;
  let n = 0;
  for (const tr of rows) {
    const d = tr.dataset;
    const ok = (!q || d.q.includes(q)) && (!cat || d.cat === cat) && (u === 'all' || d.owner === u) && (!wl || d.wl === wl) && (!fl || (fl === 'overdue' ? d.late === '1' : d.lic === '1'));
    tr.hidden = !ok; if (ok) n++;
  }
  $('#c-count').textContent = `${n} / ${rows.length} 筆`;
}
['#c-q', '#c-cat', '#c-wl', '#c-flag'].forEach((s) => $(s).addEventListener('input', apply));
followUnit($('#c-unit'), apply);
/** 目前篩選出來的列（表頭＋資料）；CSV 與 ODS 共用 */
const visibleTable = () => [$$('#c-table thead th').map((th) => th.textContent.trim()), ...rows.filter((r) => !r.hidden).map((tr) => $$('td', tr).map((td) => td.innerText.replace(/\s*\n\s*/g, ' ').trim()))];
$('#c-csv').addEventListener('click', () => downloadText(`cdc-catalog-${today()}.csv`, toCSV(visibleTable()), 'text/csv'));
// 第九十二輪（BE-04）：ODS（政府文件交換標準格式；中文、前導零、日期不走樣）
$('#c-ods')?.addEventListener('click', () => downloadOds(`cdc-catalog-${today()}.ods`, [{ name: '資料目錄', rows: visibleTable() }]));
