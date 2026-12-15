// /admin/facilities/（第八十八輪）：上傳 CSV → 逐列檢查（與建置同一份 facility-rules.js）→ 新增／移除／修改 → 存檔、送審。
// 無障礙：檔案輸入是原生 <input type="file">（拖放只是加碼）；檢查結果出來後焦點移到結果區塊（tabindex=-1），
// 錯誤摘要用 role="alert" 一次念出「幾個問題」，明細逐條列「第幾列：哪裡不對」；數字卡有文字標籤，不靠顏色區分。
import { $, esc, downloadText } from './common.js';
import { initPublishGateway } from './publish-gateway.js';
import { contentVersion } from './content-version.js';
import { parseFacilityCsv } from '../facility-rules.js';

const D = JSON.parse(document.getElementById('adm-fac-data')?.textContent ?? '{}');
const rows = D.items ?? [];
let cur = rows[0] ?? null; // { item, unitName }
let orig = cur ? structuredClone(cur.item) : null;
let uploaded = null; // { rows, problems, fileName }
let savedVersion = null;

const keyOf = (r) => `${r.name}|${r.county}`;
const fieldsOf = (r) => JSON.stringify([r.department ?? '', r.phone ?? '', r.address ?? '', r.district ?? '', (r.services ?? []).join(';'), r.nhiCode ?? '', r.note ?? '']);

/** 舊名單 vs 上傳：以「院所名稱＋縣市」配對（同一家改電話、地址算「修改」，改名算「移除＋新增」） */
export function diffRows(before, after) {
  const a = new Map(before.map((r) => [keyOf(r), r]));
  const b = new Map(after.map((r) => [keyOf(r), r]));
  const added = after.filter((r) => !a.has(keyOf(r)));
  const removed = before.filter((r) => !b.has(keyOf(r)));
  const changed = after.filter((r) => a.has(keyOf(r)) && fieldsOf(a.get(keyOf(r))) !== fieldsOf(r)).map((r) => ({ before: a.get(keyOf(r)), after: r }));
  return { added, removed, changed };
}

function exported() {
  const it = structuredClone(cur.item);
  if (uploaded && !uploaded.problems.length) it.rows = uploaded.rows;
  const d = $('#fac-date').value;
  if (d) it.dataDate = d;
  return it;
}

const svcText = (r) => (r.services ?? []).map((s) => cur.item.services?.[s] ?? s).join('、');
function paint() {
  const box = $('#fac-check');
  const stats = $('#fac-stats');
  const diffBox = $('#fac-diff');
  const ok = uploaded && !uploaded.problems.length;
  $('#fac-dl').disabled = !ok;
  for (const b of [$('#gw-save'), $('#gw-submit')]) if (b) b.disabled = !ok;
  if (!uploaded) {
    box.innerHTML = '<p class="adm-muted">上傳 CSV 後，這裡會列出每一列的檢查結果與變動。</p>';
    stats.hidden = true; diffBox.innerHTML = '';
    $('#fac-msg').textContent = '檢查通過後才能送審。';
    return;
  }
  if (uploaded.problems.length) {
    const shown = uploaded.problems.slice(0, 50);
    box.innerHTML = `<div class="adm-box adm-box--err" role="alert"><strong>「${esc(uploaded.fileName)}」有 ${uploaded.problems.length} 個問題，改好再上傳一次</strong>
      <ul class="adm-list">${shown.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>${uploaded.problems.length > shown.length ? `<p>（另有 ${uploaded.problems.length - shown.length} 個，改完上面這些再看）</p>` : ''}</div>`;
    stats.hidden = true; diffBox.innerHTML = '';
    $('#fac-msg').textContent = '有問題的檔案不能送審。';
    return;
  }
  const d = diffRows(cur.item.rows ?? [], uploaded.rows);
  box.innerHTML = `<div class="adm-box adm-box--ok" role="status"><strong>「${esc(uploaded.fileName)}」檢查通過：${uploaded.rows.length} 家，每一列的縣市、電話與必填欄都沒問題。</strong></div>`;
  stats.hidden = false;
  $('#fac-n-add').textContent = String(d.added.length);
  $('#fac-n-del').textContent = String(d.removed.length);
  $('#fac-n-chg').textContent = String(d.changed.length);
  $('#fac-n-all').textContent = String(uploaded.rows.length);
  const list = (title, arr, fmt) => (arr.length ? `<details class="adm-details" open><summary>${esc(title)}（${arr.length}）</summary><ul class="adm-list">${arr.slice(0, 200).map((x) => `<li>${fmt(x)}</li>`).join('')}</ul></details>` : '');
  const one = (r) => `<strong>${esc(r.name)}</strong>（${esc(r.county)}）${esc(r.phone)}・${esc(r.address)}${r.services?.length ? `・${esc(svcText(r))}` : ''}`;
  const chg = ({ before: b, after: a }) => {
    const parts = [['科別', 'department'], ['電話', 'phone'], ['地址', 'address'], ['院所代碼', 'nhiCode'], ['備註', 'note']].filter(([, k]) => (b[k] ?? '') !== (a[k] ?? '')).map(([l, k]) => `${l}：${esc(b[k] ?? '（空白）')} → ${esc(a[k] ?? '（空白）')}`);
    if (svcText(b) !== svcText(a)) parts.push(`服務：${esc(svcText(b) || '（無）')} → ${esc(svcText(a) || '（無）')}`);
    return `<strong>${esc(a.name)}</strong>（${esc(a.county)}）${parts.join('；')}`;
  };
  diffBox.innerHTML = (d.added.length + d.removed.length + d.changed.length)
    ? `${list('新增的院所', d.added, one)}${list('移除的院所（上傳的檔案裡沒有）', d.removed, one)}${list('資料有改的院所', d.changed, chg)}`
    : '<p class="adm-muted">上傳的名單和目前的完全相同；只更新資料日也可以送審。</p>';
  if (d.removed.length > Math.max(5, (cur.item.rows?.length ?? 0) * 0.3)) diffBox.insertAdjacentHTML('afterbegin', `<div class="adm-box adm-box--warn"><strong>移除了 ${d.removed.length} 家，超過原名單的三成。</strong>是不是上傳了只含部分縣市的檔案？名單是整份替換，檔案裡沒有的院所會從網站上消失。</div>`);
  $('#fac-msg').textContent = $('#fac-date').value ? '可以儲存或送審。' : '請填資料日再送審。';
}

async function readFile(file) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) { uploaded = { rows: [], problems: ['檔案超過 5 MB：院所名單通常只有幾百 KB，請確認是不是選錯檔'], fileName: file.name }; paint(); return; }
  const text = await file.text();
  const r = parseFacilityCsv(text, { counties: D.counties ?? [], services: cur.item.services ?? {} });
  uploaded = { ...r, fileName: file.name };
  paint();
  $('#fac-check').focus();
}

function fill() {
  if (!cur) return;
  $('#fac-date').value = D.today ?? '';
  uploaded = null;
  $('#fac-file').value = '';
  paint();
}

$('#fac-pick')?.addEventListener('change', (e) => { cur = rows.find((r) => r.item.id === /** @type {HTMLSelectElement} */ (e.target).value) ?? cur; orig = structuredClone(cur.item); savedVersion = null; fill(); document.dispatchEvent(new CustomEvent('adm:gw-target')); });
$('#fac-file')?.addEventListener('change', (e) => readFile(/** @type {HTMLInputElement} */ (e.target).files?.[0]));
$('#fac-date')?.addEventListener('change', paint);
$('#fac-reset')?.addEventListener('click', () => { fill(); $('#fac-msg').textContent = '已放棄這次上傳。'; });
$('#fac-dl')?.addEventListener('click', () => downloadText(`${cur.item.slug}.json`, `${JSON.stringify(exported(), null, 2)}\n`));
const drop = $('#fac-drop');
if (drop) {
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('is-over'); readFile(e.dataTransfer?.files?.[0]); });
}
fill();

initPublishGateway({
  exportObj: () => exported(),
  getContentId: () => cur?.item?.id ?? '',
  loadItem: (item, meta = {}) => { if (item?.id) { cur = { ...(rows.find((r) => r.item.id === item.id) ?? cur), item }; orig = structuredClone(item); if (meta.contentHash) savedVersion = { id: item.id, hash: meta.contentHash }; fill(); } },
  fieldInput: { dataDate: '#fac-date', rows: '#fac-file' },
  getBaseHash: () => (savedVersion?.id === cur?.item?.id ? savedVersion.hash : contentVersion(orig)),
  getEditTarget: () => (cur ? { id: cur.item.id, type: 'facilitylist', version: contentVersion(orig) } : null),
  // 名單是整份替換：網站上有更新的版本時，以最新版為底、套上這次上傳的列與資料日（上傳的就是承辦人要的完整名單）
  reloadLatest: (latest) => { cur = { ...cur, item: structuredClone(latest) }; orig = structuredClone(latest); paint(); return { theirs: [], mine: ['rows', 'dataDate'], conflicts: [] }; },
  downloadName: () => `${cur?.item?.slug}.json`,
  onSaved: (sub) => { if (sub?.contentHash) savedVersion = { id: sub.contentId, hash: sub.contentHash }; $('#fac-msg').textContent = sub?.status === 'published' ? '已上線（下次建置生效）。' : '已存到閘道。'; },
});
window.__admFacilities = { exported, diffRows, get uploaded() { return uploaded; } }; // 供自動化測試
