// @ts-check
// 院所名單頁的篩選（第八十八輪）：沒有 JS 時整張表都在；有 JS 才顯示縣市／服務篩選與「列印／存成 PDF」。
// 只切換 <tr hidden>，不重畫表格：螢幕閱讀器的表格導覽、瀏覽器的頁內搜尋都照常；列印時隱藏的列不印（subscribe.css 列印樣式）。
// 篩選條件寫進網址（?county=臺北市&service=mpox-selfpay&q=慈濟），可以分享、重新整理不會掉。
// 網址沒指定縣市時，帶入民眾在本站選過的「我的縣市」（第八十輪 county-pref.js），並說明可以改回全部。
import { getCounty } from './county-pref.js';

const form = /** @type {HTMLFormElement|null} */ (document.querySelector('[data-fac-filter]'));
const table = document.querySelector('[data-fac-table]');
if (form && table) {
  const rows = /** @type {HTMLTableRowElement[]} */ ([...table.querySelectorAll('tbody tr')]);
  const live = form.querySelector('[data-fac-live]');
  const empty = document.querySelector('[data-fac-empty]');
  const county = /** @type {HTMLSelectElement} */ (form.querySelector('#fac-county'));
  const boxes = /** @type {HTMLInputElement[]} */ ([...form.querySelectorAll('input[name="service"]')]);
  const q = /** @type {HTMLInputElement} */ (form.querySelector('#fac-q'));
  const mine = /** @type {HTMLElement|null} */ (form.querySelector('[data-fac-mine]'));
  const params = new URLSearchParams(location.search);
  const has = (v) => !!v && [...county.options].some((o) => o.value === v);
  if (has(params.get('county'))) county.value = params.get('county') ?? '';
  else if (!params.has('county')) {
    const pref = getCounty()?.name;
    if (has(pref) && mine) { county.value = pref; mine.hidden = false; mine.textContent = `已依你在本站選的縣市（${pref}）篩選；要看全國請在「縣市」選「全部縣市」。`; }
  }
  if (q) q.value = params.get('q') ?? '';
  for (const b of boxes) b.checked = params.getAll('service').includes(b.value);

  const apply = (announce) => {
    const want = boxes.filter((b) => b.checked).map((b) => b.value);
    const words = (q?.value ?? '').trim().replace(/台/g, '臺').split(/\s+/).filter(Boolean);
    let n = 0;
    for (const r of rows) {
      const svc = (r.dataset.services ?? '').split(' ');
      const hay = (r.dataset.q ?? '').replace(/台/g, '臺');
      const ok = (!county.value || r.dataset.county === county.value) && want.every((s) => svc.includes(s)) && words.every((w) => hay.includes(w));
      r.hidden = !ok;
      if (ok) n++;
    }
    if (empty) empty.hidden = n > 0;
    if (live) live.textContent = n === rows.length ? `共 ${n} 家` : `符合條件 ${n} 家（共 ${rows.length} 家）`;
    if (!announce) live?.setAttribute('aria-live', 'polite');
    const sp = new URLSearchParams();
    if (county.value) sp.set('county', county.value);
    for (const s of want) sp.append('service', s);
    if (words.length) sp.set('q', words.join(' '));
    history.replaceState(null, '', `${location.pathname}${sp.size ? `?${sp}` : ''}${location.hash}`);
  };
  let timer = 0;
  form.addEventListener('change', () => { if (mine) mine.hidden = true; apply(true); });
  // 打字時等 300 ms 再篩，螢幕閱讀器才不會每個字都念一次筆數
  q?.addEventListener('input', () => { clearTimeout(timer); timer = window.setTimeout(() => apply(true), 300); });
  form.addEventListener('submit', (e) => e.preventDefault());
  form.hidden = false;
  apply(false);

  const print = /** @type {HTMLButtonElement|null} */ (document.querySelector('[data-fac-print]'));
  if (print) { print.hidden = false; print.addEventListener('click', () => window.print()); }
}
