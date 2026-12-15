// 縣市選單同步（第八十輪，docs/map-integration.md §2）：頁上每一個 select[data-county-picker]（_partials.mjs countyPicker）
// 都與「我的縣市」偏好（county-pref.js，localStorage cdc.county）雙向同步：改任何一個，同頁其他選單、其他分頁、訂閱的元件都跟著變。
// ui.js 在頁上有選單時才動態載入本檔；動態插入的選單呼叫 syncPickers() 即可。
import { getCounty, setCounty, onCountyChange } from './county-pref.js';

/** 把頁上（或 root 內）所有縣市選單設成目前偏好；c 不給就讀 localStorage */
export function syncPickers(c = getCounty(), root = document) {
  for (const s of root.querySelectorAll('select[data-county-picker]')) {
    const v = c?.code ?? '';
    if (s.value !== v) s.value = v;
  }
}

let installed = false;
export function installPickers() {
  if (installed) return;
  installed = true;
  syncPickers();
  document.addEventListener('change', (e) => {
    const s = e.target instanceof HTMLSelectElement && e.target.matches('[data-county-picker]') ? e.target : null;
    if (s) setCounty(s.value || null);
  });
  onCountyChange((c) => syncPickers(c));
}

installPickers();
