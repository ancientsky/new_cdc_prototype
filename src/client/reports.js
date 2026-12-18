// @ts-check
// 定期報告系列頁（第八十九輪）：「找某一天的報告」與年份收合。
// 沒有 JS 時表單不出現（hidden），完整的期別清單照樣能用；有 JS 才顯示日期框。
// 找到的那一期：展開所在年份、加上醒目框，結果用 role=status 念出並附下載連結；焦點留在表單，鍵盤使用者不會被拉走。
// 第一百零九輪（ChatGPT Dot #257）：原本還會自動把畫面捲到清單裡的那一期——焦點留在表單、畫面卻跑到下面，
// 下一個 Tab 落到結果區的下載連結（在畫面外），鍵盤使用者看不到現在選到哪（WCAG 2.4.7）。
// 改成畫面不動（表單與結果都在眼前）；結果多一個「在清單中查看這一期」，使用者主動選才捲過去並把焦點移到那一期。
// 網址 ?d=2026-11-30 可分享（重新整理不會掉），#y2019 直接展開那一年。
const form = /** @type {HTMLFormElement|null} */ (document.querySelector('[data-rep-find]'));
const links = /** @type {HTMLAnchorElement[]} */ ([...document.querySelectorAll('a[data-s][data-e]')]).filter((a) => a.dataset.s && a.dataset.e);
const openYearOf = (el) => { const d = el.closest('details'); if (d) d.open = true; };

/** 涵蓋 d 的那一期；沒有就回 d 之後最近的一期 */
export function findIssue(list, d) {
  const hit = list.find((a) => (a.dataset.s ?? '') <= d && d <= (a.dataset.e ?? ''));
  if (hit) return { a: hit, exact: true };
  const after = list.filter((a) => (a.dataset.s ?? '') > d).sort((x, y) => String(x.dataset.s).localeCompare(String(y.dataset.s)))[0];
  return after ? { a: after, exact: false } : null;
}

if (form && links.length) {
  form.hidden = false;
  const input = /** @type {HTMLInputElement} */ (form.querySelector('#rep-date'));
  const out = /** @type {HTMLElement} */ (form.querySelector('[data-rep-out]'));
  const run = (d, push) => {
    for (const a of links) a.classList.remove('is-hit');
    out.textContent = '';
    if (!d) return;
    const r = findIssue(links, d);
    if (!r) { out.textContent = '這一天之後還沒有出刊的期別。'; return; }
    openYearOf(r.a);
    r.a.classList.add('is-hit');
    const msg = document.createElement('span');
    const span = r.a.dataset.s === r.a.dataset.e ? r.a.dataset.s : `${r.a.dataset.s}～${r.a.dataset.e}`;
    msg.textContent = r.exact ? `${r.a.dataset.l}（${span}）涵蓋這一天。` : `這一天沒有出刊；之後最近的一期是 ${r.a.dataset.l}（${span}）。`;
    const dl = document.createElement('a');
    dl.href = r.a.href;
    dl.textContent = `下載 ${r.a.dataset.l}`;
    const jump = document.createElement('button');
    jump.type = 'button'; jump.className = 'c-rep-find__jump';
    jump.textContent = '在清單中查看這一期';
    jump.addEventListener('click', () => {
      openYearOf(r.a);
      r.a.focus({ preventScroll: true });
      r.a.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
    out.append(msg, ' ', dl, ' ', jump);
    if (push) { const u = new URL(location.href); u.searchParams.set('d', d); history.replaceState(null, '', u); }
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); run(input.value, true); });
  const d0 = new URLSearchParams(location.search).get('d');
  if (d0 && /^\d{4}-\d{2}-\d{2}$/.test(d0)) { input.value = d0; run(d0, false); }
}

// #y2019：直接展開那一年（年份跳轉列連到收合的年份時）
const openHash = () => { const el = location.hash && document.getElementById(location.hash.slice(1)); if (el instanceof HTMLDetailsElement) el.open = true; };
addEventListener('hashchange', openHash);
openHash();
