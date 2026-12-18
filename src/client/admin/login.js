// /admin/login/：示範登入（第十八輪）。選示範帳號＝模擬機關 SSO 回傳身分；自訂身分給測試用。登入後導回 ?next=（限站內 /admin/ 路徑）。
import { $, $$, esc, url, base, readEmbedded, login, logout, audit, getSession, getAudit, store, fmtDT, unitLabel } from './common.js';
import { sessionProblem, roleLabels, hasConsent, CONSENT_VERSION } from './auth-rules.js';
import { detectGateway } from './gateway-client.js';

const accounts = readEmbedded('lg-accounts', []);
const unitNames = readEmbedded('lg-units', {});
const uName = (id) => unitNames[id] ?? unitLabel(id);
const params = new URLSearchParams(location.search);
/** 只接受站內後台路徑，避免開放式轉址（open redirect） */
function safeNext() {
  const n = params.get('next') ?? '';
  let p = n;
  try { if (/^https?:/i.test(n)) p = new URL(n).pathname; } catch { p = ''; }
  if (base && p.startsWith(base)) p = p.slice(base.length);
  return /^\/admin\/(?!login)/.test(p) ? p : '/admin/mine/';
}
const next = safeNext();
const note = $('#lg-next-note');
if (note && params.get('next')) note.textContent = `登入後回到 ${next}`;

/* 第九十二輪（BE-05）：第一次登入（或規範改版後）先同意使用規範才進後台。
 * 原生 <dialog> showModal：焦點自動留在對話框內、Esc 等同不同意；同意紀錄存本機並寫稽核，有閘道時同時送 POST /consent 寫進正式稽核。 */
const CONSENT_KEY = 'cdc.admin.consent';
function askConsent(s) {
  return new Promise((resolve) => {
    const dlg = /** @type {HTMLDialogElement|null} */ ($('#lg-consent'));
    if (!dlg || typeof dlg.showModal !== 'function') { resolve(true); return; }
    const ok = /** @type {HTMLInputElement} */ ($('#lg-consent-ok'));
    const err = $('#lg-consent-err');
    ok.checked = false; err.hidden = true;
    const form = $('#lg-consent-form');
    const onSubmit = (e) => {
      const v = e.submitter?.value;
      if (v === 'agree' && !ok.checked) { e.preventDefault(); err.hidden = false; ok.focus(); return; }
    };
    form.addEventListener('submit', onSubmit);
    dlg.addEventListener('close', function done() {
      dlg.removeEventListener('close', done); form.removeEventListener('submit', onSubmit);
      const agreed = dlg.returnValue === 'agree' && ok.checked;
      if (agreed) {
        const all = store.get(CONSENT_KEY, {}) ?? {};
        all[s.sub] = { version: CONSENT_VERSION, at: new Date().toISOString() };
        store.set(CONSENT_KEY, all);
        audit('consent', s, `使用規範 ${CONSENT_VERSION}`);
        detectGateway().then((g) => g?.user && g.post('/consent', { version: CONSENT_VERSION, agree: true })).catch(() => {});
      }
      resolve(agreed);
    });
    dlg.returnValue = '';
    dlg.showModal();
  });
}
const needConsent = (s) => !hasConsent(store.get(CONSENT_KEY, {}), s?.sub);

async function go(s) {
  if (needConsent(s) && !(await askConsent(s))) { logout('未同意後台使用規範'); return; }
  const btn = $('#lg-sso-btn');
  if (btn) { btn.disabled = true; btn.textContent = `已登入：${s.name}，前往後台…`; }
  setTimeout(() => { location.href = url(next); }, 250);
}

$('#lg-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const sub = new FormData(e.target).get('acct');
  const acct = accounts.find((a) => a.sub === sub);
  if (!acct) return;
  const s = login(acct, 'sso-demo');
  if (s) go(s);
});
$('#lg-manual-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const roles = $$('input[name="role"]:checked', e.target).map((i) => i.value);
  const s = login({ name: $('#lg-name').value, unit: $('#lg-unit').value, roles, title: '示範' }, 'manual-demo');
  // 第一百零九輪（#258）：原本用 alert()；改成表單內的錯誤訊息（role=alert）並把焦點放回第一個角色勾選框
  const err = $('#lg-manual-err');
  if (!s) { if (err) err.hidden = false; $('input[name="role"]', e.target)?.focus(); return; }
  if (err) err.hidden = true;
  go(s);
});

// 稽核表
const KIND = { login: '登入', logout: '登出', denied: '拒絕存取', 'unit-switch': '切換視角', expired: '階段失效' };
function paintAudit() {
  const rows = getAudit().slice().reverse();
  const tb = $('#lg-audit-table tbody'); const empty = $('#lg-audit-empty');
  if (!tb) return;
  tb.innerHTML = rows.map((r) => `<tr><td>${esc(fmtDT(r.at))}</td><td>${esc(KIND[r.kind] ?? r.kind)}</td><td>${esc(r.name ?? '—')}</td><td>${esc(r.unit ? uName(r.unit) : '—')}</td><td>${esc(r.detail)}</td></tr>`).join('');
  if (empty) empty.hidden = rows.length > 0;
  $('#lg-audit-table').closest('.adm-tablewrap').hidden = rows.length === 0;
}
paintAudit();
document.addEventListener('adm:audit', paintAudit);
$('#lg-audit-clear')?.addEventListener('click', () => { if (confirm('清除本機稽核紀錄？（正式環境不允許使用者刪稽核）')) { store.del('cdc.admin.audit'); paintAudit(); } });

// 已登入就直接進去（避免重複登入）
// 第一百零九輪（#258）：這段原本放在檔案前面，比 needConsent／CONSENT_KEY 的宣告早執行（const 的暫時死區），
// 已登入再開登入頁會丟「Cannot access … before initialization」，後面的表單與稽核處理器都沒註冊。
// 現在放在所有宣告與事件註冊之後：表單、改用其他身分、稽核表都先可用，再處理既有工作階段。
const cur = getSession();
if (cur && !sessionProblem(cur)) {
  const name = $('#adm-who-name'); if (name) name.textContent = `${cur.name} · 已登入`;
  const role = $('#adm-who-role'); if (role) role.textContent = `${uName(cur.unit)} · ${roleLabels(cur).join('、')}`;
  const box = document.createElement('p'); box.className = 'adm-login__already';
  box.innerHTML = `你已以 <strong>${esc(cur.name)}</strong> 登入。<a class="adm-btn adm-btn--ghost" href="${url(next)}">繼續到後台</a> <button type="button" class="adm-btn adm-btn--ghost" id="lg-switch">改用其他身分（先登出）</button>`;
  $('.adm-pagehead')?.after(box);
  $('#lg-switch')?.addEventListener('click', () => { import('./common.js').then((m) => m.logout('改用其他身分')); });
  if (needConsent(cur)) go(cur);
}
