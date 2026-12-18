// /admin/volunteers/ 母語志工校閱（第一百一十三輪；docs/volunteer-translation.md §6、guide-staff §68）。
// 志工狀態：示範站讀這個瀏覽器在 /volunteer/ 的 localStorage（同一個 volunteer-service.js）；正式版改讀志工服務的 API（§7）。
// 核可：有寫入閘道 ⇒ 讀網站上的現行內容（/current）、寫回譯文（applyFinal）、送審（/submit，四眼原則照舊）；
//      沒有閘道 ⇒ 只在畫面上示範「會送出什麼」，並把任務標成已上線（示範）。
// AI 回譯：有閘道 ⇒ POST /ai/back-translate；沒有 ⇒ 說明正式環境才有。畫面一律 textContent。
import { $, audit, getSession, url, toCSV, downloadText, today } from './common.js';
import { detectGateway, el, clear, errorText } from './gateway-client.js';
import { createVolunteerService, demoSeed, STORE_KEY } from '../volunteer-service.js';
import { STATE_LABEL, QA_LABEL, qaCheck, applyFinal, changedKeys, canStaffDecide, canManageVolunteers, canStaffResolve, contribution } from '../volunteer-rules.js';

const LANG_NAME = { en: '英文', ja: '日文', tl: '他加祿文', vi: '越南文', id: '印尼文', th: '泰文' };
const TONE = { 'unit-review': 'warn', ready: 'info', dispute: 'bad', published: 'ok' };

const load = () => { try { const s = localStorage.getItem(STORE_KEY); return s ? JSON.parse(s) : null; } catch { return null; } };
const save = (d) => { try { localStorage.setItem(STORE_KEY, JSON.stringify(d)); } catch { /* ignore */ } };
if (!load()) save(demoSeed(new Date().toISOString()));

let gw = null;
let index = null, glossary = [];
const items = new Map();
const metaOf = new Map();
const svc = createVolunteerService({ load, save, catalog: (id) => items.get(id) ?? (metaOf.has(id) ? { ...metaOf.get(id), segments: [] } : null) });
const fetchJson = async (p) => { const r = await fetch(url(`/v1/volunteer/${p}`), { cache: 'no-cache' }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
async function loadItem(id) {
  if (items.has(id)) return items.get(id);
  const m = metaOf.get(id);
  if (!m) return null;
  const j = await fetchJson(`items/${m.lang}/${m.itemId}.json`);
  items.set(id, j);
  return j;
}

/* ───────── 待確認清單 ───────── */
function whyNot(task) {
  const s = getSession();
  if (task.tier === 1) return `一級內容要由權責單位（${task.ownerName ?? task.owner}）的科長確認`;
  return s?.roles?.includes('reviewer') ? `要權責單位（${task.ownerName ?? task.owner}）或公關室` : '要複核者或內容總編輯';
}
function renderQueue() {
  const tb = clear($('#vol-queue tbody'));
  const q = svc.queue();
  const s = getSession();
  const stats = clear($('#vol-stats'));
  const n = (st) => q.filter((t) => t.state === st).length;
  for (const [label, v, tone] of [['待權責單位確認', n('unit-review'), 'warn'], ['待上架（二級）', n('ready'), 'info'], ['意見不同待裁決', n('dispute'), 'bad'], ['志工人數', svc.roster().length, 'ok']]) stats.append(el('div', { class: `adm-stat adm-stat--${tone}` }, el('p', { class: 'adm-stat__label', text: label }), el('p', { class: 'adm-stat__value', text: String(v) })));
  if (!q.length) { tb.append(el('tr', {}, el('td', { colspan: '7', class: 'adm-empty', text: '目前沒有待確認的譯文。到母語志工頁，用示範志工校閱一個任務（例如 V-0004 Mai），再換 V-0001 Lan 複核，就會出現在這裡。' }))); return; }
  for (const t of q) {
    const m = metaOf.get(t.id) ?? {};
    const task = { ...t, tier: m.tier, owner: m.owner, ownerName: m.ownerName };
    const ok = t.state === 'dispute' ? canStaffResolve(s, task) : canStaffDecide(s, task);
    tb.append(el('tr', {},
      el('td', {}, el('span', { text: m.title ?? t.itemId })),
      el('td', { text: LANG_NAME[t.lang] ?? t.lang }),
      el('td', { text: m.tier === 1 ? '一級（醫療重點）' : '二級' }),
      el('td', { text: m.ownerName ?? '' }),
      el('td', {}, el('span', { class: `adm-badge adm-badge--${TONE[t.state] ?? 'gray'}`, text: STATE_LABEL[t.state] })),
      el('td', { text: [t.reviewBy, t.checkBy].filter(Boolean).join('、') }),
      el('td', {}, ok ? el('button', { type: 'button', class: 'adm-btn adm-btn--sm', text: t.state === 'dispute' ? '代為裁決' : '確認', 'data-open': t.id }) : el('span', { class: 'adm-muted', text: whyNot(task) }))));
  }
}

/* ───────── 逐段比對 ───────── */
let cur = null;
async function openDetail(id) {
  const item = await loadItem(id);
  const t = svc.queue().find((x) => x.id === id);
  if (!item || !t) return;
  const m = metaOf.get(id);
  cur = { id, item, task: t, back: new Map() };
  const box = $('#vol-detail');
  box.hidden = false;
  $('#vol-d-h').textContent = `${item.title}（${LANG_NAME[item.lang]}）`;
  $('#vol-d-meta').textContent = `${m.tier === 1 ? '一級內容：請確認意思沒有改變' : '二級內容'} · 權責單位 ${m.ownerName ?? ''} · 校閱 ${t.reviewBy ?? '—'}、複核 ${t.checkBy ?? '—'}`;
  $('#vol-decide').hidden = t.state === 'dispute';
  $('#vol-resolve').hidden = t.state !== 'dispute';
  $('#vol-decide-msg').textContent = ''; $('#vol-resolve-msg').textContent = ''; $('#vol-back-msg').textContent = '';
  renderSegs();
  $('#vol-d-h').focus();
}
function finalOf(seg) { return cur.task.final?.[seg.key] ?? seg.machine; }
function renderSegs() {
  const tb = clear($('#vol-segs tbody'));
  const disputes = new Set(cur.task.disputes ?? []);
  const changed = new Set(changedKeys(cur.item.segments, cur.task.final ?? {}));
  for (const seg of cur.item.segments) {
    const isD = disputes.has(seg.key);
    if (cur.task.state === 'dispute' && !isD) continue;
    const vol = isD
      ? el('fieldset', { class: 'adm-fieldset' }, el('legend', { text: '選一個版本' }),
        ...[['a', '校閱者', cur.task.review?.[seg.key]?.v === 'fix' ? cur.task.review[seg.key].text : seg.machine], ['b', '複核者', cur.task.check?.[seg.key]?.text ?? '']].map(([v, who, text]) =>
          el('label', { class: 'adm-check' }, el('input', { type: 'radio', name: `res-${seg.key}`, value: v }), el('span', { text: `${who}：` }), el('span', { lang: cur.item.lang, text }))))
      : el('div', {}, changed.has(seg.key) ? el('span', { class: 'adm-badge adm-badge--info', text: '志工有修改' }) : el('span', { class: 'adm-badge adm-badge--gray', text: '維持機器翻譯' }), el('p', { lang: cur.item.lang, text: finalOf(seg) }));
    const warns = qaCheck({ source: seg.source, machine: seg.machine, text: finalOf(seg), lang: cur.item.lang, glossary });
    const back = cur.back.get(seg.key);
    const checks = el('div', {},
      warns.length ? el('ul', { class: 'adm-text-warn' }, warns.map((w) => el('li', { text: `${QA_LABEL[w.code] ?? w.code}${w.detail ? `：${w.detail}` : ''}` }))) : el('p', { class: 'adm-muted', text: '自動檢查：沒有問題' }),
      back ? el('div', {}, el('p', { text: `回譯：${back.backTranslation || '（無）'}` }), back.differences.length ? el('ul', { class: 'adm-text-warn' }, back.differences.map((d) => el('li', { text: d }))) : el('p', { class: 'adm-muted', text: '回譯沒有發現意思差異' })) : null);
    tb.append(el('tr', {}, el('th', { scope: 'row', text: seg.label }), el('td', { lang: 'zh-TW', text: seg.source ?? '（無對應欄位）' }), el('td', { lang: cur.item.lang, text: seg.machine }), el('td', {}, vol), el('td', {}, checks)));
  }
}

async function backTranslate() {
  const msg = $('#vol-back-msg');
  if (!gw) { msg.textContent = '示範站沒有後台服務，無法回譯。正式環境由機關的模型服務把志工版本翻回中文，並逐段列出和原文意思不同的地方（docs/volunteer-translation.md §6）。'; return; }
  const segs = cur.item.segments.filter((s) => changedKeys(cur.item.segments, cur.task.final ?? {}).includes(s.key) || cur.item.tier === 1).slice(0, 60);
  msg.textContent = `回譯中（${segs.length} 段）…`;
  const r = await gw.post('/ai/back-translate', { lang: cur.item.lang, segments: segs.map((s) => ({ key: s.key, source: s.source, text: finalOf(s) })) });
  if (!r.ok) { msg.textContent = errorText(r); return; }
  for (const it of r.data.items ?? []) cur.back.set(it.key, it);
  msg.textContent = r.data.note ?? `完成（${r.data.model || r.data.provider}）`;
  renderSegs();
}

async function decide(result) {
  const msg = $('#vol-decide-msg');
  const note = $('#vol-note').value.trim();
  const s = getSession();
  const m = metaOf.get(cur.id);
  if (!canStaffDecide(s, { tier: m.tier, owner: m.owner })) { msg.textContent = whyNot({ tier: m.tier, owner: m.owner, ownerName: m.ownerName }); return; }
  if (result === 'return') {
    const r = svc.decide(cur.id, { by: s?.sub ?? '', result, note });
    msg.textContent = r.ok ? '已退回，志工會在任務清單看到「退回重做」與你的附註。' : r.message;
    if (r.ok) { audit('volunteer-return', s, `${cur.id}：${note}`); renderQueue(); }
    return;
  }
  const reviewer = `母語志工 ${[cur.task.reviewBy, cur.task.checkBy].filter(Boolean).join('、')}${m.tier === 1 ? `；${m.ownerName ?? ''}確認` : ''}`;
  if (gw) {
    const c = await gw.get(`/current?contentId=${encodeURIComponent(cur.item.itemId)}&type=${encodeURIComponent(cur.item.type)}`);
    if (!c.ok) { msg.textContent = errorText(c); return; }
    const live = c.data.item;
    if (!live) { msg.textContent = '網站上找不到這筆內容（可能已下架或你沒有權限）。'; return; }
    if (cur.item.sourceHash && live.sourceHash && live.sourceHash !== cur.item.sourceHash) { msg.textContent = '志工校閱之後，中文原文已經改過：譯文可能對不上新的中文。請退回，讓志工依新版重看。'; return; }
    const { sourceHash, ...base } = live;
    const next = applyFinal(base, cur.item.lang, cur.task.final ?? {}, { date: today(), reviewer, sourceHash: sourceHash ?? cur.item.sourceHash });
    const r = await gw.post('/submit', { item: next, baseHash: c.data.contentHash, note: `母語志工校閱（${LANG_NAME[cur.item.lang]}）${note ? `：${note}` : ''}` });
    if (!r.ok) { msg.textContent = errorText(r); return; }
  }
  const r = svc.decide(cur.id, { by: s?.sub ?? '', result: 'publish', note });
  if (!r.ok) { msg.textContent = r.message; return; }
  audit('volunteer-publish', s, `${cur.id}（${reviewer}）`);
  msg.textContent = gw ? '已送審：譯文和其他修改一樣到「複核區」，另一位同事核准後上線。' : '示範站：已標成「已上線」。正式環境會把譯文寫回內容（languages 改為 reviewed、審稿人記志工代號），送進複核區。';
  renderQueue(); renderRoster();
}

function resolveSubmit() {
  const choice = {};
  for (const k of cur.task.disputes ?? []) { const v = document.querySelector(`input[name="res-${CSS.escape(k)}"]:checked`)?.value; if (v) choice[k] = v; }
  const r = svc.resolve(cur.id, getSession()?.sub ?? 'staff', { choice, staff: true });
  $('#vol-resolve-msg').textContent = r.ok ? `已裁決，任務改為「${STATE_LABEL[r.task.state]}」。` : r.message;
  if (r.ok) { audit('volunteer-resolve', getSession(), cur.id); renderQueue(); cur.task = svc.queue().find((x) => x.id === cur.id) ?? cur.task; }
}

/* ───────── 名冊 ───────── */
function renderRoster() {
  const tb = clear($('#vol-roster tbody'));
  const s = getSession();
  const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
  for (const v of svc.roster()) {
    const c = v.contribution;
    const btns = canManageVolunteers(s) ? el('div', { class: 'adm-actions' },
      el('button', { type: 'button', class: 'adm-btn adm-btn--sm adm-btn--ghost', text: v.appointed ? '取消召集人' : '指派召集人', 'data-appoint': v.vid }),
      el('button', { type: 'button', class: 'adm-btn adm-btn--sm adm-btn--ghost', text: v.suspended ? '恢復' : '停權', 'data-suspend': v.vid })) : el('span', { class: 'adm-muted', text: '公關室或資訊室管理' });
    tb.append(el('tr', {}, el('th', { scope: 'row', text: v.vid }), el('td', { text: `${v.nickname}${v.credit ? '' : '（不公開）'}${v.suspended ? '（停權）' : ''}` }), el('td', { text: v.langs.map((l) => LANG_NAME[l]).join('、') }), el('td', { text: `L${v.level}` }), el('td', { text: String(c.points) }), el('td', { text: `${c.segments}／${c.checks}` }), el('td', { text: pct(c.accuracy) }), el('td', { text: `${c.goldCaught}/${c.goldCaught + c.goldMissed}` }), el('td', { text: String(c.hours) }), el('td', {}, btns)));
  }
}
function exportCsv() {
  const ev = svc.events();
  const rows = [['志工代號', '暱稱', '公開致謝', '語言', '等級', '公式版本', '點數', '校閱段落', '複核段落', '修改被採用', '修改被推翻', '複核抓到', '裁決', '注意力檢查抓到', '注意力檢查漏掉', '看過字數', '時數（估）', '參與上線任務']];
  for (const v of svc.roster()) { const c = contribution(ev, v.vid); rows.push([v.vid, v.nickname, v.credit ? '是' : '否', v.langs.join(' '), `L${v.level}`, c.version, c.points, c.segments, c.checks, c.fixesKept, c.fixesOverruled, c.caughtInCheck, c.resolved, c.goldCaught, c.goldMissed, c.words, c.hours, c.published]); }
  downloadText(`volunteer-contribution-${today()}.csv`, toCSV(rows), 'text/csv');
  audit('volunteer-export', getSession(), `${rows.length - 1} 位`);
  $('#vol-roster-msg').textContent = `已匯出 ${rows.length - 1} 位志工的貢獻紀錄（不含聯絡方式）。`;
}

/* ───────── 啟動 ───────── */
document.addEventListener('click', (e) => {
  const b = e.target instanceof Element ? e.target.closest('button') : null;
  if (!b) return;
  if (b.dataset.open) openDetail(b.dataset.open);
  else if (b.dataset.appoint) { const v = svc.roster().find((x) => x.vid === b.dataset.appoint); svc.setVolunteer(v.vid, { appointed: !v.appointed }); audit('volunteer-appoint', getSession(), `${v.vid} ${v.appointed ? '取消' : '指派'}召集人`); renderRoster(); }
  else if (b.dataset.suspend) { const v = svc.roster().find((x) => x.vid === b.dataset.suspend); svc.setVolunteer(v.vid, { suspended: !v.suspended }); audit('volunteer-suspend', getSession(), `${v.vid} ${v.suspended ? '恢復' : '停權'}`); renderRoster(); }
});
$('#vol-back-btn').addEventListener('click', backTranslate);
$('#vol-close').addEventListener('click', () => { $('#vol-detail').hidden = true; cur = null; });
$('#vol-export').addEventListener('click', exportCsv);
$('#vol-decide').addEventListener('submit', (e) => { e.preventDefault(); decide(e.submitter?.dataset.result ?? 'publish'); });
$('#vol-resolve').addEventListener('submit', (e) => { e.preventDefault(); resolveSubmit(); });

(async () => {
  try {
    index = await fetchJson('index.json');
    glossary = await fetchJson('glossary.json').catch(() => []);
    for (const m of Object.values(index.langs).flat()) metaOf.set(m.id, m);
  } catch (e) { $('#vol-src').textContent = `讀不到志工任務清單（${e.message}）`; return; }
  // 待確認的任務先載段落（服務的 catalog 要同步取得）
  for (const t of svc.queue()) await loadItem(t.id).catch(() => null);
  gw = await detectGateway();
  if (gw?.user) {
    const box = clear($('#vol-src'));
    box.className = 'adm-box adm-box--ok';
    box.append(el('strong', { text: '已連上後台服務' }), '核可會讀網站上的現行內容、寫回譯文並送進複核區；AI 回譯由後台服務代呼叫模型。志工狀態目前仍是這個瀏覽器的示範資料（志工服務的 API 見 docs/volunteer-translation.md §7）。');
  } else gw = null;
  renderQueue();
  renderRoster();
})();
