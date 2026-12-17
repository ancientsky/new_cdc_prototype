// @ts-check
// 第一百零四輪：現行官網「其他訊息」（Bulletin typeid 11）在新網站的去處。
//
// 2026-12-17 讀取 https://www.cdc.gov.tw/Bulletin/List/OZTyKl2eXvfD_YjYbfBT7w 全部 21 頁、184 則（2011–2026）：
// 「其他訊息」不是一種內容，而是「不是新聞稿、不是通函」的雜項抽屜。七成是兩類：約用人員徵才的初審名單與甄試結果（約 75 則），
// 以及每年改版的「補助地方衛生局辦理傳染病防治計畫作業手冊」「地方衛生機關防疫業務考評作業手冊」（約 30 則）。
// 讀者找它們的方式不是「去其他訊息翻」，而是「去徵才那裡看我報的案子」「去文件區找今年版手冊」。
// 所以新網站不保留「其他訊息」這個欄目當主要入口：搬遷時依標題分流到讀者會去找的地方；分不出來或確實是機關公告的，才留在 /notices/。
//
// 這份規則有兩個使用者：
//   1. 舊站匯入（scripts/lib/legacy-import/index.mjs）：typeid 11 的每一則依標題給「建議去處」，承辦人確認後改型別；
//   2. /notices/ 頁的「舊站『其他訊息』搬到哪裡」對照（src/templates/public/notices.mjs），習慣舊欄目的人一眼找到新位置。
// 規則依序比對，先命中者為準（徵才要排在活動前面：「甄試」公告常含「說明會」）。tests/notice-routes.test.mjs 用 184 則真實標題驗證。

/** @typedef {{ id: string, path: string, stay?: boolean, re: RegExp }} NoticeRoute */

/** @type {NoticeRoute[]} */
export const NOTICE_ROUTES = [
  // 徵才案的初審名單、甄試事宜、甄選結果、延長公告 ⇒ 接在該職缺的階段裡（/careers/{slug}/ 的「甄選結果／遞補」）
  { id: 'recruit', path: '/careers/', re: /徵才|甄試|甄選|初審|約用|約僱|職缺|增額實務訓練|口試|錄取名單|應考須知/ },
  // 每年改版的作業手冊 ⇒ 文件庫（同名去版次就是同一家族，新版生效時舊版自動標「已失效」）
  { id: 'manual', path: '/documents/', re: /作業手冊|考評作業|工作說明書|操作手冊/ },
  // 廠商意見徵求、合作開發、技術移轉、委託研究需求 ⇒ 採購公告
  { id: 'procurement', path: '/procurement/', re: /意見徵求|需求規格|合作廠商|合作開發|技術移轉|合作生產|委託科技研究計畫|委託調查研究|研究計畫徵求|需求說明書/ },
  // 補助、獎補助、捐補助、申請作業說明 ⇒ 申請專區（申請步驟是長期有效的說明，不是一次性的消息）
  { id: 'grant', path: '/apply/', re: /補助|捐助|申請作業|申請說明|作業要點|自動通報功能推廣|防疫獎勵實施計畫/ },
  // 教育訓練、研討會、講習、說明會、講義下載 ⇒ 專業人員專區（醫事、衛生局、學校護理人員）
  { id: 'training', path: '/pro/', re: /教育訓練|研討會|講習|說明會|訓練課|數位課程|數位學習|研習|交流會議|聯繫會議|國際研討|論壇|發表會|訓練/ },
  // 宣導活動、抽獎、徵選、競賽、線上遊戲、夏令營 ⇒ 宣導專區（有檔期的放 /play/ 或專區）
  { id: 'campaign', path: '/campaigns/', re: /活動|抽獎|徵選|競賽|遊戲|夏令營|宣導|衛教品|開跑|共襄盛舉|徵健康|call in|記者會|直播|開展|博物館|大作戰|向傳染病宣戰|聯盟/i },
  // 期刊、戰報、專文、出版品勘誤 ⇒ 出版品
  { id: 'publication', path: '/publications/', re: /戰報|疫情報導|專文|旅程/ },
  // 以下留在 /notices/（其他公告）：真正的機關公告，讀者需要一個可以查證、可以訂閱的地方
  // 民調公告：民眾接到「疾管署民意調查」電話時，要有地方查證是不是真的（防詐騙），所以留在可查詢的公告區
  { id: 'survey', path: '/notices/', stay: true, re: /民意調查|問卷調查/ },
  // 得獎、績優名單與審查結果（排在 service 前面：「…通報系統」資料品質績優醫院名單是結果公告，不是系統公告）
  { id: 'result', path: '/notices/', stay: true, re: /得獎|績優|名單|評選結果|審核結果|審查結果/ },
  { id: 'service', path: '/notices/', stay: true, re: /系統維護|維護公告|設備更新|入口|停止受理|專線|位置修正|改制|網站|系統/ },
  { id: 'policy', path: '/notices/', stay: true, re: /居家檢疫|檢疫|停止適用|行政中立|抗病毒藥劑|擴大適用/ },
];

/** 分不出來的：留在 /notices/，搬遷報告標「待人工判斷」 */
export const NOTICE_ROUTE_FALLBACK = { id: 'other', path: '/notices/', stay: true };

/** @param {string} title @returns {{ id: string, path: string, stay?: boolean }} */
export function routeOtherNotice(title) {
  const t = String(title ?? '');
  const hit = NOTICE_ROUTES.find((r) => r.re.test(t));
  return hit ? { id: hit.id, path: hit.path, stay: hit.stay } : NOTICE_ROUTE_FALLBACK;
}
