// 第八十輪（docs/map-integration.md §2「縣市版登革熱小卡」）：登革熱小卡的「你的縣市」一行。
//
// 數字來自建置時寫在小卡裡的資料島（<script type="application/json" data-dm-county-data>，每縣市今年累計 [本土, 境外移入]），
// 與小卡上方全國數字同一份快照、同一個資料時間；快照過期或缺失時小卡根本不產生資料島，這裡就什麼都不顯示（不會冒出舊數字）。
// 沒有 JS：只看得到全國數字與地圖按鈕。有 JS：
//   - 已選縣市 ⇒ 「高雄市：今年本土 27 例、境外移入 43 例」＋該縣市的地圖連結＋「換縣市」。
//   - 未選縣市 ⇒ 「看我的縣市」：頁面上有 [data-county-picker] 就把焦點移過去，沒有就在原地展開最小的 <select>。
//   - 縣市在別處（頁首選擇器、別的分頁）改變 ⇒ 即時更新。
import { counties, getCounty, setCounty, onCountyChange } from './county-pref.js';
import { withCounty } from './answer/route-county.js';

const sub = (str, v) => String(str ?? '').replace(/\{(\w+)\}/g, (_, k) => v?.[k] ?? '');
const lang = () => document.documentElement.lang || 'zh-TW';
const nameOf = (c) => (lang() === 'zh-TW' ? c.name : c.nameEn || c.name);
const fmt = (n) => Number(n).toLocaleString('en-US');

/** 純函式：某縣市在資料島裡的一行文字；沒有該縣市的資料列 ⇒ 視為今年尚無通報（byCounty 只列有病例的縣市）。字串在 data.s（伺服器端依頁面語言寫入） */
export function countyLine(data, county, name = nameOf) {
  const row = data?.c?.[county.code];
  const vars = { name: name(county), year: data?.y ?? '', local: fmt(row?.[0] ?? 0), imported: fmt(row?.[1] ?? 0) };
  return sub(row && (row[0] || row[1]) ? data?.s?.line : data?.s?.none, vars);
}

function readData(box) {
  try {
    const d = JSON.parse(box.querySelector('script[data-dm-county-data]')?.textContent ?? '');
    return d && typeof d === 'object' && d.c && typeof d.c === 'object' ? d : null;
  } catch {
    return null;
  }
}

function focusPicker() {
  const p = document.querySelector('[data-county-picker]');
  if (!p) return false;
  p.focus();
  return true;
}

function inlineSelect(data, mount) {
  const sel = document.createElement('select');
  sel.className = 'c-select';
  sel.setAttribute('aria-label', data.s?.label ?? '');
  const cur = getCounty();
  const o0 = document.createElement('option');
  o0.value = '';
  o0.textContent = data.s?.choose ?? '';
  sel.append(o0);
  for (const c of counties()) {
    const o = document.createElement('option');
    o.value = c.code;
    o.textContent = nameOf(c);
    if (cur?.code === c.code) o.selected = true;
    sel.append(o);
  }
  sel.addEventListener('change', () => setCounty(sel.value || null));
  mount.replaceChildren(sel);
  sel.focus();
}

function render(box, data) {
  const line = box.querySelector('[data-dm-county-line]');
  const act = box.querySelector('[data-dm-county-act]');
  if (!line || !act || !counties().length) return;
  const c = getCounty();
  line.hidden = !c;
  act.replaceChildren();
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'c-btn c-btn--ghost c-dmcard__pick';
  btn.textContent = (c ? data.s?.change : data.s?.pick) ?? '';
  btn.addEventListener('click', () => { if (!focusPicker()) inlineSelect(data, act); });
  if (c) {
    line.textContent = countyLine(data, c);
    const a = document.createElement('a');
    a.href = withCounty(box.dataset.href || '', c);
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = `${sub(data.s?.open, { name: nameOf(c) })} ↗`;
    act.append(a, ' ');
  }
  act.append(btn);
}

export function initCountyCards(root = document) {
  const offs = [];
  for (const box of root.querySelectorAll('[data-dm-county]')) {
    const data = readData(box);
    if (!data) continue; // 沒有資料島（過期或缺失）⇒ 不顯示任何縣市數字
    box.hidden = false;
    render(box, data);
    offs.push(onCountyChange(() => render(box, data)));
  }
  return () => offs.forEach((f) => f());
}

if (typeof document !== 'undefined' && document.documentElement && !globalThis.__cdcCountyCardNoAuto) initCountyCards();
