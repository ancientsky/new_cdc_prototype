// /search/ 全文搜尋前端（第二十八輪）：Pagefind JS API 的薄殼。
// 為什麼不用 Pagefind 內建 UI（pagefind-ui.js）：內建 UI 約 +100 KB 的每頁預算、篩選介面不適合「年份／權責單位」這種值很多的條件、
// 計數朗讀與 320px 排版都要另外驗；自刻只有約 8 KB，全部用原生 form 控制項（checkbox／select），鍵盤與讀屏行為由瀏覽器負責。
// 載入策略：本檔很小（隨 /search/ 頁載入）；pagefind.js（含 WebAssembly）與索引分片在第一次搜尋時才由 import() 動態抓取，
// 所以不計入 js-budget（budget 只沿靜態 import 追，見 scripts/lib/js-budget.mjs 檔頭）。
// 網址參數：q、type（逗號分隔）、audience（逗號分隔）、unit、year、current（1＝只看現行內容，第三十三輪）、sort（new|old|空＝相關度）；/ask/ 的「用全文搜尋找…」連到 ?q=。
import { rankedSearch, despaceExcerpt, hasLongCjk, shorterQueries } from './search-query.js';
import { matchBestBets } from './search-bestbet.js';
import { maskPII } from './pii-mask.js';
import { urlSafeQuery } from './url-query.js';

const root = typeof document !== 'undefined' ? document.querySelector('[data-search]') : null;
if (root) init();

function init() {
  const T = (k, v) => (window.CDC?.t ? window.CDC.t(k, v) : k);
  const html = document.documentElement;
  const BASE = html.dataset.base || '';
  const LANG_PATH = html.dataset.langPath || '';
  const PAGE = 10;
  // 內容類型的顯示順序（不在表內的值排最後）；顯示字用 search.type.<code>
  const TYPE_ORDER = ['disease', 'vaccine', 'faq', 'news', 'letter', 'clarification', 'document', 'service', 'publication', 'article', 'labtest', 'research', 'media', 'topic', 'travel', 'glossary', 'page', 'job', 'tender'];
  const AUD_ORDER = ['public', 'professional'];
  const UNITS = (() => { try { return JSON.parse(root.dataset.units || '{}'); } catch { return {}; } })();
  // 第五十一輪：精選結果——疾病／疫苗名稱 → 一級頁面（建置時產生，src/templates/public/_bestbet.mjs）
  const BEST = (() => { try { return JSON.parse(root.dataset.bestbets || 'null'); } catch { return null; } })();

  const form = root.querySelector('#search-form');
  const input = root.querySelector('#search-q');
  const adv = root.querySelector('#search-adv');
  const statusEl = root.querySelector('#search-status');
  const list = root.querySelector('#search-results');
  const moreBtn = root.querySelector('#search-more');
  const emptyEl = root.querySelector('#search-empty');
  const sortSel = root.querySelector('#search-sort');
  const unitSel = root.querySelector('#search-unit');
  const yearSel = root.querySelector('#search-year');
  const currentCb = root.querySelector('#search-current');
  const fsType = root.querySelector('[data-filter="type"]');
  const fsAud = root.querySelector('[data-filter="audience"]');
  const bestEl = root.querySelector('#search-best');
  const bestList = root.querySelector('#search-best-list');

  let pfLoad = null;
  let optionsLoad = null;
  let runId = 0;
  let results = [];
  let shown = 0;
  let baseStatus = '';
  let featured = 0; // Pagefind 結果裡、已經放在精選結果卡的頁數（計數照算，清單不重複列）

  /* ───────── 狀態 ↔ 網址 ───────── */
  // 第一百輪（#226）：不適合放進網址的查詢（url-query.js 的 urlSafeQuery）只留在這個 Map（頁內記憶體）；
  // 歷史紀錄裡只放一個代號 { sq: 's3' }，上一頁／下一頁靠它找回查詢，重新整理後代號就找不到了（刻意的：不落地）。
  const memo = new Map();
  const priv = root.querySelector('[data-search-private]');
  const share = root.querySelector('[data-search-share]');
  const csv = (s) => (s ? s.split(',').filter(Boolean) : []);
  function readUrl() {
    const p = new URLSearchParams(location.search);
    return { q: (memo.get(history.state?.sq) ?? p.get('q') ?? '').trim(), type: csv(p.get('type')), audience: csv(p.get('audience')), unit: p.get('unit') ?? '', year: p.get('year') ?? '', current: p.get('current') === '1', sort: ['new', 'old'].includes(p.get('sort')) ? p.get('sort') : '' };
  }
  function readForm() {
    const checked = (name) => [...root.querySelectorAll(`input[type=checkbox][name="${name}"]:checked`)].map((c) => c.value);
    return { q: input.value.trim(), type: checked('type'), audience: checked('audience'), unit: unitSel.value, year: yearSel.value, current: !!currentCb?.checked, sort: sortSel.value };
  }
  /** 網址查詢字串（不含 q）；q 由呼叫端決定要不要放 */
  function filterParams(st) {
    const p = new URLSearchParams();
    if (st.type.length) p.set('type', st.type.join(','));
    if (st.audience.length) p.set('audience', st.audience.join(','));
    if (st.unit) p.set('unit', st.unit);
    if (st.year) p.set('year', st.year);
    if (st.current) p.set('current', '1');
    if (st.sort) p.set('sort', st.sort);
    return p;
  }
  const withQ = (p, q) => { const o = new URLSearchParams(); if (q) o.set('q', q); for (const [k, v] of p) o.append(k, v); return o.toString(); };
  function writeUrl(st, push) {
    const safe = urlSafeQuery(st.q);
    const fp = filterParams(st);
    // 網址、語言切換、中文版連結、「改用智慧查詢」連結都只帶可以留的查詢（遮蔽後）；其他查詢只在頁內
    const qs = withQ(fp, safe.keep ? safe.q : '');
    const href = `${location.pathname}${qs ? `?${qs}` : ''}`;
    let state = null;
    if (!safe.keep) { state = { sq: `s${memo.size + 1}` }; memo.set(state.sq, st.q); }
    try { history[push ? 'pushState' : 'replaceState'](state, '', href); } catch { /* 預覽／sandbox 環境不能改網址就算了 */ }
    const ask = root.querySelector('[data-search-ask]');
    if (ask) ask.href = `${BASE}${LANG_PATH}/ask/${safe.keep && safe.q ? `?q=${encodeURIComponent(safe.q)}` : ''}`;
    const zh = root.querySelector('[data-search-zh]');
    if (zh) zh.href = `${BASE}/search/${qs ? `?${qs}` : ''}`;
    // ui.js 在頁面載入時把當時的查詢字串接到語言切換連結後面；這裡跟著換成目前的（已最小化的）版本
    for (const a of document.querySelectorAll('a[data-lang-path][data-same="1"]')) { const u = new URL(/** @type {HTMLAnchorElement} */ (a).href); u.search = qs; /** @type {HTMLAnchorElement} */ (a).href = u.href; }
    if (priv) priv.hidden = safe.keep || !st.q;
    if (share) share.dataset.q = safe.keep ? '' : safe.q;
  }
  function applyToForm(st) {
    input.value = st.q;
    for (const c of root.querySelectorAll('input[type=checkbox][name="type"]')) c.checked = st.type.includes(c.value);
    for (const c of root.querySelectorAll('input[type=checkbox][name="audience"]')) c.checked = st.audience.includes(c.value);
    unitSel.value = st.unit;
    yearSel.value = st.year;
    if (currentCb) currentCb.checked = !!st.current;
    sortSel.value = st.sort;
  }
  const hasFilter = (st) => !!(st.type.length || st.audience.length || st.unit || st.year || st.current);

  /* ───────── Pagefind 載入（第一次搜尋才抓） ───────── */
  function load() {
    pfLoad ??= (async () => {
      const mod = await import(`${BASE}/pagefind/pagefind.js`);
      // 結果網址以 basePath 為根（GitHub Pages 專案頁、PR 預覽都有子路徑）；語言由 <html lang> 自動決定索引
      // ranking.pageLength 0.25（預設 0.75）：疾病頁是長頁，預設值會讓它輸給同主題的短 FAQ；調低後「登革熱」的疾病頁排進前三
      await mod.options({ baseUrl: `${BASE}/`, ranking: { pageLength: 0.25 } });
      return mod;
    })();
    pfLoad.catch(() => { pfLoad = null; }); // 失敗後允許下次重試
    return pfLoad;
  }
  /** 篩選選項只建一次（頁面一開就預載，讓使用者能「只用篩選瀏覽」；搜尋時若還沒好就等它） */
  function ensureOptions() {
    optionsLoad ??= load().then((p) => p.filters()).then((f) => { buildOptions(f); applyToForm(readUrl()); });
    optionsLoad.catch(() => { optionsLoad = null; });
    return optionsLoad;
  }

  /* ───────── 篩選選項（由該語言索引實際有的值產生） ───────── */
  const rank = (order, k) => { const i = order.indexOf(k); return i < 0 ? 99 : i; };
  const sortBy = (order) => (a, b) => rank(order, a) - rank(order, b) || a.localeCompare(b);
  function checkbox(name, value, label) {
    const l = document.createElement('label');
    l.className = 'c-search__opt';
    const c = document.createElement('input');
    c.type = 'checkbox'; c.name = name; c.value = value;
    const s = document.createElement('span');
    s.textContent = label;
    const n = document.createElement('span');
    n.className = 'c-search__n'; n.dataset.count = '';
    l.append(c, s, ' ', n);
    return l;
  }
  function buildOptions(filters) {
    const fill = (fs, name, values, order, labelOf) => {
      const keys = Object.keys(values ?? {}).sort(sortBy(order));
      if (!fs || !keys.length) return;
      fs.querySelector('[data-options]').replaceChildren(...keys.map((k) => checkbox(name, k, labelOf(k))));
      fs.hidden = false;
    };
    fill(fsType, 'type', filters.type, TYPE_ORDER, (k) => T(`search.type.${k}`));
    fill(fsAud, 'audience', filters.audience, AUD_ORDER, (k) => T(`search.aud.${k}`));
    const select = (sel, values, labelOf, cmp) => {
      const keys = Object.keys(values ?? {}).sort(cmp);
      if (!keys.length) return;
      const all = new Option(T('search.f.all'), '');
      sel.replaceChildren(all, ...keys.map((k) => new Option(labelOf(k), k)));
      sel.closest('[data-filter-select]').hidden = false;
    };
    select(unitSel, filters.unit, (k) => UNITS[k] ?? k, (a, b) => (UNITS[a] ?? a).localeCompare(UNITS[b] ?? b, html.lang));
    select(yearSel, filters.year, (k) => k, (a, b) => b.localeCompare(a));
  }
  /** 選項後面的 (n)：Pagefind 回的 filters 是「套用其他條件後各值還有幾筆」 */
  function showCounts(counts) {
    for (const [name, map] of Object.entries(counts ?? {})) {
      for (const c of root.querySelectorAll(`input[type=checkbox][name="${name}"]`)) {
        const n = c.parentElement.querySelector('[data-count]');
        if (n) n.textContent = `(${map[c.value] ?? 0})`;
      }
      const sel = name === 'unit' ? unitSel : name === 'year' ? yearSel : null;
      if (sel) for (const o of sel.options) if (o.value) o.textContent = `${name === 'unit' ? (UNITS[o.value] ?? o.value) : o.value} (${map[o.value] ?? 0})`;
    }
  }

  /* ───────── 結果列 ───────── */
  /** Pagefind 的 excerpt 只會有文字與 <mark>；仍然逐節點重建，不把索引裡的字串當 HTML 塞進頁面 */
  function excerptNodes(excerpt) {
    const doc = new DOMParser().parseFromString(`<body>${despaceExcerpt(excerpt)}</body>`, 'text/html');
    const out = [];
    for (const n of doc.body.childNodes) {
      if (n.nodeType === 1 && n.nodeName === 'MARK') { const m = document.createElement('mark'); m.textContent = n.textContent; out.push(m); } else out.push(document.createTextNode(n.textContent));
    }
    return out;
  }
  function item(d) {
    const li = document.createElement('li');
    li.className = 'c-search__item';
    const h = document.createElement('h3');
    h.className = 'c-search__title';
    const a = document.createElement('a');
    a.href = d.url;
    a.textContent = d.meta?.title || d.url;
    h.append(a);
    const meta = document.createElement('p');
    meta.className = 'c-search__meta';
    const kind = d.meta?.kind || (d.filters?.type?.[0] ? T(`search.type.${d.filters.type[0]}`) : '');
    if (kind) { const pill = document.createElement('span'); pill.className = 'c-pill c-pill--neutral'; pill.textContent = kind; meta.append(pill); }
    if (d.meta?.unit) meta.append(' ', Object.assign(document.createElement('span'), { textContent: `${T('search.meta.unit')}：${d.meta.unit}` }));
    if (d.meta?.date) { meta.append(' '); const tm = document.createElement('time'); tm.dateTime = d.meta.date; tm.textContent = d.meta.date; meta.append(tm); }
    // 第三十三輪：歷史新聞稿／依據已修訂 ⇒ 結果列標示（頁面本身也有頁首加註）
    if (d.meta?.currency) { const b = document.createElement('span'); b.className = 'c-pill c-pill--warn'; b.textContent = d.meta.currency; meta.append(' ', b); }
    const ex = document.createElement('p');
    ex.className = 'c-search__excerpt';
    ex.append(...excerptNodes(d.excerpt ?? ''));
    li.append(h, meta, ex);
    return li;
  }
  /** 精選結果卡：與結果列同一個樣式；該語言沒有這一頁時連中文正本，標「此語言無此頁 · 顯示中文」並附頁面語言的名稱。
   *  標記文字由模板放在 data-zh-note（這條字串只有這裡用到；寫成 T() 會被拆檔程式收進每一頁都載入的語言檔） */
  function bestItem(b) {
    const li = document.createElement('li');
    li.className = 'c-search__item c-search__item--best';
    const h = document.createElement('h3');
    h.className = 'c-search__title';
    const a = document.createElement('a');
    a.href = b.u;
    a.textContent = b.t;
    if (b.l) { a.lang = b.l; a.hreflang = b.l; }
    h.append(a);
    const meta = document.createElement('p');
    meta.className = 'c-search__meta';
    const pill = document.createElement('span');
    pill.className = 'c-pill c-pill--neutral';
    pill.textContent = T(`search.type.${b.type}`);
    meta.append(pill);
    if (b.a) { const n = document.createElement('span'); n.textContent = b.a; if (b.al) n.lang = b.al; meta.append(' ', n); }
    if (b.l) { const tb = document.createElement('span'); tb.className = 'c-translation-badge c-translation-badge--none'; tb.textContent = bestEl.dataset.zhNote ?? ''; meta.append(' ', tb); }
    li.append(h, meta);
    if (b.s) { const ex = document.createElement('p'); ex.className = 'c-search__excerpt'; ex.textContent = b.s; li.append(ex); }
    return li;
  }
  /** 精選結果頁在這個語言索引裡的 Pagefind id（用 canon 篩選值找，不必逐筆讀 data()）；退回中文頁的不在這個索引裡 */
  async function bestIds(p, bets) {
    const ids = new Set();
    for (const b of bets) {
      if (b.l) continue;
      const r = await p.search(null, { filters: { canon: b.id } });
      for (const x of r.results) ids.add(x.id);
    }
    return ids;
  }

  let busyRun = -1; // 正在載入下一批的是哪一輪搜尋（同一輪重複點「顯示更多」只處理一次；新的一輪不受舊的影響）
  async function renderMore(focusFirst) {
    // 競態：篩選連續變更時舊的一輪可能比新的一輪晚回來（要等每筆的 data()）；晚到的結果不能 append 到新的清單上（測試曾抓到 2018 年的頁混進「2026」篩選）
    const my = runId;
    if (busyRun === my) return;
    busyRun = my;
    const batch = results.slice(shown, shown + PAGE);
    let data;
    try { data = await Promise.all(batch.map((r) => r.data())); } finally { if (busyRun === my) busyRun = -1; }
    if (my !== runId) return;
    const els = data.map(item);
    list.append(...els);
    shown += batch.length;
    moreBtn.hidden = shown >= results.length;
    statusEl.textContent = results.length > PAGE ? `${baseStatus}　${T('search.status.shown', { a: shown + featured, n: results.length + featured })}` : baseStatus;
    if (focusFirst && els[0]) els[0].querySelector('a')?.focus();
  }

  /* ───────── 搜尋 ───────── */
  async function run(st) {
    const my = ++runId;
    list.replaceChildren();
    moreBtn.hidden = true;
    emptyEl.hidden = true;
    results = []; shown = 0; featured = 0;
    // 精選結果：查詢點名疾病或疫苗、而且沒有篩選條件時才出現（有篩選＝使用者在縮小範圍，不插入篩選外的頁）。
    // 不等 Pagefind：名稱對照已在頁面裡，卡片立刻畫出來；Pagefind 載入失敗時它仍然在。
    const bets = st.q && !hasFilter(st) ? matchBestBets(st.q, BEST) : [];
    bestList.replaceChildren(...bets.map(bestItem));
    bestEl.hidden = !bets.length;
    // 朗讀用頁面語言的名稱：退回中文頁的卡片（b.l）念 b.a（例：印尼文頁念 Demam berdarah dengue，不念「登革熱」）
    const bestStatus = bets.length ? T('search.status.best', { t: bets.map((b) => (b.l && b.a) || b.t).join(' / ') }) : '';
    if (!st.q && !hasFilter(st)) { statusEl.textContent = T('search.status.idle'); return; }
    statusEl.textContent = T('search.status.loading');
    try {
      const p = await load();
      const filters = {};
      // 同一類別勾多個 ＝ 聯集（Pagefind 的陣列預設是「全部都要有」，所以明確寫 any）
      if (st.type.length) filters.type = { any: st.type };
      if (st.audience.length) filters.audience = { any: st.audience };
      if (st.unit) filters.unit = st.unit;
      if (st.year) filters.year = st.year;
      if (st.current) filters.currency = 'current';
      const opts = { filters };
      if (st.sort) opts.sort = { date: st.sort === 'new' ? 'desc' : 'asc' };
      await ensureOptions();
      let s = await rankedSearch(p, st.q, opts, false);
      let loose = false;
      let trimmed = null; // 第四十輪：{ q, term, from }——改用較短的字串搜尋時，畫面要明說換成了什麼
      if (!s.results.length && st.q && hasLongCjk(st.q)) {
        // 完整字串查無：退一步，把長字串拆成前後兩半（例「麻疹疫苗」→「麻疹」且「疫苗」）
        const s2 = await rankedSearch(p, st.q, opts, true);
        if (s2.results.length) { s = s2; loose = true; }
      }
      if (!s.results.length && st.q && !bets.length) {
        // 有精選結果時不走這條：「骨痛熱症」已經有登革熱頁可給，不必再改搜「熱症」湊出不相干的頁
        // 第四十輪（Issue #79）：拆半也查無 ⇒ 最後退路，逐步去掉前後的字（兒童健康手冊 → 健康手冊），第一個有結果的就用
        for (const c of shorterQueries(st.q)) {
          if (my !== runId) return;
          const s3 = await rankedSearch(p, c.q, opts, false);
          if (s3.results.length) { s = s3; trimmed = c; break; }
        }
      }
      const dup = bets.length ? await bestIds(p, bets) : null;
      if (my !== runId) return;
      // 精選結果那一頁不在下方清單重複出現；筆數照算（它也是含這個詞的頁面），「已顯示 a / n」把它算成已顯示
      results = dup?.size ? s.results.filter((r) => !dup.has(r.id)) : s.results;
      featured = s.results.length - results.length;
      showCounts(s.filters);
      const n = s.results.length;
      if (!results.length) {
        if (bets.length) statusEl.textContent = bestStatus + T('search.status.bestonly', { q: st.q });
        else statusEl.textContent = st.q ? T('search.status.none', { q: st.q }) : T('search.status.nofilter');
        emptyEl.hidden = !!bets.length;
        return;
      }
      baseStatus = bestStatus + (trimmed
        ? `${T('search.status.trimmed', { q: trimmed.from, t: trimmed.term })}${T('search.status.nq', { n, q: trimmed.term })}`
        : (st.q ? T('search.status.nq', { n, q: st.q }) : T('search.status.n', { n })) + (loose ? `　${T('search.status.loose')}` : ''));
      await renderMore(false);
    } catch (e) {
      if (my !== runId) return;
      console.error('[search]', e);
      statusEl.textContent = bestStatus + T('search.status.err');
      emptyEl.hidden = false;
    } finally {
      // 第七十二輪（components.css html[data-q] #search-results:empty）：查無結果時清單仍是空的，把預留的一個視窗高放掉，查無提示才不會被推到畫面外
      if (my === runId) list.style.minHeight = list.childElementCount ? '' : '0';
    }
  }

  /* ───────── 事件 ───────── */
  form.addEventListener('submit', (e) => { e.preventDefault(); const st = readForm(); writeUrl(st, true); run(st); });
  const onFilter = () => { const st = readForm(); writeUrl(st, false); run(st); };
  form.addEventListener('change', (e) => { if (e.target !== input) onFilter(); });
  root.querySelector('#search-clear').addEventListener('click', () => {
    const st = { ...readForm(), type: [], audience: [], unit: '', year: '', current: false, sort: '' };
    applyToForm(st); writeUrl(st, false); run(st);
    input.focus();
  });
  // 明確的分享動作：使用者按了才把（遮蔽後的）查詢放進連結並複製；網址列與瀏覽紀錄仍不含它
  share?.addEventListener('click', () => {
    const q = maskPII(share.dataset.q ?? '');
    const qs = withQ(filterParams(readForm()), q);
    // 第一百零九輪（#254）：原本複製失敗時什麼都不說；改用 CDC.copy（成功才說已複製，失敗給可選取的網址，結果寫在 role=status，按鈕名稱不變）
    window.CDC?.copy?.(share, `${location.origin}${location.pathname}${qs ? `?${qs}` : ''}`, { ok: share.dataset.done });
  });
  moreBtn.addEventListener('click', () => { renderMore(true).catch((e) => console.error('[search]', e)); });
  window.addEventListener('popstate', () => { const st = readUrl(); applyToForm(st); run(st); });

  // 第一次載入：網址參數 → 表單 → 搜尋。已帶篩選條件時展開進階篩選
  const first = readUrl();
  adv.open = hasFilter(first) || !!first.sort; // 預設收合：結果清單才在第一屏；帶篩選條件的網址才展開
  applyToForm(first);
  writeUrl(first, false);
  ensureOptions().catch(() => {}); // 沒有查詢也先建好篩選選項；失敗時 run() 會顯示錯誤
  run(first);
}
