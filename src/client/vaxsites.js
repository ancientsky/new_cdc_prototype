// 「附近接種點」（第八十輪，docs/map-integration.md §2）：疫苗頁 [data-vaxsites] 元件的瀏覽器端。
// 只在流感／新冠／肺鏈疫苗頁載入（vaccines.mjs 的 meta.scripts），不進答案引擎、不進其他頁的 JS 預算。
//
// 流程：讀元件的資料島（設定＋已翻譯字串）→ 抓 v1/vaccine-sites/summary.json 判斷新鮮度（真實時間 vs generatedAt，超過 maxAgeHours ⇒ 收起清單、只留地圖按鈕）
//   → 使用者選縣市（與「我的縣市」偏好同步）→ 抓該縣市小檔 → rankSites 排出前 5 家 → 畫清單、看全部的深連結、資料時間與免責。
// 「用我的位置」：navigator.geolocation，座標只放在本模組的變數裡用來算距離（與挑最近的縣市），從不寫入 storage、從不送出。
import { getCounty, setCounty, onCountyChange, countyByCode } from './county-pref.js';
import './county-picker.js';
import { rankSites, countFor, isFresh, taipeiMinute, vaxmapHref, telHref, distanceKm } from './vaxsites-rules.js';

const LIMIT = 5;
/** 院所名以英文轉寫為主、中文放第二行的語言（與 vaxmap 的 meta.script = latin 相同） */
const LATIN = new Set(['en', 'tl', 'vi', 'id', 'th']);

const fill = (s, v = {}) => String(s ?? '').replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? '') + '');
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'text') e.textContent = String(v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k);
  return e;
}

const json = async (url) => {
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()).data;
};

/** 院所名稱（主要＋次要行）：zh-TW 只有中文；ja 中文為主、英文第二行；拉丁字母語言英文為主、中文第二行 */
function nameNodes(site, lang) {
  if (lang === 'zh-TW' || !site.nameEn) return [el('strong', { lang: lang === 'zh-TW' ? null : 'zh-TW', text: site.name })];
  if (LATIN.has(lang)) return [el('strong', { lang: 'en', text: site.nameEn }), el('span', { class: 'c-vaxsites__sub', lang: 'zh-TW', text: site.name })];
  return [el('strong', { lang: 'zh-TW', text: site.name }), el('span', { class: 'c-vaxsites__sub', lang: 'en', text: site.nameEn })];
}

function mapLink(href, text, cfg, cls) {
  return el('a', { class: cls, href, 'data-map-sheet': 'vaxmap', 'data-map-title': cfg.S.mapTitle, 'data-map-close': cfg.S.mapClose, target: '_blank', rel: 'noopener', title: cfg.S.newwin }, `${text} ↗`, el('span', { class: 'sr-only', text: cfg.lang === 'zh-TW' ? `（${cfg.S.newwin}）` : ` (${cfg.S.newwin})` }));
}

function row(r, cfg, group) {
  const { site, status, km } = r;
  const S = cfg.S;
  const lang = cfg.lang;
  const dist = LATIN.has(lang) && site.distEn ? el('span', { lang: 'en', text: site.distEn }) : el('span', { lang: lang === 'zh-TW' ? null : 'zh-TW', text: site.dist });
  const open = status.openNow ? ['ok', S['open.now']] : status.openToday ? ['ok', S['open.today']] : ['off', S.closed];
  const tel = telHref(site.tel);
  return el(
    'li',
    { class: 'c-vaxsites__item' },
    el('p', { class: 'c-vaxsites__name' }, nameNodes(site, lang)),
    el(
      'p',
      { class: 'c-vaxsites__meta' },
      dist,
      el('span', { class: `c-vaxsites__badge c-vaxsites__badge--${open[0]}`, text: open[1] }),
      el('span', { class: `c-vaxsites__badge c-vaxsites__badge--${status.inStock ? 'ok' : 'warn'}`, text: status.inStock ? S.stock : S.nostock }),
      km != null ? el('span', { class: 'c-vaxsites__km', text: fill(S.km, { km: km < 10 ? km.toFixed(1) : Math.round(km) }) }) : null,
    ),
    el(
      'p',
      { class: 'c-vaxsites__acts' },
      tel ? el('a', { class: 'c-vaxsites__tel', href: tel, 'aria-label': `${S.call} ${site.tel}` }, el('span', { 'aria-hidden': 'true', text: '☎ ' }), site.tel) : el('span', { text: site.tel }),
      site.apptUrl ? el('a', { href: site.apptUrl, target: '_blank', rel: 'noopener', title: S.newwin }, `${S.appt} ↗`, el('span', { class: 'sr-only', text: ` (${S.newwin})` })) : null,
      mapLink(vaxmapHref(cfg.vaxmap, { group, id: site.id, lang }), S.onmap, cfg, 'c-vaxsites__map'),
    ),
  );
}

/** 依位置挑最近的縣市（summary.byCounty[].center）；座標只在這裡用 */
function nearestCounty(summary, pos) {
  let best = null;
  for (const [code, c] of Object.entries(summary?.byCounty ?? {})) {
    if (!Array.isArray(c.center) || !c.count) continue;
    const d = distanceKm(pos, { lat: c.center[0], lng: c.center[1] });
    if (!best || d < best.d) best = { code, d };
  }
  return best?.code ?? null;
}

function init(root) {
  let cfg;
  try {
    cfg = JSON.parse(root.querySelector('[data-vaxsites-cfg]')?.textContent || 'null');
  } catch {
    cfg = null;
  }
  if (!cfg?.S) return;
  const S = cfg.S;
  const ui = root.querySelector('[data-vaxsites-ui]');
  const out = root.querySelector('[data-vaxsites-out]');
  const status = root.querySelector('[data-vaxsites-status]');
  const note = root.querySelector('[data-vaxsites-note]');
  const timeEl = root.querySelector('[data-vaxsites-time]');
  const geoBtn = root.querySelector('[data-vaxsites-geo]');
  const geoMsg = root.querySelector('[data-vaxsites-geomsg]');
  const controls = root.querySelector('.c-vaxsites__controls');
  const groupsBox = root.querySelector('.c-vaxsites__groups');
  ui.hidden = false;

  const st = { group: cfg.groups[0], pos: null, summary: null, cache: new Map(), seq: 0 };
  const setStatus = (t) => {
    if (status.textContent !== t) status.textContent = t;
  };
  const stale = (msg) => {
    // 過期／抓不到：清單收起來，只留下方的地圖按鈕（伺服器端輸出、沒有 JS 也在）
    out.replaceChildren();
    note.hidden = true;
    if (controls) controls.hidden = true;
    if (groupsBox) groupsBox.hidden = true;
    geoMsg.textContent = '';
    setStatus(msg);
  };
  const countyFile = async (code) => {
    if (!st.cache.has(code)) st.cache.set(code, json(`${cfg.api}${code}.json`).catch((e) => (st.cache.delete(code), Promise.reject(e))));
    return st.cache.get(code);
  };

  async function render() {
    const seq = ++st.seq;
    const county = getCounty();
    const now = Date.now();
    if (!st.summary) return;
    if (!isFresh(st.summary.generatedAt, now, cfg.maxAgeHours)) return stale(S.stale);
    const label = (code) => cfg.counties?.[code] ?? countyByCode(code)?.name ?? '';
    const gName = S[`group.${st.group}`] ?? st.group;
    if (!county) {
      out.replaceChildren();
      note.hidden = true;
      setStatus(S.pick);
      return;
    }
    const meta = st.summary.byCounty?.[county.code];
    if (!meta?.path) {
      out.replaceChildren();
      note.hidden = true;
      setStatus(fill(S.none, { county: label(county.code), group: gName }));
      return;
    }
    setStatus(S.loading);
    let data;
    try {
      data = await countyFile(county.code);
    } catch {
      if (seq === st.seq) stale(S.error);
      return;
    }
    if (seq !== st.seq) return; // 使用者已經改選，丟掉舊結果
    if (!isFresh(data.generatedAt, now, cfg.maxAgeHours)) return stale(S.stale);
    const ranked = rankSites(data.sites, { group: st.group, now, pos: st.pos, limit: LIMIT });
    const { all, ready } = countFor(data.sites, st.group, now);
    timeEl.textContent = fill(S.datatime, { time: taipeiMinute(data.generatedAt) });
    note.hidden = false;
    if (!all) {
      out.replaceChildren();
      setStatus(fill(S.none, { county: label(county.code), group: gName }));
      return;
    }
    const list = el('ol', { class: 'c-vaxsites__list', 'aria-label': fill(S.list, { county: label(county.code), group: gName }) }, ranked.map((r) => row(r, cfg, st.group)));
    const allHref = vaxmapHref(cfg.vaxmap, { group: st.group, city: county.name, today: ready > 0, stock: ready > 0, lang: cfg.lang });
    const more = el('p', { class: 'c-vaxsites__more' }, mapLink(allHref, ready > 0 ? fill(S['all.ready'], { n: ready }) : fill(S.all, { n: all }), cfg, 'c-btn c-btn--ghost'));
    out.replaceChildren(list, more);
    setStatus(fill(S.shown, { county: label(county.code), group: gName, n: all, ready, shown: ranked.length }));
  }

  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.type === 'radio' && cfg.groups.includes(t.value)) {
      st.group = t.value;
      render();
    }
  });
  onCountyChange(() => render());

  geoBtn?.addEventListener('click', () => {
    if (!navigator.geolocation) {
      geoMsg.textContent = S['geo.denied'];
      return;
    }
    geoBtn.setAttribute('aria-busy', 'true');
    geoMsg.textContent = S['geo.busy'];
    navigator.geolocation.getCurrentPosition(
      (p) => {
        geoBtn.removeAttribute('aria-busy');
        st.pos = { lat: p.coords.latitude, lng: p.coords.longitude }; // 只在記憶體
        let msg = S['geo.on'];
        if (!getCounty()) {
          const code = nearestCounty(st.summary, st.pos);
          if (code) {
            msg = `${fill(S['geo.county'], { county: cfg.counties?.[code] ?? '' })} ${msg}`;
            geoMsg.textContent = msg;
            setCounty(code); // 只存縣市代碼（與手動選縣市相同），座標不存
            return;
          }
        }
        geoMsg.textContent = msg;
        render();
      },
      () => {
        geoBtn.removeAttribute('aria-busy');
        st.pos = null;
        geoMsg.textContent = S['geo.denied'];
        render();
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  });

  json(`${cfg.api}summary.json`)
    .then((s) => {
      st.summary = s;
      if (!s || s.state === 'missing' || !s.count) return stale(S.stale);
      return render();
    })
    .catch(() => stale(S.error));
}

for (const root of document.querySelectorAll('[data-vaxsites]')) init(root);
