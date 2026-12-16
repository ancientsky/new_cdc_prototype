// @ts-check
// 受聘僱外國人定期健檢日期查詢（第九十輪）：選身分別 → 起計日 → 三張時間軸卡片＋行事曆檔。
// 無障礙：身分別是原生 radio（整張卡是 label）；錯誤訊息掛在 aria-describedby 並設 aria-invalid，焦點回到日期欄；
// 算出結果後焦點移到結果區（tabindex=-1，標題念出「3. 定期健檢時程」），每張卡的狀態有文字，不只靠顏色。
// 今天用瀏覽器的真實日期（這是給真人用的計算機，不跟示範資料凍結日）。
import { parseDate, fhcSchedule, baseProblem, fhcIcs, FHC_CATEGORIES } from './fhc-rules.js';

const form = /** @type {HTMLFormElement|null} */ (document.querySelector('[data-fhc]'));
if (form) {
  const T = JSON.parse(form.dataset.fhcT ?? '{}');
  // k：本頁短名稱（row、st_now…），模板從頁面專用字串轉來，不進全站 i18n 檔
  const t = (k, vars = {}) => String(T[k] ?? k).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');
  const $ = (sel) => /** @type {HTMLElement} */ (form.querySelector(sel));
  const dateBox = $('[data-fhc-date]');
  const domestic = $('[data-fhc-domestic]');
  const out = $('[data-fhc-out]');
  const list = $('[data-fhc-list]');
  const warn = $('[data-fhc-warn]');
  const err = $('[data-fhc-err]');
  const input = /** @type {HTMLInputElement} */ ($('#fhc-d'));
  const label = $('[data-fhc-label]');
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const slash = (s) => s.replace(/-/g, '/');
  let rows = [];
  let base = '';
  form.hidden = false;

  const cat = () => /** @type {HTMLInputElement|null} */ (form.querySelector('input[name="cat"]:checked'))?.value ?? '';
  const showCat = () => {
    const c = cat();
    const def = FHC_CATEGORIES[c];
    dateBox.hidden = !def?.periodic;
    domestic.hidden = c !== 'skilled-domestic';
    if (def?.base) label.textContent = t(def.base === 'entry' ? 'base_entry' : 'base_permit');
    if (!def?.periodic) out.hidden = true;
  };
  const setErr = (msg) => {
    err.textContent = msg;
    if (msg) { input.setAttribute('aria-invalid', 'true'); input.focus(); } else input.removeAttribute('aria-invalid');
  };

  const render = (push) => {
    const d = parseDate(input.value);
    const p = baseProblem(d, today);
    if (p === 'format' || p === 'future') { setErr(t(p === 'format' ? 'err_format' : 'err_future')); out.hidden = true; return; }
    setErr('');
    base = /** @type {string} */ (d);
    rows = fhcSchedule(base, today);
    warn.hidden = !rows.every((r) => r.status === 'done');
    warn.textContent = t('warn_old');
    list.textContent = '';
    for (const r of rows) {
      const li = document.createElement('li');
      li.className = `c-fhc__card c-fhc__card--${r.status}`;
      const head = document.createElement('p');
      head.className = 'c-fhc__cardhead';
      const name = document.createElement('strong');
      name.textContent = t('row', { n: r.months });
      const pill = document.createElement('span');
      pill.className = 'c-fhc__pill';
      pill.textContent = t(`st_${r.status}`);
      head.append(name, ' ', pill);
      const win = document.createElement('p');
      win.className = 'c-fhc__win';
      win.textContent = t('window', { start: slash(r.start), end: slash(r.end) });
      li.append(head, win);
      const left = r.status === 'now' ? t('until_end', { n: r.daysToEnd }) : r.status === 'next' || r.status === 'later' ? t('until_start', { n: r.daysToStart }) : '';
      if (left) { const c = document.createElement('p'); c.className = 'c-fhc__count'; c.textContent = left; li.append(c); }
      list.append(li);
    }
    out.hidden = false;
    if (push) out.focus(); // 網址帶入時不搶焦點
    if (push) { const u = new URL(location.href); u.searchParams.set('cat', cat()); u.searchParams.set('d', base); history.replaceState(null, '', u); }
  };

  for (const r of form.querySelectorAll('input[name="cat"]')) r.addEventListener('change', showCat);
  form.addEventListener('submit', (e) => { e.preventDefault(); render(true); });
  $('[data-fhc-print]').addEventListener('click', () => print());
  $('[data-fhc-ics]').addEventListener('click', () => {
    if (!rows.length) return;
    const ics = fhcIcs(base, rows, { title: t('title'), labels: rows.map((r) => t('row', { n: r.months })), stamp: `${today.replace(/-/g, '')}T000000Z`, url: location.href });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = `health-check-${base}.ics`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  // 網址帶入（?cat=second-class&d=2025-01-01）：書籤、分享
  const q = new URLSearchParams(location.search);
  const qc = q.get('cat');
  if (qc && FHC_CATEGORIES[qc]) {
    const r = /** @type {HTMLInputElement|null} */ (form.querySelector(`input[name="cat"][value="${qc}"]`));
    if (r) { r.checked = true; showCat(); }
    const qd = parseDate(q.get('d'));
    if (qd && FHC_CATEGORIES[qc].periodic) { input.value = qd; render(false); }
  }
}
