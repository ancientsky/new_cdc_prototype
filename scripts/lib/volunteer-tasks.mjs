// 母語志工校閱的任務清單（第一百一十二輪；docs/volunteer-translation.md §5）。
//
// 建置時把「還是機器翻譯」的內容 × 語言列成任務，輸出：
//   v1/volunteer/index.json                 各語言的任務清單（標題、型別、一級／二級、段落數、字數、權責單位）
//   v1/volunteer/items/<lang>/<id>.json     一個任務的段落（中文原文＋機器翻譯，切段規則見 src/client/volunteer-rules.js）
//   v1/volunteer/glossary.json              術語檢查用的詞彙主檔子集
// 為什麼在建置時做、不在瀏覽器裡現切：切段規則要和同事核可時寫回內容的規則一模一樣（applyFinal 用同一份 segmentsFor），
// 而且志工頁不必下載整份內容 JSON。任務 id＝<內容 id>@<語言>；內容一改、sourceHash 變了，任務也跟著換新的段落。
//
// 一級內容（疾病、疫苗、澄清、疫情）的機器翻譯不會出現在前台（只顯示 reviewed），但會出現在志工任務裡——志工本來就是來看機器翻譯的。
// 每個任務檔都帶 draft:true 與警語；正式版應把 v1/volunteer/ 放在志工登入之後（docs/volunteer-translation.md §7.2）。
import { publicView } from './lanes.mjs';
import { segmentsFor, VOL_LANGS, TIER1_TYPES, wordCount } from '../../src/client/volunteer-rules.js';
import { itemPath } from '../../src/templates/public/_partials.mjs';

/** 某內容在某語言是不是「待志工校閱」：狀態是 machine 而且真的有譯文 */
export const needsVolunteer = (item, lang) => item?.languages?.[lang]?.status === 'machine' && !!item?.i18n?.[lang] && (item.sourceLang ?? 'zh-TW') === 'zh-TW';

/** 優先序：一級內容、Q&A、疾病與疫苗在前（被問最多、錯了代價最高），同類依段落少的在前（新手容易完成第一個） */
const TYPE_RANK = { disease: 0, vaccine: 1, clarification: 2, faq: 3, news: 4, letter: 5, service: 6, topic: 7 };

export function volunteerTasks(site) {
  const view = publicView(site);
  const units = new Map((site.master?.units ?? []).map((u) => [u.id, u]));
  const out = Object.fromEntries(VOL_LANGS.map((l) => [l, []]));
  const files = [];
  for (const item of view.all) {
    if (item.status && item.status !== 'published') continue;
    for (const lang of VOL_LANGS) {
      if (!needsVolunteer(item, lang)) continue;
      const segments = segmentsFor(item, lang);
      if (!segments.length) continue;
      const tier = TIER1_TYPES.includes(item.type) ? 1 : 2;
      const words = segments.reduce((s, x) => s + wordCount(x.machine), 0);
      const meta = {
        id: `${item.id}@${lang}`, itemId: item.id, lang, type: item.type, tier, title: item.title ?? item.question ?? item.id,
        titleLocal: item.i18n[lang].title ?? item.i18n[lang].question ?? null, owner: item.owner ?? null, ownerName: units.get(item.owner)?.name ?? item.owner ?? null,
        segments: segments.length, words, path: safePath(item), sourceHash: item.sourceHash ?? null,
      };
      out[lang].push(meta);
      files.push({ lang, itemId: item.id, body: { ...meta, draft: true, notice: '機器翻譯草稿，供志工校閱用，不是正式資訊；正式內容以中文版為準。', segments } });
    }
  }
  for (const lang of VOL_LANGS) out[lang].sort((a, b) => a.tier - b.tier || (TYPE_RANK[a.type] ?? 9) - (TYPE_RANK[b.type] ?? 9) || a.segments - b.segments || a.id.localeCompare(b.id));
  return { langs: out, files };
}

function safePath(item) { try { return itemPath(item); } catch { return null; } }

export function emitVolunteerTasks(site, writeOut) {
  const { langs, files } = volunteerTasks(site);
  const counts = Object.fromEntries(Object.entries(langs).map(([l, list]) => [l, list.length]));
  writeOut('v1/volunteer/index.json', JSON.stringify({ generatedAt: site.today, counts, langs }, null, 1));
  for (const f of files) writeOut(`v1/volunteer/items/${f.lang}/${f.itemId}.json`, JSON.stringify(f.body));
  const glossary = (site.master?.glossary ?? []).filter((g) => g['zh-TW']).map((g) => ({ 'zh-TW': g['zh-TW'], aliases: g.aliases ?? [], en: g.en, ja: g.ja, tl: g.tl, vi: g.vi, id_: g.id_, th: g.th, machineTranslated: g.machineTranslated ?? [] }));
  writeOut('v1/volunteer/glossary.json', JSON.stringify(glossary));
  return counts;
}
