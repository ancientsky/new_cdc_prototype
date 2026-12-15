// /admin/travel-levels/（第九十一輪）：旅遊疫情建議等級的矩陣批次編輯。
// 有閘道：送出分兩步——先請系統試算（dry），把伺服器判斷的「新增／調升／退回…」列出來，按鈕變成「確認送出 N 項」，再按才真的上線；
// 表單任何地方改了就回到第一步（試算結果可能已經不準）。沒有閘道：最後一步下載同格式的 JSON。
// 無障礙：國家格子只在換疾病、篩選時重畫（勾選不重畫，焦點不會跳走）；已選數量與預覽用 aria-live；錯誤區塊 role=alert 並移入焦點。
import { $, $$, downloadText } from './common.js';
import { detectGateway, el, clear, errorText } from './gateway-client.js';
import { buildChanges, previewChanges, groupMembers, subdivisionsOf, LEVEL_SHORT, KIND_LABEL } from '../travel-matrix-rules.js';

const D = JSON.parse(document.getElementById('adm-tl-data')?.textContent ?? '{}');
const countries = D.countries ?? [];
const byIso = new Map(countries.map((c) => [c.iso2, c]));
const MAX_COUNTRIES = 30;
/** @type {Set<string>} */
const selected = new Set();
let gw = null;
let confirmed = null; // 試算通過的那一批（JSON 字串）；與目前表單不同就要重新試算

const val = (id) => /** @type {HTMLInputElement} */ ($(id)).value.trim();
const disease = () => val('#tl-disease');
const level = () => Number(/** @type {HTMLInputElement|null} */ ($('input[name="tl-level"]:checked'))?.value ?? 1);
const later = () => /** @type {HTMLInputElement|null} */ ($('input[name="tl-when"]:checked'))?.value === 'later';
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const sameDisease = (a, b) => a.replace(/[／/]/g, '/') === b.replace(/[／/]/g, '/');

/** 這個疾病的現況：iso2 → [{ code, area, start, summary, summaryEn }] */
function matrix() {
  const m = new Map();
  for (const r of D.levels ?? []) {
    const list = r.d.filter((x) => sameDisease(x[0], disease())).map(([, code, area, start, summary, summaryEn]) => ({ code, area, start, summary, summaryEn }));
    if (list.length) m.set(r.iso2, list);
  }
  return m;
}
const topCode = (list) => Math.max(0, ...(list ?? []).map((x) => x.code));
const pill = (code, extra = '') => el('span', { class: `c-level c-level--${code} tl-pill`, text: `${code ? LEVEL_SHORT[code] : '無'}${extra}` });

/* ───────── 步驟 1：等級分布 ───────── */
function renderStats(m) {
  const n = [0, 0, 0, 0];
  for (const list of m.values()) n[topCode(list)]++;
  const ul = clear($('#tl-stats'));
  for (const code of [3, 2, 1]) ul.append(el('li', {}, pill(code), ` ${n[code]} 國`));
  ul.append(el('li', { class: 'adm-muted', text: `資料日期 ${D.dataDate ?? '—'}` }));
}

/* ───────── 步驟 2：國家格子 ───────── */
function visibleCountries(m) {
  const q = val('#tl-q').toLowerCase(), region = val('#tl-region'), only = /** @type {HTMLInputElement} */ ($('#tl-only')).checked;
  return countries.filter((c) => (!region || c.region === region) && (!only || m.has(c.iso2)) && (!q || c.name.includes(q) || c.nameEn.toLowerCase().includes(q) || c.iso2.toLowerCase() === q));
}
function renderGrid() {
  const m = matrix();
  renderStats(m);
  const list = visibleCountries(m);
  const grid = clear($('#tl-grid'));
  if (!list.length) { grid.append(el('p', { class: 'adm-muted', text: '沒有符合條件的國家。' })); return; }
  const regions = [...new Set(list.map((c) => c.region))];
  for (const r of regions) {
    const items = list.filter((c) => c.region === r);
    const fs = el('fieldset', { class: 'tl-region' }, el('legend', {}, `${r}（${items.length}）`, el('button', { type: 'button', class: 'adm-btn adm-btn--ghost adm-btn--sm tl-region__all', 'data-region': r, text: `加選${r}` })));
    const box = el('div', { class: 'tl-tiles' });
    for (const c of items) {
      const cur = m.get(c.iso2) ?? [];
      const code = topCode(cur);
      const locked = code === 3;
      const id = `tl-c-${c.iso2}`;
      const areas = cur.filter((x) => x.area).map((x) => x.area);
      box.append(el('label', { class: `tl-tile${locked ? ' is-locked' : ''}${code ? ` tl-tile--${code}` : ''}`, for: id },
        el('input', { type: 'checkbox', id, value: c.iso2, checked: selected.has(c.iso2), disabled: locked, 'aria-describedby': locked ? 'tl-l3' : null }),
        el('span', { class: 'tl-tile__n' }, c.name, el('span', { class: 'tl-tile__iso', text: c.iso2 })),
        pill(code, areas.length ? '・分區' : ''),
      ));
    }
    fs.append(box);
    grid.append(fs);
  }
}

/* ───────── 步驟 3：分區、預約日 ───────── */
function syncArea() {
  const f = $('#tl-area-f'), sel = /** @type {HTMLSelectElement} */ ($('#tl-area'));
  const one = selected.size === 1 ? [...selected][0] : null;
  const subs = one ? subdivisionsOf(D.regions, one) : [];
  const keep = sel.value;
  f.hidden = !subs.length;
  clear(sel).append(el('option', { value: '', text: '全國' }), ...subs.map((s) => el('option', { value: s.name, text: `${s.name}（${s.code}）` })));
  if (subs.some((s) => s.name === keep)) sel.value = keep;
}

/* ───────── 步驟 4：預覽 ───────── */
function form() {
  return { disease: disease(), level: level(), area: $('#tl-area-f').hidden ? '' : val('#tl-area'), summary: val('#tl-sum'), summaryEn: val('#tl-sumen'), reason: val('#tl-reason') };
}
function payload() {
  const f = form();
  return { changes: buildChanges([...selected], f), ...(later() ? { scheduledFor: val('#tl-date') } : {}) };
}
function localProblems() {
  const p = [];
  const f = form();
  if (!selected.size) p.push('還沒有選國家');
  if (selected.size > MAX_COUNTRIES) p.push(`一次最多 ${MAX_COUNTRIES} 國；目前選了 ${selected.size} 國，請分批送`);
  if (/[㐀-鿿]/.test(f.summaryEn)) p.push('英文說明裡有中文字');
  if (later()) {
    const d = val('#tl-date');
    if (!d) p.push('請選預約生效日');
    else if (d <= D.today) p.push('預約生效日要在明天以後；今天生效請選「今天」');
    else if (d > addDays(D.today, 90)) p.push('預約生效日最多 90 天內');
  }
  return p;
}
function renderPreview() {
  const m = matrix();
  const box = clear($('#tl-preview'));
  const count = $('#tl-count');
  count.textContent = selected.size ? `已選 ${selected.size} 國${selected.size > MAX_COUNTRIES ? `（超過一次 ${MAX_COUNTRIES} 國的上限）` : ''}：${[...selected].map((i) => byIso.get(i)?.name ?? i).join('、')}` : '尚未選擇國家';
  count.classList.toggle('is-over', selected.size > MAX_COUNTRIES);
  if (!selected.size) { box.append(el('p', { class: 'adm-muted', text: '選好國家後，這裡會列出每一國「現在 → 調整後」。' })); return; }
  const f = form();
  const rows = previewChanges(m, [...selected], f.level, f.area);
  const tally = {};
  const tb = el('tbody');
  for (const r of rows) {
    const label = r.locked ? '鎖定（第三級）' : r.kind && r.kind !== 'renewed' ? KIND_LABEL[r.kind] : r.from ? '同等級（說明有改才重發）' : '本來就沒有';
    tally[label] = (tally[label] ?? 0) + 1;
    tb.append(el('tr', { class: r.locked ? 'is-locked' : '' },
      el('th', { scope: 'row' }, byIso.get(r.iso2)?.name ?? r.iso2, f.area ? el('span', { class: 'adm-muted', text: `（${f.area}）` }) : null),
      el('td', {}, pill(r.from)), el('td', {}, pill(r.to)),
      el('td', {}, el('span', { class: `adm-badge adm-badge--${r.locked ? 'bad' : r.kind === 'raised' || r.kind === 'new' ? 'warn' : r.kind ? 'info' : 'gray'}`, text: label }))));
  }
  box.append(
    el('p', { class: 'tl-tally' }, `${f.disease}：`, Object.entries(tally).map(([k, n], i) => `${i ? '、' : ''}${k} ${n} 國`).join(''), later() && val('#tl-date') ? `；預約 ${val('#tl-date')} 生效` : '；今天生效'),
    el('div', { class: 'adm-tablewrap', role: 'region', tabindex: '0', 'aria-label': '調整預覽，可捲動' },
      el('table', { class: 'adm-table tl-prev' }, el('caption', { text: '這是瀏覽器的即時預覽；送出前系統會再檢查一次' }),
        el('thead', {}, el('tr', {}, ['國家', '現在', '調整後', '變化'].map((h) => el('th', { scope: 'col', text: h })))), tb)),
  );
}

/* ───────── 狀態重置與錯誤 ───────── */
function changed() {
  confirmed = null;
  $('#tl-go').textContent = gw ? '請系統試算' : '下載調整檔（JSON）';
  $('#tl-status').textContent = '';
  hideErrors();
  renderPreview();
}
function showErrors(title, list) {
  const e = clear($('#tl-errors'));
  e.hidden = false;
  e.append(el('strong', { text: title }), el('ul', {}, list.map((x) => el('li', { text: x }))));
  e.focus();
}
const hideErrors = () => { const e = $('#tl-errors'); e.hidden = true; clear(e); };

/** 伺服器回應 → 預覽區（伺服器的判斷取代瀏覽器的即時預覽） */
function renderServer(out, { done = false } = {}) {
  const box = clear($('#tl-preview'));
  const c = out.counts ?? {};
  const head = out.held ? `整批保留不動：${(out.heldReasons ?? []).join('；')}` : out.noop ? '沒有需要調整的項目' : `${done ? (out.scheduled ? '已預約' : '已上線') : '系統試算'}：新增 ${c.new ?? 0}、調升 ${c.raised ?? 0}、調降 ${c.lowered ?? 0}、解除 ${c.lifted ?? 0}、重發 ${c.renewed ?? 0}、不變 ${c.unchanged ?? 0}、退回 ${c.rejected ?? 0}`;
  box.append(el('div', { class: `adm-box adm-box--${out.held || (out.rejected ?? []).length ? 'warn' : 'ok'}` }, el('strong', { text: head }),
    (out.changes ?? []).length ? el('ul', {}, out.changes.map((ch) => el('li', { text: `${ch.country ?? ch.iso2} ${ch.disease}${ch.area ? `（${ch.area}）` : ''}：${LEVEL_SHORT[ch.from]} → ${LEVEL_SHORT[ch.to]}（${KIND_LABEL[ch.kind] ?? ch.kind}）${ch.date ? `，生效 ${ch.date}` : ''}` }))) : null,
    (out.rejected ?? []).length ? el('ul', {}, out.rejected.map((r) => el('li', { text: `退回 ${r.country ?? r.iso2 ?? ''} ${r.disease ?? ''}：${(r.reasons ?? []).join('；')}` }))) : null));
}

/** 上線後把結果套回畫面上的現況（不必重新整理頁面） */
function applyLocal(out) {
  for (const ch of out.changes ?? []) {
    let row = (D.levels ?? []).find((r) => r.iso2 === ch.iso2);
    if (!row) { row = { iso2: ch.iso2, d: [] }; D.levels.push(row); }
    const at = row.d.findIndex((x) => sameDisease(x[0], ch.disease) && x[2] === (ch.area ?? ''));
    if (ch.to === 0) { if (at >= 0) row.d.splice(at, 1); continue; }
    const v = [ch.disease, ch.to, ch.area ?? '', ch.date, ch.summary ?? '', ch.summaryEn ?? ''];
    if (at >= 0) row.d[at] = v; else row.d.push(v);
  }
}

async function submit(ev) {
  ev.preventDefault();
  const probs = localProblems();
  if (probs.length) return showErrors('還不能送出：', probs);
  hideErrors();
  const p = payload();
  if (!gw) {
    downloadText(`travel-levels-${D.today}${p.scheduledFor ? `-for-${p.scheduledFor}` : ''}.json`, `${JSON.stringify(p, null, 2)}\n`);
    $('#tl-status').textContent = `已下載 ${p.changes.length} 筆調整（JSON）。正式環境會直接送出${p.scheduledFor ? '並排入預約' : '並立即上線'}。`;
    return;
  }
  const key = JSON.stringify(p);
  const go = $('#tl-go');
  go.disabled = true;
  try {
    if (confirmed !== key) {
      $('#tl-status').textContent = '系統試算中…';
      const r = await gw.post('/travel-levels', { ...p, dry: true });
      if (!r.ok && r.status !== 202) return showErrors('系統不接受這一批：', [errorText(r)]);
      renderServer(r.data);
      const n = (r.data.changes ?? []).length;
      if (r.data.held || !n) { $('#tl-status').textContent = '這一批不會改動等級表，請依上面的說明調整後再試算。'; return; }
      confirmed = key;
      go.textContent = p.scheduledFor ? `確認預約 ${n} 項（${p.scheduledFor} 生效）` : `確認送出 ${n} 項（立即上線）`;
      $('#tl-status').textContent = '請確認上面的試算結果，再按一次按鈕送出。';
      go.focus();
      return;
    }
    $('#tl-status').textContent = '送出中…';
    const r = await gw.post('/travel-levels', p);
    if (!r.ok && r.status !== 202) return showErrors('送出失敗：', [errorText(r)]);
    renderServer(r.data, { done: true });
    if (!p.scheduledFor && !r.data.held) applyLocal(r.data);
    selected.clear();
    confirmed = null;
    go.textContent = '請系統試算';
    renderGrid();
    syncArea();
    $('#tl-status').textContent = p.scheduledFor ? `已預約 ${p.scheduledFor} 生效；到期由排程自動上線。` : '已上線；前台與開放資料在下一次建置後更新。';
    loadSchedules();
  } finally { go.disabled = false; }
}

/* ───────── 預約清單（有閘道才可取消） ───────── */
async function loadSchedules() {
  if (!gw) return;
  const r = await gw.get('/travel-levels/scheduled');
  const box = clear($('#tl-sched'));
  if (!r.ok) { box.append(el('p', { class: 'adm-muted', text: errorText(r) })); return; }
  const list = r.data.pending ?? [];
  if (!list.length) { box.append(el('p', { class: 'adm-muted', text: '目前沒有預約。' })); return; }
  box.append(el('ul', { class: 'tl-sched' }, list.map((it) => el('li', {},
    el('strong', { text: it.scheduledFor }), ` · ${it.preview.map((c) => `${c.country} ${c.disease} ${LEVEL_SHORT[c.from]}→${LEVEL_SHORT[c.to]}`).join('、')}${it.by ? `（${it.by}）` : ''} `,
    el('button', { type: 'button', class: 'adm-btn adm-btn--ghost adm-btn--sm', 'data-cancel': it.id, 'aria-label': `取消 ${it.scheduledFor} 的預約` , text: '取消預約' })))));
}

/* ───────── 事件 ───────── */
function addAll(isoList) {
  const m = matrix();
  let skipped = 0;
  for (const i of isoList) { if (topCode(m.get(i)) === 3) skipped++; else selected.add(i); }
  for (const cb of $$('#tl-grid input[type=checkbox]')) /** @type {HTMLInputElement} */ (cb).checked = selected.has(/** @type {HTMLInputElement} */ (cb).value);
  syncArea();
  changed();
  if (skipped) $('#tl-status').textContent = `有 ${skipped} 國目前是第三級，沒有加選。`;
}

function init() {
  /** @type {HTMLInputElement} */ ($('#tl-date')).min = addDays(D.today, 1);
  /** @type {HTMLInputElement} */ ($('#tl-date')).max = addDays(D.today, 90);
  renderGrid();
  changed();
  $('#tl-disease').addEventListener('change', () => { selected.clear(); renderGrid(); syncArea(); changed(); });
  for (const id of ['#tl-q', '#tl-region', '#tl-only']) $(id).addEventListener(id === '#tl-q' ? 'input' : 'change', renderGrid);
  $('#tl-grid').addEventListener('change', (e) => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (t.type !== 'checkbox') return;
    if (t.checked) selected.add(t.value); else selected.delete(t.value);
    syncArea();
    changed();
  });
  $('#tl-grid').addEventListener('click', (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest('[data-region]');
    if (b) addAll(countries.filter((c) => c.region === b.getAttribute('data-region')).map((c) => c.iso2));
  });
  for (const b of $$('[data-group]')) b.addEventListener('click', () => addAll(groupMembers(D.regions, b.getAttribute('data-group'), countries)));
  $('#tl-all').addEventListener('click', () => addAll(visibleCountries(matrix()).map((c) => c.iso2)));
  $('#tl-has').addEventListener('click', () => addAll([...matrix().keys()]));
  $('#tl-clear').addEventListener('click', () => { selected.clear(); addAll([]); });
  for (const r of $$('input[name="tl-when"]')) r.addEventListener('change', () => { $('#tl-date-f').hidden = !later(); changed(); });
  for (const n of $$('input[name="tl-level"], #tl-area, #tl-date, #tl-sum, #tl-sumen, #tl-reason')) n.addEventListener(n.tagName === 'TEXTAREA' ? 'input' : 'change', changed);
  $('#tl-sum').addEventListener('input', () => { $('#tl-sum-n').textContent = `（${val('#tl-sum').length}/300）`; });
  $('#tl-form').addEventListener('submit', submit);
  $('#tl-sched').addEventListener('click', async (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest('[data-cancel]');
    if (!b || !gw) return;
    const r = await gw.post(`/travel-levels/scheduled/${b.getAttribute('data-cancel')}/cancel`, {});
    $('#tl-status').textContent = r.ok ? '已取消這筆預約。' : errorText(r);
    loadSchedules();
  });
  detectGateway().then((g) => {
    if (!g?.user) return;
    gw = g;
    const box = $('#tl-gw');
    box.className = 'adm-box adm-box--ok';
    clear(box).append(el('strong', { text: '已連上寫入系統' }), `以 ${g.user.name ?? g.user.account} 的身分送出；先試算、確認後才上線。`);
    changed();
    loadSchedules();
  });
}
init();
