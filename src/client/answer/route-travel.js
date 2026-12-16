// 答案引擎分支：出國問句（travel 意圖、問句點名國家）的組句。第九十八輪（#198）自 core.js 搬出，改成「問到出國才 import()」：
// 目的地的旅遊建議（travelFor）與旅遊建議句（travelSentences）——這兩段原本就在 core.js，程式碼一字未改、近 30 天提到該國的新聞稿、行前接種通則、過舊建議的年份提醒。
// 為什麼搬：第九十八輪的引擎修正（#194／#199 主題與問句類型、#198 出國）讓答案頁 JS 超過 240 KB；出國組句只有出國問句用得到，
// 搬成分支後一般問題不必下載（js-budget 照舊把「最大的一個 route-*.js」算進提問後合計）。分工與量測見 docs/ask-search-llm.md §14、§23。
// 由 core.js createEngine 內的 route('travel') 建立：ctx 是同一個引擎閉包裡的狀態與共用函式（不是另一份引擎）。
import { ownerNameOf, tr } from './lexicon.js';

const TRAVEL_WORDS = /(出國|旅遊|旅客|行前|出發|返國|回國|入境|國外|境外|流行地區|\btravel|abroad)/i;
const ADVICE_RE = /(出國|旅遊|行前|請|建議|提醒)/;
const VAX_CUE = /(疫苗|接種|打針|vaccin)/i;
const BEFORE_TRIP = /(出國|出發|行前).{0,8}(前|提早).{0,10}(\d|[一二兩三四五六])\s*(至|到|–|-)?\s*\d*\s*(週|星期)/;

export default function createTravelRoute(ctx) {
  const { units, vaccines, poolFor, sourceOf, ageDays, travelItems } = ctx;
  function travelFor(entities) {
    // 等級一律以「依國家彙整」的等級表（country-epid-level，Diseases[]）為準；近 30 天消息只當新聞，不拿來推等級。
    const out = [];
    for (const c of entities.countries) {
      const iso = String(c.id ?? '').toUpperCase();
      const hits = travelItems.filter((t) => t.iso2 === iso || (t.name && t.name === c.name));
      const table = hits.filter((h) => h.aggregate);
      const news = hits.filter((h) => !h.aggregate);
      if (!hits.length) continue;
      let entries;
      let background = [];
      if (table.length) {
        const row = table[0];
        // 背景提醒（ARCHITECTURE 12.1：同病同級涵蓋 ≥ 50% 國家，如新冠併發重症第一級）不逐病列，另成一句全球背景提醒
        const details = row.details ?? [];
        background = details.filter((d) => d.background).map((d) => ({ level: d.level, levelLabel: d.levelLabel, disease: d.disease, date: d.date }));
        entries = details
          .filter((d) => !d.background)
          .map((d) => ({
            level: d.level,
            levelLabel: d.levelLabel,
            diseaseNames: [d.disease].filter(Boolean),
            date: d.date,
            advice: d.advice ?? null,
            area: d.area ?? null,
          }));
        if (!entries.length)
          entries = [
            {
              level: 0,
              levelLabel: row.targetedLevelLabel ?? '無針對性旅遊疫情建議',
              diseaseNames: [],
              date: row.date,
              advice: null,
              none: true,
              targeted: true,
            },
          ];
      } else {
        entries = news.map((h) => ({ level: h.level, levelLabel: h.levelLabel, diseaseNames: h.diseaseNames, date: h.date, advice: h.advice }));
      }
      out.push({ iso2: iso, name: (table[0] ?? news[0]).name ?? c.name, entries, background, news });
    }
    return out;
  }

  const LEVEL_LABEL = { 1: '注意（Watch）', 2: '警示（Alert）', 3: '警告（Warning）' };
  const LEVEL_ZH = { 1: '一', 2: '二', 3: '三' };
  function travelSentences(tr, lang) {
    const sents = [];
    const srcs = new Map();
    for (const c of tr) {
      const id = `travel#${c.iso2}`;
      const date =
        c.entries
          .map((e) => e.date)
          .filter(Boolean)
          .sort()
          .at(-1) ?? null;
      srcs.set(id, {
        id,
        contentId: `travel.${c.iso2}`,
        type: 'travel',
        title: `旅遊疫情建議 · ${c.name}`,
        url: `/travel/${c.iso2.toUpperCase()}/`,
        owner: 'unit.epidemic-intelligence',
        ownerName: ownerNameOf(units, 'unit.epidemic-intelligence'),
        reviewedAt: date,
        isCurrent: true,
        license: 'OGDL-1.0',
        lang: 'zh-TW',
      });
      for (const e of c.entries.slice(0, 4)) {
        if (e.none || !(Number(e.level) > 0)) {
          sents.push({
            text:
              lang === 'zh-TW'
                ? `${c.name}目前無針對性旅遊疫情建議，請遵守一般預防措施（勤洗手、防蚊、注意飲食衛生）。`
                : `${c.name}: no targeted travel health notice at present; follow general precautions.`,
            cite: [id],
            slot: 0,
            score: 9,
          });
          continue;
        }
        const lvl = e.levelLabel
          ? `「${e.levelLabel}」`
          : e.level != null
            ? `第 ${e.level} 級${LEVEL_LABEL[e.level] ? `「${LEVEL_LABEL[e.level]}」` : ''}`
            : '';
        const dz = e.diseaseNames.join('、') + (e.area ? `，${e.area}` : '');
        sents.push({
          text:
            lang === 'zh-TW'
              ? `${c.name}${dz ? `（${dz}）` : ''}：旅遊疫情建議${lvl}${e.date ? `，發布日 ${e.date}` : ''}。`
              : `${c.name}${dz ? ` (${dz})` : ''}: travel notice level ${e.level ?? '-'}${e.date ? `, issued ${e.date}` : ''}.`,
          cite: [id],
          slot: 0,
          score: 9,
        });
        if (e.advice && lang === 'zh-TW') sents.push({ text: e.advice, cite: [id], slot: 0, score: 8 });
      }
    }
    // 全球背景提醒：各國共通，只說一次（放在逐國句之後；answer() 會保留這一句）
    const bg = new Map();
    for (const c of tr) for (const b of c.background ?? []) if (!bg.has(`${b.disease}|${b.level}`)) bg.set(`${b.disease}|${b.level}`, b);
    if (bg.size && tr[0]) {
      const id = `travel#${tr[0].iso2}`;
      const list = [...bg.values()];
      sents.push({
        background: true,
        cite: [id],
        slot: 0,
        score: 7,
        text:
          lang === 'zh-TW'
            ? `全球背景提醒：${list.map((b) => `${b.disease}第${LEVEL_ZH[b.level] ?? b.level}級${LEVEL_LABEL[b.level] ? `「${LEVEL_LABEL[b.level]}」` : ''}${b.date ? `（${b.date} 起，多數國家皆列）` : ''}`).join('、')}，遵守一般預防措施即可。`
            : `Global background notice: ${list.map((b) => `${b.disease} level ${b.level}`).join(', ')} applies to most countries; follow usual precautions.`,
      });
    }
    return { sentences: sents, sources: srcs };
  }

  /** 出國問句的答案句：旅遊建議（主句、全球背景）＋近期新聞＋（問疫苗時）行前接種通則＋檢索句（只留跟出國有關的）。回傳新的 picked */
  function travelCompose({ q, lang, LL, view, entities, tr: trv, picked, chunks, sourceMap, result }) {
    const ts = travelSentences(trv, lang);
    for (const [id, src] of ts.sources) sourceMap.set(id, src);
    // 全球背景提醒：目的地沒有針對性建議時緊接在「目前無針對性建議」之後；有針對性建議時排在最後（有空位才出現）
    const bgS = ts.sentences.filter((x) => x.background);
    const main = ts.sentences.filter((x) => !x.background).slice(0, 2);
    const noneOnly = trv.every((c) => c.entries.every((e) => e.none));
    // 第九十八輪（#198）：出國問句的檢索句只留跟出國有關的（標了這個國家、寫到國名或出國／行前／返國），長照專區連結這類只是撞到「流感疫苗」的句子不湊數
    const C = entities.countries[0];
    const iso = String(C.id).toUpperCase();
    const named = [
      ...entities.diseases.filter((d) => !d.derived).map((d) => d.id),
      ...entities.vaccines.flatMap((v) => vaccines.find((x) => x.id === v.id)?.diseases ?? []),
    ];
    picked = picked.filter((p) => p.chunk && ((p.chunk.countries ?? []).includes(iso) || p.text.includes(C.name) || TRAVEL_WORDS.test(p.text)));
    // 近 30 天提到這個國家的新聞稿／致醫界通函排第一（「日、韓流感已提早進入流行季，出國請提早至少 2 星期接種」比三年前的「無針對性建議」新）；問句點名疾病時只取同一疾病的
    const fresh =
      lang === 'zh-TW'
        ? poolFor(view, 'zh-TW')
            .chunks.filter(
              (c) =>
                /^(news|letter)$/.test(c.type) &&
                c.newsType !== 'clarification' &&
                c.publishedAt &&
                ageDays(c.publishedAt) >= 0 &&
                ageDays(c.publishedAt) <= 30 &&
                (!named.length || (c.diseases ?? []).some((d) => named.includes(d))) &&
                (c.sentences ?? []).some((x) => x.includes(C.name) && ADVICE_RE.test(x)),
            )
            .sort((a, b) => (b.publishedAt > a.publishedAt ? 1 : -1))[0]
        : null;
    const news = [];
    if (fresh) {
      sourceMap.set(fresh.id, sourceOf(fresh));
      news.push({ text: fresh.sentences.find((x) => x.includes(C.name) && ADVICE_RE.test(x)), cite: [fresh.id], chunk: fresh });
      picked = picked.filter((p) => p.text !== news[0].text);
    }
    // 問疫苗、答案卻沒有「出國前多久接種」⇒ 從同疾病的內容補一句通則（有才補）
    if ((VAX_CUE.test(q) || entities.vaccines.length) && ![...news, ...picked].some((p) => BEFORE_TRIP.test(p.text))) {
      const cand = [...chunks, ...poolFor(view, lang).chunks].filter(
        (c) => (!(c.diseases ?? []).length || (c.diseases ?? []).some((d) => named.includes(d))) && (c.sentences ?? []).some((x) => BEFORE_TRIP.test(x)),
      );
      const g = cand.find((c) => !/^(news|letter|media)$/.test(c.type)) ?? cand[0]; // 通則優先取常設內容（FAQ、疾病頁），新聞稿其次
      if (g) {
        sourceMap.set(g.id, sourceOf(g));
        picked.unshift({ text: g.sentences.find((x) => BEFORE_TRIP.test(x)), cite: [g.id], chunk: g });
      }
    }
    // 旅遊建議的資料日超過一年 ⇒ 明白標出年份，不讓舊的「無針對性建議」看起來像現況
    const d0 = ts.sources.get(`travel#${trv[0].iso2}`)?.reviewedAt;
    if (d0 && ageDays(d0) > 365)
      (result.notes ??= []).push(
        tr(
          LL,
          `${trv[0].name}的旅遊疫情建議資料日為 ${d0}（${d0.slice(0, 4)} 年），已逾一年，出發前請查最新等級。`,
          `The travel notice for ${trv[0].name} dates from ${d0}, over a year ago; check the latest level before you go.`,
        ),
      );
    picked = (noneOnly ? [...news, ...main, ...bgS, ...picked] : [...news, ...main, ...picked, ...bgS]).slice(0, 4);
    return picked;
  }
  return { travelFor, travelSentences, travelCompose };
}
