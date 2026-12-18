// /admin/newsletter/（第一百零七輪）：電子報名單管理。
// 有閘道：/api/gateway/newsletter/*（伺服器端遮罩、角色、稽核）；沒有閘道：讀這個瀏覽器在 /subscribe/ 的模擬訂閱（localStorage），
// 用同一份規則（newsletter-admin-rules.js）遮罩與停寄，稽核寫本機示範紀錄。畫面一律用 textContent，不用 innerHTML。
import { $, audit, getSession, store, toCSV, downloadText, today } from './common.js';
import { detectGateway, el, clear, errorText, fmtTime } from './gateway-client.js';
import { downloadOds } from './ods.js';
import { SUBSCRIBE_STORE_KEY, TOPIC_IDS, FREQUENCIES, MAIL_LANGS, topicName, maskEmail, normalizeEmail } from '../subscribe-rules.js';
import {
  STATUS_LABEL, FREQUENCY_LABEL, LANG_LABEL, SUPPRESS_REASONS, TEXT_PROBLEM_LABEL, EXPORT_REASON_MIN, EXPORT_REASON_MAX,
  newsletterSummary, filterSubscribers, cleanFilter, adminRow, findByEmail, suppressSubscriber, exportTable, textProblem, canExportNewsletter,
} from '../newsletter-admin-rules.js';

const PAGE = 50;
const TONE = { confirmed: 'ok', pending: 'warn', unsubscribed: 'gray' };
let offset = 0;
let selected = null; // 準備停寄的那一列（adminRow）

/* ───────── 兩種資料來源，同一組介面 ───────── */
function localBackend() {
  const read = () => { const d = store.get(SUBSCRIBE_STORE_KEY, null); return d && Array.isArray(d.subscriptions) ? d : { version: 1, inbox: [], subscriptions: [] }; };
  const ok = (data) => ({ ok: true, status: 200, data });
  const s = () => getSession();
  return {
    mode: 'local',
    summary: async () => ok({ ...newsletterSummary(read().subscriptions), canExport: canExportNewsletter(s()?.roles ?? []) }),
    list: async (f, off) => {
      const list = filterSubscribers(read().subscriptions, cleanFilter(f));
      audit('newsletter-view', s(), `篩選 ${JSON.stringify(cleanFilter(f))}，共 ${list.length} 筆`);
      return ok({ total: list.length, offset: off, limit: PAGE, rows: list.slice(off, off + PAGE).map(adminRow) });
    },
    lookup: async (email) => {
      const r = findByEmail(read().subscriptions, email);
      if (r.error) return { ok: false, status: 400, data: { error: 'invalid', message: '信箱格式不對' } };
      audit('newsletter-lookup', s(), `${maskEmail(normalizeEmail(email))}：${r.sub ? '有' : '無'}`);
      return ok(r.sub ? { found: true, row: adminRow(r.sub) } : { found: false });
    },
    suppress: async (body) => {
      const data = read();
      const r = suppressSubscriber(data, { ...body, by: s()?.sub ?? '' });
      if (!r.ok) return { ok: false, status: r.error === 'notfound' ? 404 : 400, data: { error: r.error, fields: r.fields, message: r.error === 'notfound' ? '找不到這位訂閱者' : '停寄原因或附註不對' } };
      if (!r.already) store.set(SUBSCRIBE_STORE_KEY, data);
      audit('newsletter-suppress', s(), `${r.row.email}（${r.row.id}）原因 ${body.reason}${r.already ? '，原本已退訂' : ''}`);
      return ok(r);
    },
    export: async (body) => {
      if (!canExportNewsletter(s()?.roles ?? [])) { audit('newsletter-export', s(), '拒絕：不是平台管理'); return { ok: false, status: 403, data: { error: 'forbidden', message: '只有平台管理（資訊室）可以匯出完整名單' } }; }
      const rows = exportTable(read().subscriptions, cleanFilter({ topic: body.topic }));
      audit('newsletter-export', s(), `主題 ${body.topic || 'all'}，${rows.length - 1} 筆，原因：${body.reason}`);
      return ok({ rows });
    },
  };
}
function gatewayBackend(gw) {
  const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, String(v)])).toString();
  return {
    mode: 'gateway',
    summary: () => gw.get('/newsletter/summary'),
    list: (f, off) => gw.get(`/newsletter/list?${qs({ ...cleanFilter(f), offset: off, limit: PAGE })}`),
    lookup: (email) => gw.post('/newsletter/lookup', { email }),
    suppress: (body) => gw.post('/newsletter/suppress', body),
    export: (body) => gw.post('/newsletter/export', body),
  };
}
let be = localBackend();

/* ───────── 畫面 ───────── */
const badge = (status) => el('span', { class: `adm-badge adm-badge--${TONE[status] ?? 'gray'}`, text: STATUS_LABEL[status] ?? status });
const topicsText = (ts) => (ts?.length ? ts.map((t) => topicName(t, 'zh-TW')).join('、') : '—');
const when = (r) => {
  if (r.status === 'unsubscribed') return `退訂 ${r.unsubscribedAt ? fmtTime(r.unsubscribedAt) : '—'}`;
  if (r.status === 'confirmed') return `確認 ${r.confirmedAt ? fmtTime(r.confirmedAt) : '—'}`;
  return `申請 ${r.createdAt ? fmtTime(r.createdAt) : '—'}`;
};
const suppressText = (r) => (r.suppress ? `後台停寄：${SUPPRESS_REASONS[r.suppress.reason] ?? r.suppress.reason}${r.suppress.by ? `（${r.suppress.by}）` : ''}${r.suppress.note ? `；${r.suppress.note}` : ''}` : '');

function tile(label, value, note, tone = '') {
  return el('div', { class: `adm-stat${tone ? ` adm-stat--${tone}` : ''}` }, el('p', { class: 'adm-stat__label', text: label }), el('p', { class: 'adm-stat__value', text: String(value) }), el('p', { class: 'adm-stat__note', text: note }));
}

async function loadSummary() {
  const r = await be.summary();
  const box = clear($('#nl-stats'));
  if (!r.ok) { box.append(el('p', { class: 'adm-box adm-box--err', role: 'alert', text: errorText(r) })); return null; }
  const d = r.data;
  box.append(
    tile('已確認', d.byStatus.confirmed, `近 30 天新增 ${d.last30.confirmed} 人`, 'ok'),
    tile('待確認', d.byStatus.pending, '寄出確認信、還沒點；7 天後自動刪除', d.byStatus.pending ? 'warn' : ''),
    tile('已退訂／停寄', d.byStatus.unsubscribed, `近 30 天 ${d.last30.unsubscribed} 人；後台停寄 ${d.suppressedByStaff} 人`),
  );
  const tb = clear($('#nl-topics tbody'));
  const row = (label, n) => tb.append(el('tr', {}, el('th', { scope: 'row', text: label }), el('td', { text: String(n) })));
  for (const t of TOPIC_IDS) row(`主題：${topicName(t, 'zh-TW')}`, d.byTopic[t] ?? 0);
  for (const f of FREQUENCIES) row(`頻率：${FREQUENCY_LABEL[f]}`, d.byFrequency[f] ?? 0);
  for (const l of MAIL_LANGS) row(`信件語言：${LANG_LABEL[l]}`, d.byLang[l] ?? 0);
  setExport(!!d.canExport);
  return d;
}

function rowCells(r, { action = true } = {}) {
  return [
    el('td', { class: 'nl-nowrap' }, el('code', { text: r.email })),
    el('td', {}, badge(r.status), r.suppress ? el('div', { class: 'adm-muted', text: suppressText(r) }) : null),
    el('td', { text: topicsText(r.topics) }),
    el('td', { text: r.status === 'unsubscribed' ? '—' : `${FREQUENCY_LABEL[r.frequency] ?? r.frequency ?? '—'}／${LANG_LABEL[r.lang] ?? r.lang ?? '—'}` }),
    el('td', { text: when(r) }),
    action ? el('td', { class: 'nl-nowrap' }, r.status === 'unsubscribed' ? el('span', { class: 'adm-muted', text: '—' }) : el('button', { type: 'button', class: 'adm-btn adm-btn--ghost adm-btn--sm', dataset: { suppress: JSON.stringify(r) }, text: '停寄', 'aria-label': `停寄 ${r.email}` })) : null,
  ];
}

async function loadList() {
  $('#nl-count').textContent = '讀取中…';
  const f = { status: /** @type {HTMLSelectElement} */ ($('#nl-status')).value, topic: /** @type {HTMLSelectElement} */ ($('#nl-topic')).value };
  const r = await be.list(f, offset);
  const tb = clear($('#nl-table tbody'));
  if (!r.ok) { $('#nl-count').textContent = errorText(r); return; }
  const d = r.data;
  for (const row of d.rows) tb.append(el('tr', {}, ...rowCells(row)));
  if (!d.rows.length) tb.append(el('tr', {}, el('td', { colspan: '6', class: 'adm-empty', text: be.mode === 'local' ? '沒有符合的訂閱。示範站模式只看得到這個瀏覽器在 /subscribe/ 的模擬訂閱。' : '沒有符合的訂閱。' })));
  const from = d.total ? offset + 1 : 0, to = Math.min(offset + PAGE, d.total);
  $('#nl-count').textContent = `共 ${d.total} 筆${d.total ? `，顯示第 ${from}–${to} 筆` : ''}`;
  const pager = clear($('#nl-pager'));
  const pages = Math.ceil(d.total / PAGE), cur = Math.floor(offset / PAGE) + 1;
  if (pages > 1) {
    if (cur > 1) pager.append(el('button', { type: 'button', class: 'adm-btn adm-btn--ghost adm-btn--sm', dataset: { off: String(offset - PAGE) }, text: `上一頁（第 ${cur - 1} 頁）` }));
    pager.append(el('span', { class: 'adm-muted', text: `第 ${cur}／${pages} 頁` }));
    if (cur < pages) pager.append(el('button', { type: 'button', class: 'adm-btn adm-btn--ghost adm-btn--sm', dataset: { off: String(offset + PAGE) }, text: `下一頁（第 ${cur + 1} 頁）` }));
  }
}

/** 第一百零九輪（#259）：記住是哪一列的「停寄」開的，取消後焦點回那顆按鈕（不在了就回名單標題） */
let opener = /** @type {HTMLElement|null} */ (null);
function openSuppress(r, from = null) {
  selected = r; opener = from;
  /** @type {HTMLInputElement} */ ($('#nl-sup-id')).value = r.id;
  $('#nl-sup-who').textContent = r.email;
  $('#nl-sup-msg').textContent = '';
  /** @type {HTMLTextAreaElement} */ ($('#nl-sup-note')).value = '';
  $('#nl-suppress').hidden = false;
  $('#nl-sup-h').focus();
}
function closeSuppress() { selected = null; $('#nl-suppress').hidden = true; }
function cancelSuppress() {
  closeSuppress();
  const back = opener?.isConnected ? opener : $('#nl-list-h');
  opener = null;
  back?.focus();
}

function setExport(can) {
  for (const b of document.querySelectorAll('#nl-exp-form button')) /** @type {HTMLButtonElement} */ (b).disabled = !can;
  /** @type {HTMLInputElement} */ ($('#nl-exp-reason')).disabled = !can;
  /** @type {HTMLSelectElement} */ ($('#nl-exp-topic')).disabled = !can;
  if (!can) $('#nl-exp-msg').textContent = '你的角色不能匯出完整名單；需要時請洽資訊室平台管理。';
}

/* ───────── 事件 ───────── */
$('#nl-filter').addEventListener('submit', (e) => { e.preventDefault(); offset = 0; loadList(); });
$('#nl-pager').addEventListener('click', (e) => {
  const b = /** @type {HTMLElement} */ (e.target).closest('[data-off]');
  if (!b) return;
  offset = Math.max(0, Number(b.getAttribute('data-off')));
  loadList().then(() => $('#nl-list-h').focus());
});
document.addEventListener('click', (e) => {
  const b = /** @type {HTMLElement} */ (e.target).closest('[data-suppress]');
  if (b) openSuppress(JSON.parse(b.getAttribute('data-suppress') ?? '{}'), b);
});
$('#nl-sup-cancel').addEventListener('click', cancelSuppress);
$('#nl-suppress').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); cancelSuppress(); } });

$('#nl-lookup-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const out = clear($('#nl-lookup-out'));
  const r = await be.lookup(/** @type {HTMLInputElement} */ ($('#nl-email')).value);
  if (!r.ok) { out.append(el('p', { class: 'adm-box adm-box--err', text: errorText(r) })); return; }
  if (!r.data.found) { out.append(el('p', { class: 'adm-box adm-box--note', text: '查無這個信箱的訂閱或申請紀錄。若對方說有訂閱卻查不到，可能是 7 天內沒點確認信（申請已自動刪除），請對方重新訂閱。' })); return; }
  const row = r.data.row;
  // 第一百零九輪（ChatGPT Dot #259）：寬表格在 390 px 會橫向捲動；容器比照下方名單表——具名區域、可用 Tab 聚焦後以左右鍵捲動
  out.append(el('div', { class: 'adm-tablewrap', role: 'region', tabindex: '0', 'aria-label': '查詢結果，可左右捲動' }, el('table', { class: 'adm-table' },
    el('caption', { class: 'sr-only', text: '查詢結果' }),
    el('thead', {}, el('tr', {}, ...['信箱（遮罩）', '狀態', '主題', '頻率／語言', '時間', '處理'].map((h) => el('th', { scope: 'col', text: h })))),
    el('tbody', {}, el('tr', {}, ...rowCells(row))))));
  if (row.status === 'pending') out.append(el('p', { class: 'adm-hint', text: '狀態是「待確認」：對方還沒點確認信，所以不會收到電子報。請對方檢查垃圾信匣，或重新到訂閱頁申請一次。' }));
});

$('#nl-sup-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!selected) return;
  const reason = /** @type {HTMLSelectElement} */ ($('#nl-sup-reason')).value;
  const note = /** @type {HTMLTextAreaElement} */ ($('#nl-sup-note')).value.trim();
  const np = textProblem(note, { min: reason === 'other' ? 2 : 0 });
  if (np) { $('#nl-sup-msg').textContent = `附註：${TEXT_PROBLEM_LABEL[np]}`; $('#nl-sup-note').focus(); return; }
  const r = await be.suppress({ id: selected.id, reason, note });
  if (!r.ok) { $('#nl-sup-msg').textContent = errorText(r); return; }
  const who = selected.email;
  closeSuppress(); opener = null;
  await loadSummary();
  await loadList();
  $('#nl-count').textContent = `${r.data.already ? `${who} 原本就已退訂，沒有變更。` : `已停寄 ${who}。`}${$('#nl-count').textContent}`;
  $('#nl-list-h').focus();
});

$('#nl-exp-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fmt = /** @type {HTMLElement|null} */ (/** @type {SubmitEvent} */ (e).submitter)?.dataset.fmt ?? 'csv';
  const reason = /** @type {HTMLInputElement} */ ($('#nl-exp-reason')).value.trim();
  const p = textProblem(reason, { min: EXPORT_REASON_MIN, max: EXPORT_REASON_MAX });
  if (p) { $('#nl-exp-msg').textContent = `匯出原因：${p === 'required' ? `請寫至少 ${EXPORT_REASON_MIN} 個字` : TEXT_PROBLEM_LABEL[p]}`; $('#nl-exp-reason').focus(); return; }
  const topic = /** @type {HTMLSelectElement} */ ($('#nl-exp-topic')).value;
  const r = await be.export({ topic, reason });
  if (!r.ok) { $('#nl-exp-msg').textContent = errorText(r); return; }
  const rows = r.data.rows;
  const name = `cdc-newsletter-${topic || 'all'}-${today()}`;
  if (fmt === 'ods') downloadOds(`${name}.ods`, [{ name: '電子報名單', rows }]);
  else downloadText(`${name}.csv`, toCSV(rows), 'text/csv');
  $('#nl-exp-msg').textContent = `已匯出 ${rows.length - 1} 筆，這次匯出已記入稽核紀錄。檔案含個資，用完請刪除。`;
});

detectGateway().then(async (g) => {
  if (g?.user) {
    be = gatewayBackend(g);
    const box = clear($('#nl-src'));
    box.className = 'adm-box adm-box--ok';
    box.append(el('strong', { text: '已連上後台服務' }), '下面是後台服務保存的訂閱名單（本機開發時是 .local/subscriptions.json）。查看、查詢、停寄與匯出都記入集中稽核紀錄。');
  }
  await loadSummary();
  await loadList();
});
