// 第一百零八輪（ARCHITECTURE §108、guide-staff §66）：「紀錄型」內容＝出版後內容就固定的出版品（年報、手冊、疫情報導卷期與文章）。
// 不叫「永久有效」：它們是「出版當時正確」，不代表現在仍適用。所以紀錄型內容
//   1. 不審閱、不逾期（審閱週期 0），頁面寫「依出版時內容，不再更新」，不和新聞稿的「事件觸發」混在一起；
//   2. 出版超過 recordHistoricalMonths（預設 12 個月）⇒ 標「歷史資料」，智慧問答降權（比照第三十三輪舊新聞稿）；
//   3. 會改版的出版品（手冊）用 family 串版本：同 family 最新一版是現行版，舊版頁首「已有新版」並連到新版。
// 治理引擎（scripts/lib/governance.mjs）與後台上架頁（src/client/admin/publish.js）共用這裡，兩邊說法一致。

/** 紀錄型內容的型別。週報、月報（reportseries）是「系列」每 6 個月審一次，已出刊的各期本來就不審，不在這裡。 */
export const RECORD_TYPES = ['publication', 'article'];

/** 審閱方式：record（紀錄型，不再更新）／event（事件觸發，如新聞稿）／cycle（定期審閱） */
export function reviewModeOf(type, reviewPeriodMonths) {
  if (Number(reviewPeriodMonths) > 0) return 'cycle';
  return RECORD_TYPES.includes(type) ? 'record' : 'event';
}

/** 後台與 .md 用的中文說明 */
export const REVIEW_MODE_LABEL = { record: '依出版時內容，不再更新', event: '事件觸發', cycle: '定期審閱' };

/** 出版品版本家族的格式（例：pub.manual-communicable-disease-control） */
export const PUB_FAMILY_RE = /^pub\.[a-z0-9-]+$/;
