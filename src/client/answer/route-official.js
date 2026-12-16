// 答案引擎分支：用藥／法律／媒體拒答的「官方答案優先」（第四十九輪 officialOver）。
// 第九十九輪自 core.js 原封不動搬出：只有問句觸發這三種拒答規則時才需要（core.js 先判斷 hits 全是這三種才 route('official')），
// 一般問題不必下載；搬出的原因是 Grokbot 驗收補修讓引擎頁提問後合計超過 240 KB（docs/ask-search-llm.md §24）。
import { DRUGS } from './rules.js';
import { lc } from './lexicon.js';

const OFFICIAL_KINDS = new Set(['medication', 'legal', 'media']);

export default function createOfficialRoute(ctx) {
  const { poolFor, formMatch } = ctx;
  /**
   * 第四十九輪（2026-10-14 Yulun 決定）：用藥／法律／媒體拒答的「官方答案優先」。回傳 { unit（contentId）, ids（可用的片段 id）, block? }，沒有就回 null（照舊拒答）。
   * 強相符三個條件都要：（1）同一個疾病錨點：問句點名疾病 ⇒ 單元要綁同一疾病；沒點名 ⇒ 單元也不能綁疾病；
   * （2）單元涵蓋問句點名的東西：藥名（布洛芬）、劑量詞（幾顆）、法律或媒體用語（賠償）都要出現在單元的題目、標題、關鍵詞或內文——
   *      沒點名任何東西（「該吃什麼藥」）不改答；
   * （3）同一面向：單元的題目／標題／關鍵詞本身就是同一類問句（會觸發同一條規則），或與問句題目相符（formMatch）。
   */
  const DRUGS_G = new RegExp(DRUGS, 'gi');
  function officialOver(q, hits, entities, view) {
    if (!hits.every((r) => OFFICIAL_KINDS.has(r.kind))) return null;
    const terms = [
      ...new Set(
        hits.flatMap((r) => {
          const m = r.re?.exec(q)?.[0] ?? '';
          return r.kind === 'medication' && r.id !== 'ref.med.dose' ? (m.match(DRUGS_G) ?? []) : [m.replace(/嗎$/, '')];
        }),
      ),
    ].filter(Boolean);
    if (!terms.length) return null;
    const qd = new Set(entities.diseases.map((d) => d.id));
    const units = new Map();
    for (const c of poolFor(view, 'zh-TW').chunks)
      if (c.type === 'faq' || c.type === 'service') (units.get(c.contentId) ?? units.set(c.contentId, []).get(c.contentId)).push(c);
    for (const [id, cs] of units) {
      const ds = cs[0].diseases ?? [];
      if (qd.size ? !ds.some((d) => qd.has(d)) : ds.length) continue;
      const hay = lc(cs.map((c) => `${c.title} ${c.question ?? ''} ${c.text} ${(c.terms ?? []).join(' ')}`).join(' '));
      if (!terms.every((t) => hay.includes(lc(t)))) continue;
      const head = `${cs[0].question ?? cs[0].title} ${(cs[0].terms ?? []).join(' ')}`;
      if (hits.some((r) => r.re?.test(head)) || formMatch(q, head, [...ds, ...qd])) return { unit: id, ids: new Set(cs.map((c) => c.id)) };
    }
    // 第五十輪（2026-10-14 Yulun 決定）：疾病頁的「診斷與治療」段落（block＝treatment）也算，但只認那一段：問句字面點名該疾病（不含出國推得、
    // 不點名疫苗——那段講的是生病時的用藥，不是接種後），且段落內文寫到問句點名的每一個藥名／劑量詞。面向由段落結構保證，不另做題目相符
    if (entities.vaccines.length) return null;
    for (const d of entities.diseases) {
      const c = !d.derived && poolFor(view, 'zh-TW').chunks.find((x) => x.contentId === d.id && x.block === 'treatment');
      if (c && terms.every((t) => lc(c.text).includes(lc(t)))) return { unit: d.id, ids: new Set([c.id]), block: c.block };
    }
    return null;
  }
  return { officialOver };
}
