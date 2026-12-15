// 第八十輪：「我的縣市」載入點。版面（layout.mjs autoScripts）只在內文有地圖連結或縣市小卡時才加 <script>（不放 ui.js：答案引擎頁 JS 預算已滿），
// 本檔再依頁面內容載入連結改寫（county-links.js）與登革熱小卡的縣市一行（county-card.js）。
import './county-links.js';
if (document.querySelector('[data-dm-county]')) import('./county-card.js').catch(() => { /* 失敗時小卡只顯示全國數字 */ });
// 第八十二輪：頁面上有登革熱地圖面板或內嵌地圖 ⇒ 與地圖 postMessage 雙向同步縣市（denguemap-sync.js）
if (document.querySelector('a[data-map-sheet="denguemap"], iframe[data-dm-sync]')) import('./denguemap-sync.js').catch(() => { /* 失敗時地圖只是不跟著換 */ });
// 第八十三輪：頁面上有疫苗地圖面板 ⇒ 與疫苗地圖 postMessage 雙向同步縣市（vaxmap-sync.js）
if (document.querySelector('a[data-map-sheet="vaxmap"], iframe[data-vx-sync]')) import('./vaxmap-sync.js').catch(() => { /* 失敗時地圖只是不跟著換 */ });
