// 第一百輪（#226）：查詢字串的「網址最小化」規則（全文搜尋 search.js 用；規則本身沿用 pii-mask.js 的遮蔽）。
// 為什麼另開一檔、不直接寫在 pii-mask.js：pii-mask.js 也被答案引擎（answer/text.js）載入，引擎頁 JS 只剩幾百位元組（scripts/lib/js-budget.mjs），
// 這段只有全文搜尋頁用得到。答案頁日後要套用同一規則時 import 這一檔即可（docs/ask-search-llm.md §25）。
import { maskPII, hasMaskLabel } from './pii-mask.js';
/*
 * 第一百輪（#226）：網址最小化——全文搜尋與智慧查詢共用的「這個查詢能不能放進網址」規則。
 * 遮蔽只擋得住有固定格式的個資（身分證、電話…）；「我女兒發燒三天…」這種健康描述沒有格式可抓，放進網址一樣會進歷史紀錄、同步、Referer。
 * 所以反過來想：網址只留「看起來像關鍵字」的查詢，其他（像一段描述、像在講自己、含遮蔽標記或長串數字）只留在頁內記憶體，
 * 要分享時由使用者明確按「複製連結」（複製的是遮蔽後的文字）。一般關鍵字（登革熱、流感疫苗 接種、measles vaccine）照舊可存書籤。
 */
/** 網址可留的長度：中日韓字算 2、其他算 1，合計上限（中文約 16 字、英文約 32 字元——關鍵字很少比這長，敘述句幾乎都比這長） */
export const URL_Q_MAX = 32;
// 第一人稱與家人稱謂（七語）：出現就代表在描述某個人的狀況，不是查關鍵字
const PERSONAL_RE =
  /[我俺]|本人|家人|小孩|孩子|女兒|兒子|老公|老婆|太太|媽媽|爸爸|阿嬤|阿公|私|(?<![\p{L}\p{N}])(?:i|i'm|im|i've|my|me|mine|we|our|tôi|em|saya|aku|ako|ko|aking)(?![\p{L}\p{N}])|ฉัน|ผม|ลูก/iu;
const width = (s) => [...s].reduce((n, c) => n + (/[　-鿿가-힯豈-﫿]/.test(c) ? 2 : 1), 0);
/**
 * @param {string} q 使用者輸入
 * @returns {{ q: string, keep: boolean }} q＝遮蔽後的文字；keep＝可以放進網址
 */
export function urlSafeQuery(q) {
  const m = maskPII(String(q ?? '').trim()).replace(/\s+/g, ' ');
  if (!m) return { q: '', keep: true };
  const keep = !hasMaskLabel(m) && width(m) <= URL_Q_MAX && !PERSONAL_RE.test(m) && !/\d{6,}/.test(m);
  return { q: m, keep };
}
