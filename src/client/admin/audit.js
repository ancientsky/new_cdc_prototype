// /admin/audit/（第九十二輪）：稽核紀錄查詢。有閘道查 GET /api/gateway/audit（伺服器端篩選、分頁、雜湊鏈驗證）；
// 沒有閘道查這台電腦的示範登入紀錄（同一套 filterAudit）。匯出用目前條件的全部結果（閘道最多一次 200 筆，分頁抓齊）。
import { $, getAudit, toCSV, downloadText, today } from './common.js';
import { detectGateway, el, clear, errorText } from './gateway-client.js';
import { normalizeEntry, filterAudit, auditTable, taipeiTime, ACTION_LABEL, RESULT_LABEL, AUDIT_PAGE_MAX } from './audit-rules.js';
import { downloadOds } from './ods.js';

const D = JSON.parse(document.getElementById('adm-audit-data')?.textContent ?? '{}');
const unitName = (u) => (u ? D.units?.[u] ?? u : '');
const PAGE = 50;
let gw = null;
let offset = 0;

const val = (id) => /** @type {HTMLInputElement} */ ($(id)).value.trim();
const filters = () => ({ from: val('#au-from'), to: val('#au-to'), action: val('#au-action'), result: val('#au-result'), actor: val('#au-actor'), q: val('#au-q') });
const qs = (f, extra = {}) => new URLSearchParams(Object.entries({ ...f, ...extra }).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, String(v)])).toString();

/** 取一頁：{ total, entries, chain? } */
async function fetchPage(f, off, limit) {
  if (!gw) {
    const all = filterAudit(getAudit().map(normalizeEntry), f);
    return { ok: true, data: { total: all.length, entries: all.slice(off, off + limit), chain: null } };
  }
  return gw.get(`/audit?${qs(f, { offset: off, limit })}`);
}

function paint(data) {
  const tb = clear($('#au-table tbody'));
  for (const e of data.entries) {
    tb.append(el('tr', {},
      el('td', {}, el('time', { datetime: e.at, text: taipeiTime(e.at) })),
      el('td', { text: ACTION_LABEL[e.action] ?? e.action }),
      el('td', {}, el('span', { class: `adm-badge adm-badge--${e.result === 'ok' ? 'ok' : e.result === 'denied' || e.result === 'error' ? 'bad' : 'gray'}`, text: RESULT_LABEL[e.result] ?? e.result })),
      el('td', {}, e.account ?? '—', e.name ? el('div', { class: 'adm-muted', text: e.name }) : null),
      el('td', { text: unitName(e.unit) || '—' }),
      el('td', { class: 'adm-audit__detail', text: e.detail || '—' })));
  }
  if (!data.entries.length) tb.append(el('tr', {}, el('td', { colspan: '6', class: 'adm-empty', text: '沒有符合條件的紀錄' })));
  const from = data.total ? offset + 1 : 0, to = Math.min(offset + PAGE, data.total);
  $('#au-count').textContent = `共 ${data.total} 筆${data.total ? `，顯示第 ${from}–${to} 筆` : ''}`;
  const chain = clear($('#au-chain'));
  if (data.chain) {
    chain.append(data.chain.ok
      ? el('div', { class: 'adm-box adm-box--ok' }, el('strong', { text: '雜湊鏈完整' }), `每筆紀錄都串著前一筆的雜湊值，沒有被改動或刪除的跡象。${data.firstAt ? `最早一筆：${taipeiTime(data.firstAt)}。` : ''}保存 ${data.retentionDays} 天。`)
      : el('div', { class: 'adm-box adm-box--err', role: 'alert' }, el('strong', { text: `雜湊鏈在第 ${data.chain.brokenAt} 筆斷開` }), '這一筆或它之前的紀錄被改動或刪除過。請立即通報資訊室資安窗口，並保留目前的稽核檔。'));
  }
  const pager = clear($('#au-pager'));
  const pages = Math.ceil(data.total / PAGE);
  if (pages > 1) {
    const cur = Math.floor(offset / PAGE) + 1;
    if (cur > 1) pager.append(el('button', { type: 'button', class: 'adm-btn adm-btn--ghost adm-btn--sm', dataset: { off: String(offset - PAGE) }, text: `上一頁（第 ${cur - 1} 頁）` }));
    pager.append(el('span', { class: 'adm-muted', text: `第 ${cur}／${pages} 頁` }));
    if (cur < pages) pager.append(el('button', { type: 'button', class: 'adm-btn adm-btn--ghost adm-btn--sm', dataset: { off: String(offset + PAGE) }, text: `下一頁（第 ${cur + 1} 頁）` }));
  }
}

async function load() {
  $('#au-count').textContent = '查詢中…';
  const r = await fetchPage(filters(), offset, PAGE);
  if (!r.ok) { $('#au-count').textContent = errorText(r); clear($('#au-table tbody')); return; }
  paint(r.data);
}

/** 匯出：目前條件的全部結果 */
async function allRows() {
  const f = filters();
  const out = [];
  for (let off = 0; off < 100000; off += AUDIT_PAGE_MAX) {
    const r = await fetchPage(f, off, AUDIT_PAGE_MAX);
    if (!r.ok) throw new Error(errorText(r));
    out.push(...r.data.entries);
    if (out.length >= r.data.total || !r.data.entries.length) break;
  }
  return auditTable(out, unitName);
}

$('#au-form').addEventListener('submit', (e) => { e.preventDefault(); offset = 0; load(); });
$('#au-reset').addEventListener('click', () => {
  for (const id of ['#au-action', '#au-result', '#au-actor', '#au-q']) /** @type {HTMLInputElement} */ ($(id)).value = '';
  const t = D.today ?? today();
  /** @type {HTMLInputElement} */ ($('#au-to')).value = t;
  /** @type {HTMLInputElement} */ ($('#au-from')).value = new Date(Date.parse(`${t}T00:00:00Z`) - 30 * 864e5).toISOString().slice(0, 10);
  offset = 0; load();
});
$('#au-pager').addEventListener('click', (e) => {
  const b = /** @type {HTMLElement} */ (e.target).closest('[data-off]');
  if (!b) return;
  offset = Math.max(0, Number(b.getAttribute('data-off')));
  load().then(() => $('#au-r-h').focus?.());
});
$('#au-csv').addEventListener('click', async () => { try { downloadText(`cdc-audit-${today()}.csv`, toCSV(await allRows()), 'text/csv'); } catch (err) { $('#au-count').textContent = String(err.message); } });
$('#au-ods').addEventListener('click', async () => { try { downloadOds(`cdc-audit-${today()}.ods`, [{ name: '稽核紀錄', rows: await allRows() }]); } catch (err) { $('#au-count').textContent = String(err.message); } });

// 示範站的瀏覽器時間是真實今天，但頁面預設區間用示範時鐘；本機登入紀錄是真實時間 ⇒ 示範模式把「到」放寬到真實今天
{ const real = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); if (real > val('#au-to')) /** @type {HTMLInputElement} */ ($('#au-to')).value = real; }
detectGateway().then((g) => {
  if (g?.user) {
    gw = g;
    const box = clear($('#au-src'));
    box.className = 'adm-box adm-box--ok';
    box.append(el('strong', { text: '已連上後台服務' }), '查的是後台服務的集中稽核檔；你這次的查詢也會記一筆。');
  }
  load();
});
