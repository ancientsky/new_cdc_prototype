// /admin/periodic-reports/（第八十九輪）：選系列 → 新增一期（預填）→ 附 PDF 或網址 → 出刊狀態 → 存檔、送審。
// 期別規則與建置同一份（report-rules.js）；PDF 走閘道附件（files[]），內容的 assets[] 同步宣告，建置時複製到 /files/<id>/<檔名>。
// 無障礙：檢查結果出來時焦點移到結果區（tabindex=-1，role=alert）；新增清單的「移除」鈕名稱含期別，螢幕閱讀器分得出是哪一期。
import { $, $$, esc, downloadText } from './common.js';
import { initPublishGateway } from './publish-gateway.js';
import { contentVersion } from './content-version.js';
import { sha256Hex } from './preprocess.js';
import { nextIssueSuggestion, issueProblems, sortIssues, latestIssue, periodText, shortPeriod, SERIES_STATES, FREQUENCIES } from '../report-rules.js';

const D = JSON.parse(document.getElementById('adm-rep-data')?.textContent ?? '{}');
const rows = D.items ?? [];
let cur = rows[0] ?? null; // { item, unitName }
let orig = cur ? structuredClone(cur.item) : null;
/** @type {{ issue: any, file?: { name: string, bytes: Uint8Array, sha256: string } }[]} */
let pending = [];
let pickedFile = null; // 步驟 2 剛選的 PDF：{ name, bytes, sha256 }
let savedVersion = null;

const srcMode = () => /** @type {HTMLInputElement|null} */ ($('input[name="rep-src"]:checked'))?.value ?? 'upload';
const stateVal = () => /** @type {HTMLInputElement|null} */ ($('input[name="rep-state"]:checked'))?.value ?? 'active';
const b64 = (bytes) => { let out = ''; const CH = 0x8000; for (let i = 0; i < bytes.length; i += CH) out += String.fromCharCode.apply(null, bytes.subarray(i, i + CH)); return btoa(out); };

/** 檔名：依期別自動命名（2026-w49.pdf、2026-h1.pdf、2026-07-09.pdf），承辦人不必管 content/assets 的檔名規則 */
export function fileNameFor(issue) {
  if (issue.week) return `${issue.year}-w${String(issue.week).padStart(2, '0')}.pdf`;
  if (issue.periodStart && issue.periodEnd) {
    const m1 = issue.periodStart.slice(5, 7); const m2 = issue.periodEnd.slice(5, 7);
    if (m1 === '01' && m2 === '06') return `${issue.year}-h1.pdf`;
    if (m1 === '07' && m2 === '12') return `${issue.year}-h2.pdf`;
    return `${issue.year}-${m1}-${m2}.pdf`;
  }
  return `${issue.year}-${Date.now().toString(36)}.pdf`;
}

/** 目前所有期別（既有＋這次新增），新到舊 */
const allIssues = () => sortIssues([...(cur?.item.issues ?? []), ...pending.map((p) => p.issue)]);

function exported() {
  const it = structuredClone(cur.item);
  it.issues = allIssues();
  const st = stateVal();
  if (st === 'active') { delete it.seriesState; delete it.stateNote; } else { it.seriesState = st; it.stateNote = /** @type {HTMLInputElement} */ ($('#rep-statenote')).value.trim(); }
  const files = pending.filter((p) => p.file);
  if (files.length) {
    it.assets = [...(it.assets ?? []), ...files.map((p) => ({ file: p.file.name, kind: 'attachment', label: `${it.title} ${p.issue.label}`, mime: 'application/pdf', bytes: p.file.bytes.length, sha256: p.file.sha256 }))];
  }
  return it;
}

/** 表單上的這一期 */
function formIssue() {
  const v = (id) => /** @type {HTMLInputElement} */ ($(id)).value.trim();
  const i = { label: v('#rep-label'), year: Number(v('#rep-year')) };
  if (v('#rep-week')) i.week = Number(v('#rep-week'));
  if (v('#rep-start')) i.periodStart = v('#rep-start');
  if (v('#rep-end')) i.periodEnd = v('#rep-end');
  if (srcMode() === 'upload') { if (pickedFile) i.fileUrl = `/files/${cur.item.id}/${fileNameFor(i)}`; } else i.fileUrl = v('#rep-url');
  i.fileType = 'pdf';
  if (v('#rep-note')) i.note = v('#rep-note');
  return i;
}

/** 新增前檢查：格式＋與既有期別重複／期間重疊 */
export function addProblems(issue, existing) {
  const out = issueProblems(issue).map((p) => (p.startsWith('檔案網址') && !issue.fileUrl ? '還沒有放檔案（上傳 PDF 或填網址）' : p));
  if (existing.some((e) => e.label === issue.label)) out.push(`期別「${issue.label}」已經有了`);
  if (issue.periodStart && issue.periodEnd) {
    const hit = existing.find((e) => e.periodStart && e.periodEnd && e.periodStart <= issue.periodEnd && issue.periodStart <= e.periodEnd);
    if (hit) out.push(`期間和「${hit.label}」（${periodText(hit)}）重疊`);
  }
  return out;
}

function prefill() {
  const base = { ...cur.item, issues: allIssues() };
  const s = nextIssueSuggestion(base);
  const set = (id, val) => { /** @type {HTMLInputElement} */ ($(id)).value = val ?? ''; };
  set('#rep-label', s?.label ?? ''); set('#rep-year', s?.year ?? String(new Date().getFullYear())); set('#rep-week', s?.week ?? '');
  set('#rep-start', s?.periodStart ?? ''); set('#rep-end', s?.periodEnd ?? ''); set('#rep-url', ''); set('#rep-note', '');
  /** @type {HTMLElement} */ ($('#rep-week-f')).hidden = cur.item.frequency !== 'weekly';
  pickedFile = null; /** @type {HTMLInputElement} */ ($('#rep-file')).value = '';
  $('#rep-problems').innerHTML = '';
  $('#rep-sugg-h').textContent = s ? `已依上一期與出刊頻率（${FREQUENCIES[cur.item.frequency]}）預填：${s.label}，${periodText(s)}。確認後放檔案即可。` : '這個系列不定期出刊，請自己填期別與期間。';
}

function paintCurrent() {
  const it = cur.item;
  const last = latestIssue({ issues: allIssues() });
  const st = it.seriesState ?? 'active';
  $('#rep-cur').innerHTML = `<p><strong>${esc(it.title)}</strong>・${esc(FREQUENCIES[it.frequency] ?? '')}・${esc(cur.unitName)}・共 ${it.issues.length} 期・目前「${esc(SERIES_STATES[st])}」</p>${last ? `<p>最新一期：${esc(last.label)}${last.periodStart ? `（${esc(periodText(last))}）` : ''}</p>` : ''}${it.stateNote ? `<p class="adm-muted">${esc(it.stateNote)}</p>` : ''}`;
}

function paintPending() {
  const box = $('#rep-pending');
  box.innerHTML = pending.length
    ? `<ul class="adm-list">${pending.map((p, n) => `<li><strong>${esc(p.issue.label)}</strong>${p.issue.periodStart ? `（${esc(periodText(p.issue))}）` : ''}・${p.file ? `PDF ${esc(p.file.name)}，${Math.ceil(p.file.bytes.length / 1024)} KB` : `<code>${esc(p.issue.fileUrl)}</code>`} <button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" data-rm="${n}">移除<span class="sr-only">：${esc(p.issue.label)}</span></button></li>`).join('')}</ul>`
    : '<p class="adm-muted">還沒有加入任何一期。</p>';
  for (const b of $$('[data-rm]', box)) b.addEventListener('click', () => { pending.splice(Number(b.getAttribute('data-rm')), 1); refresh(); $('#rep-label').focus(); });
}

function paintPreview() {
  const it = cur.item;
  const list = allIssues();
  const last = list[0];
  const box = $('#rep-preview');
  if (!last) { box.innerHTML = ''; return; }
  const isNew = (i) => pending.some((p) => p.issue === i);
  const recent = list.slice(0, it.frequency === 'weekly' ? 8 : 4);
  box.innerHTML = `<p class="adm-muted">前台「最新一期」卡片與清單會長這樣（新加入的期別標「新」）：</p>
    <div class="c-rep-latest"><p class="c-rep-latest__k">最新一期</p><p class="c-rep-latest__t">${esc(last.label)}</p>${last.periodStart ? `<p class="c-rep-latest__p">涵蓋 ${esc(periodText(last))}</p>` : ''}${last.note ? `<p class="c-rep-latest__note">${esc(last.note)}</p>` : ''}</div>
    <ul class="c-rep-list">${recent.map((i) => `<li>${esc(i.label)} <span class="adm-muted">${esc(shortPeriod(i))}</span>${isNew(i) ? ' <span class="adm-badge adm-badge--ok">新</span>' : ''}</li>`).join('')}</ul>`;
}

function dirty() { return pending.length > 0 || stateVal() !== (cur.item.seriesState ?? 'active') || (stateVal() !== 'active' && /** @type {HTMLInputElement} */ ($('#rep-statenote')).value.trim() !== (cur.item.stateNote ?? '')); }

function refresh() {
  paintCurrent(); paintPending(); paintPreview();
  const st = stateVal();
  const note = /** @type {HTMLInputElement} */ ($('#rep-statenote')).value.trim();
  const stateOk = st === 'active' || !!note;
  const ok = dirty() && stateOk;
  /** @type {HTMLButtonElement} */ ($('#rep-dl')).disabled = !ok;
  for (const b of [$('#gw-save'), $('#gw-submit')]) if (b) /** @type {HTMLButtonElement} */ (b).disabled = !ok;
  $('#rep-msg').textContent = !stateOk ? `出刊狀態是「${SERIES_STATES[st]}」，請填原因（民眾會看到）。` : ok ? `可以儲存或送審：新增 ${pending.length} 期${st !== (cur.item.seriesState ?? 'active') ? `，狀態改為「${SERIES_STATES[st]}」` : ''}。` : '加入至少一期，或改了出刊狀態，才能送審。';
}

function fill() {
  if (!cur) return;
  pending = [];
  const st = cur.item.seriesState ?? 'active';
  for (const r of /** @type {HTMLInputElement[]} */ ($$('input[name="rep-state"]'))) r.checked = r.value === st;
  /** @type {HTMLInputElement} */ ($('#rep-statenote')).value = cur.item.stateNote ?? '';
  prefill(); refresh();
}

async function pickFile(file) {
  if (!file) return;
  const box = $('#rep-problems');
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { box.innerHTML = '<div class="adm-box adm-box--err" role="alert">只收 PDF 檔。</div>'; return; }
  if (file.size > 30 * 1024 * 1024) { box.innerHTML = '<div class="adm-box adm-box--err" role="alert">檔案超過 30 MB，請先壓縮或分冊。</div>'; return; }
  const bytes = new Uint8Array(await file.arrayBuffer());
  pickedFile = { name: '', bytes, sha256: await sha256Hex(bytes), orig: file.name };
  box.innerHTML = `<div class="adm-box adm-box--ok" role="status">已選擇「${esc(file.name)}」（${Math.ceil(file.size / 1024)} KB），按「加入這一期」。</div>`;
}

function add() {
  const issue = formIssue();
  const probs = addProblems(issue, allIssues());
  const box = $('#rep-problems');
  if (probs.length) {
    box.innerHTML = `<div class="adm-box adm-box--err" role="alert"><strong>這一期還有 ${probs.length} 個問題</strong><ul class="adm-list">${probs.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>`;
    box.focus();
    return;
  }
  const entry = { issue };
  if (srcMode() === 'upload' && pickedFile) entry.file = { name: fileNameFor(issue), bytes: pickedFile.bytes, sha256: pickedFile.sha256 };
  pending.push(entry);
  refresh(); prefill();
  box.innerHTML = `<div class="adm-box adm-box--ok" role="status">已加入「${esc(issue.label)}」。下一期已預填，要補登可以繼續加。</div>`;
}

$('#rep-pick')?.addEventListener('change', (e) => { cur = rows.find((r) => r.item.id === /** @type {HTMLSelectElement} */ (e.target).value) ?? cur; orig = structuredClone(cur.item); savedVersion = null; fill(); document.dispatchEvent(new CustomEvent('adm:gw-target')); });
for (const r of $$('input[name="rep-src"]')) r.addEventListener('change', () => { const up = srcMode() === 'upload'; /** @type {HTMLElement} */ ($('#rep-drop')).hidden = !up; /** @type {HTMLElement} */ ($('#rep-url-f')).hidden = up; });
for (const r of $$('input[name="rep-state"]')) r.addEventListener('change', refresh);
$('#rep-statenote')?.addEventListener('input', refresh);
$('#rep-file')?.addEventListener('change', (e) => pickFile(/** @type {HTMLInputElement} */ (e.target).files?.[0]));
$('#rep-add')?.addEventListener('click', add);
$('#rep-reset')?.addEventListener('click', () => { fill(); $('#rep-msg').textContent = '已清除這次的修改。'; });
$('#rep-dl')?.addEventListener('click', () => downloadText(`${cur.item.slug}.json`, `${JSON.stringify(exported(), null, 2)}\n`));
const drop = $('#rep-drop');
if (drop) {
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('is-over'); pickFile(e.dataTransfer?.files?.[0]); });
}
fill();

initPublishGateway({
  exportObj: () => exported(),
  exportExtra: () => ({ files: pending.filter((p) => p.file).map((p) => ({ name: p.file.name, base64: b64(p.file.bytes) })) }),
  getContentId: () => cur?.item?.id ?? '',
  loadItem: (item, meta = {}) => { if (item?.id) { cur = { ...(rows.find((r) => r.item.id === item.id) ?? cur), item }; orig = structuredClone(item); if (meta.contentHash) savedVersion = { id: item.id, hash: meta.contentHash }; fill(); } },
  fieldInput: { issues: '#rep-label', stateNote: '#rep-statenote', seriesState: '#rep-statenote', assets: '#rep-file' },
  getBaseHash: () => (savedVersion?.id === cur?.item?.id ? savedVersion.hash : contentVersion(orig)),
  getEditTarget: () => (cur ? { id: cur.item.id, type: 'reportseries', version: contentVersion(orig) } : null),
  // 網站上有更新的版本（同事剛加了一期）：以最新版為底，再把這次新增的期別疊上去；重複的期別在 addProblems 擋
  reloadLatest: (latest) => {
    cur = { ...cur, item: structuredClone(latest) }; orig = structuredClone(latest);
    const dup = pending.filter((p) => latest.issues.some((e) => e.label === p.issue.label));
    pending = pending.filter((p) => !dup.includes(p));
    refresh();
    return { theirs: ['issues'], mine: pending.length ? ['issues'] : [], conflicts: dup.map((p) => ({ label: `期別「${p.issue.label}」`, yours: '同事已經加了這一期，你的這一筆已移除' })) };
  },
  downloadName: () => `${cur?.item?.slug}.json`,
  onSaved: (sub) => { if (sub?.contentHash) savedVersion = { id: sub.contentId, hash: sub.contentHash }; $('#rep-msg').textContent = sub?.status === 'published' ? '已上線（下次建置生效）。' : '已存到閘道。'; },
});
window.__admPeriodic = { exported, addProblems, fileNameFor, get pending() { return pending; } }; // 供自動化測試
