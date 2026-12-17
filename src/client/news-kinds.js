// @ts-check
// 第一百零三輪：新聞稿／致醫界通函／澄清三種「消息」的分類規則（Node 建置與瀏覽器共用，純函式）。
//
// 為什麼抽成一個檔：首頁「最新消息」頁籤、/news/ 列表的類型篩選、三個分類 RSS（feeds/press.xml、letters.xml、clarifications.xml）、
// 首頁右側「澄清專區」四處都要回答同一個問題「這一則算哪一類」。以前各寫一份（首頁用 newsType、列表用 kindOf、RSS 用另一套），
// 結果同一則澄清在列表出現兩次（新聞型的澄清稿＋澄清專區卡），首頁也重複。規則只放這裡，四處一致。

/** 消息類別（顯示順序）。other＝其他訊息，不在「最新消息」裡（見 /notices/）。 */
export const NEWS_KINDS = /** @type {const} */ (['press', 'letter', 'clarification']);

/** 一則內容屬於哪一類：press／letter／clarification／other */
export function kindOf(n) {
  if (n.type === 'clarification') return 'clarification';
  if (n.type === 'letter' || n.newsType === 'letter') return 'letter';
  if (n.newsType === 'press') return 'press';
  if (n.newsType === 'clarification') return 'clarification';
  return 'other';
}

/** 各類的 RSS 路徑。舊站新聞稿、致醫界通函、澄清專區是三個獨立頻道，新站一一對應（舊網址 301 到這裡）；news.xml 是三類合併。 */
export const KIND_FEED = { all: '/feeds/news.xml', press: '/feeds/press.xml', letter: '/feeds/letters.xml', clarification: '/feeds/clarifications.xml' };

/** /news/ 列表的網址參數：/news/?type=letter 直接開在「致醫界通函」，可以分享、加書籤 */
export const KIND_PARAM = 'type';

/**
 * 同一則澄清只留一筆：新聞型的澄清稿（newsType clarification）若以 relatedClarification 指向一筆也在清單裡的澄清專區內容，
 * 留澄清專區那筆（它有判定標籤、轉傳用文字、查證入口），丟掉新聞那筆。沒有對應的照常保留。
 * @template {{ id: string, relatedClarification?: string }} T
 * @param {T[]} items
 * @returns {T[]}
 */
export function dedupeClarifications(items) {
  const ids = new Set(items.map((i) => i.id));
  return items.filter((i) => !(kindOf(i) === 'clarification' && i.relatedClarification && ids.has(i.relatedClarification)));
}
