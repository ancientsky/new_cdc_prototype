// @ts-check
// 致醫界通函的推播短版（第八十六輪，規格 INT-05）。
// 為什麼另做一份：通函標題常超過 100 字（例：第 622 號 77 字），LINE 與手機通知只顯示前一兩行；
// 醫師要的是「發生什麼事、我要做什麼」。承辦人填了 push.title／push.body 就用承辦人的；沒填時自動截短並標 pushSource: 'auto'，
// 讓疾管家那端知道這是機器截的、可以決定要不要推。
// 疾管家讀 /v1/letters-push.json（emit-api.mjs），不必再爬新聞列表或解析標題。

export const PUSH_TITLE_MAX = 40;
export const PUSH_BODY_MAX = 200;

/** 截到 max 字（以 Unicode 字元計，不切半個表情或罕用字），超過補「…」 */
export function clip(text, max) {
  const chars = [...String(text ?? '').replace(/\s+/g, ' ').trim()];
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('')}…`;
}

/** 去掉「致醫界通函第 622 號：」前綴：通知本身就標了是通函，再寫一次是浪費手機上最值錢的前幾個字 */
export function stripLetterPrefix(title) {
  return String(title ?? '').replace(/^致醫界通函\s*第\s*[\d０-９]+\s*號\s*[：:]\s*/, '');
}

/**
 * @param {{ title?: string, summary?: string, letterNo?: number|string, push?: { title: string, body: string, sendAt?: string } }} item
 * @returns {{ title: string, body: string, sendAt: string|null, pushSource: 'editor'|'auto' }}
 */
export function letterPush(item) {
  if (item.push?.title && item.push?.body) return { title: item.push.title, body: item.push.body, sendAt: item.push.sendAt ?? null, pushSource: 'editor' };
  const no = item.letterNo != null ? `通函 ${item.letterNo}：` : '';
  return {
    title: clip(`${no}${stripLetterPrefix(item.title)}`, PUSH_TITLE_MAX),
    body: clip(item.summary || stripLetterPrefix(item.title), PUSH_BODY_MAX),
    sendAt: null,
    pushSource: 'auto',
  };
}
