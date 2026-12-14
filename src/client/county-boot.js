// 第八十輪：「我的縣市」載入點。ui.js 只在頁面上有地圖連結或縣市小卡時才動態 import 本檔（不計入頁面 JS 預算），
// 本檔再依頁面內容載入連結改寫（county-links.js）與登革熱小卡的縣市一行（county-card.js）。
import './county-links.js';
if (document.querySelector('[data-dm-county]')) import('./county-card.js').catch(() => { /* 失敗時小卡只顯示全國數字 */ });
