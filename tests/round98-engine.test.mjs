// 第九十八輪（Grokbot 第六批，ARCHITECTURE 99.2）：答案引擎
//   #194 跨疾病拼接（諾羅病毒拼入麻疹句）、#199 離題句套「AI 整理」外框與問句類型（費用、症狀…）、#200 英文 flu shot 地點題（#75 回歸）、
//   #202 相關頁面的發布日／舊聞／時間衰減、#198 出國＋疫苗、#212 禽流感同義詞與人傳人 FAQ。
// 用真實內容建索引（與 build.mjs 同順序），斷言民眾看得到的行為（引用、句子、拒答、畫面字樣），不綁內部分數。規則說明見 docs/ask-search-llm.md §23。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { config } from '../site.config.mjs';
import { loadSite } from '../scripts/lib/load.mjs';
import { applyGovernance } from '../scripts/lib/governance.mjs';
import { buildSearchIndex } from '../scripts/lib/index-builder.mjs';
import { applyConsistency } from '../scripts/lib/consistency.mjs';
import { DEMO_TODAY } from '../scripts/lib/demo-clock.mjs';
import { engineFromSite } from '../eval/run-eval.mjs';
import { buildLexicon } from '../src/client/answer/lexicon.js';
import { ASK_FACETS, isLowRelevance } from '../src/client/answer/rules.js';
import { judge } from '../src/client/answer/judge.js';

globalThis.window ??= {};
globalThis.document ??= { documentElement: { lang: 'zh-TW', dataset: {} }, querySelector: () => null, head: { appendChild() {} }, createElement: () => ({}) };
globalThis.location ??= { pathname: '/ask/' };
const { traditionalList, isNoAnswer } = await import('../src/client/answer/render.js');

function build(mutate) {
  const s = loadSite(config);
  s.today = DEMO_TODAY;
  mutate?.(s);
  applyGovernance(s);
  s.searchIndex = buildSearchIndex(s);
  applyConsistency(s);
  return s;
}
let SITE = null;
let ENGINE = null;
const site = () => (SITE ??= build());
const engine = () => (ENGINE ??= engineFromSite(site()));
const ask = (q, lang = 'zh-TW', e = engine()) => e.answer(q, { lang });
const cites = (r) => (r.sources ?? []).map((s) => s.contentId);
const text = (r) => (r.sentences ?? []).map((s) => s.text).join(' ');
const MEASLES = /出疹|空氣傳播/;

// ───────── #194 跨疾病拼接 ─────────

test('#194 詞典外病原：抓得到「沙門氏菌／腺病毒／頭蝨」，已知病名、病名的病原、泛稱都不算', () => {
  // 合併後內容組已把諾羅病毒、黴漿菌肺炎收進疾病主檔（有疾病頁），它們改由疾病實體處理，所以這裡改用站上仍沒有的病原驗規則
  const m = (p) => JSON.parse(fs.readFileSync(`content/master/${p}`, 'utf8'));
  const un = (v) => v.data ?? v;
  const lex = buildLexicon({
    diseases: un(m('diseases.json')),
    glossary: un(m('glossary.json')),
    vaccines: un(m('vaccines.json')),
    units: un(m('units.json')),
  });
  assert.equal(lex.unknownSubject('沙門氏菌會傳染多久')?.name, '沙門氏菌');
  assert.equal(lex.unknownSubject('我家小孩得了腺病毒')?.name, '腺病毒');
  assert.equal(lex.unknownSubject('頭蝨怎麼處理')?.name, '頭蝨');
  for (const q of ['諾羅病毒會傳染多久', '黴漿菌肺炎症狀', '流感病毒會怎樣', '腸病毒症狀', '結核菌會傳染嗎', '細菌感染', '肺炎鏈球菌疫苗', '輪狀病毒疫苗'])
    assert.equal(lex.unknownSubject(q), null, q);
});

test('#194 諾羅病毒（合併後有疾病頁與 FAQ）：三種問法都不拼入麻疹，「傳染多久」引用諾羅病毒自己的內容並講到期間', () => {
  for (const q of ['諾羅病毒會傳染多久', '諾羅病毒症狀', '諾羅病毒怎麼消毒']) {
    const r = ask(q);
    assert.doesNotMatch(text(r), MEASLES, q);
    assert.ok(!cites(r).some((c) => c.includes('measles')), `${q}：${cites(r)}`);
  }
  const r = ask('諾羅病毒會傳染多久');
  assert.ok(!r.refused, JSON.stringify(r.refusal));
  assert.ok(
    cites(r).some((c) => c.includes('norovirus')),
    String(cites(r)),
  );
  assert.ok(
    r.sentences.some((s) => ASK_FACETS.find((f) => f.key === 'contagious').a.test(s.text)),
    text(r),
  );
});

test('#194 同一條規則對「收進詞彙主檔、但沒有疾病頁」的諾羅病毒與別的詞典外病原一樣成立', () => {
  // 內容組可能把諾羅病毒收進疾病主檔：這時改由疾病實體篩片段（retrieve 排除別的疾病），仍不得出現麻疹
  const withNoro = engineFromSite(
    build(
      (s) =>
        s.master.diseases.some((d) => d.id === 'disease.norovirus') ||
        s.master.diseases.push({
          id: 'disease.norovirus',
          slug: 'norovirus',
          name: '諾羅病毒',
          nameEn: 'Norovirus',
          aliases: [],
          hasPage: false,
          owner: 'unit.acute-infectious',
        }),
    ),
  );
  for (const q of ['諾羅病毒會傳染多久', '諾羅病毒症狀', '諾羅病毒怎麼消毒']) {
    const r = ask(q, 'zh-TW', withNoro);
    assert.doesNotMatch(text(r), MEASLES, q);
    assert.ok(!cites(r).some((c) => c.includes('measles')), q);
  }
  // 站上完全沒有的病原：查無，不拿「會傳染多久」撞到的別的疾病回答
  for (const q of ['沙門氏菌會傳染多久', '腺病毒會傳染多久']) {
    const r = ask(q);
    assert.equal(r.refusal?.kind, 'no-match', q);
    assert.ok(
      r.guards.some((g) => g.kind === 'subject-focus'),
      q,
    );
  }
});

// ───────── #199 離題句與問句類型 ─────────

test('#199 頭蝨：站上沒有 ⇒ 查無，不列「處理天數」「流感停課」', () => {
  const r = ask('頭蝨怎麼處理');
  assert.equal(r.refusal?.kind, 'no-match');
  assert.doesNotMatch(text(r), /處理天數|停課/);
});

test('#199 黴漿菌肺炎症狀：「流行病原體以流感為多…及黴漿菌」不是症狀，不當答案', () => {
  const r = ask('黴漿菌肺炎症狀');
  assert.ok(!cites(r).includes('news.2026-12-10-no-new-virus-clarification'), cites(r));
  if (!r.refused)
    assert.ok(
      r.sentences.some((s) => ASK_FACETS[1].a.test(s.text)),
      '有回答就要有症狀句',
    );
  else assert.match(r.refusal.text, /黴漿菌的症狀/);
});

test('#199 費用題：先從同一疾病的內容補費用句；真的沒有才在答案前說「站內沒有…的費用資訊」', () => {
  const r = ask('狂犬病疫苗多少錢');
  assert.equal(r.refused, false);
  assert.ok(r.sentences.some((s) => /公費|元|免費/.test(s.text)) || r.facetGap === 'cost', text(r));
  const en = ask('How much does a flu shot cost?', 'en');
  assert.equal(en.refused, false);
  if (en.facetGap) assert.match(en.notes[0], /no information on cost/);
  assert.deepEqual(judge({ expect: { facet: 'cost' } }, en), []);
  // 問的就是症狀／傳染期時，站上明明有就要補進來（麻疹傳染期在麻疹 FAQ）
  assert.match(text(ask('麻疹傳染期有多長')), /出疹前 4 天到出疹後 4 天/);
});

test('#199 相關程度較低：畫面改列「相關頁面」，不套「回答 · AI 整理」外框，揭露列改為「未產生答案」', () => {
  const low = { refused: false, relevance: 0.45, sentences: [{ text: 'x', n: [1] }], sources: [{ n: 1, title: 't', url: '/x/' }], auditId: 'A-1' };
  assert.equal(isLowRelevance(low), true);
  assert.equal(isNoAnswer(low), true);
  const ui = fs.readFileSync('src/client/answer/ui.js', 'utf8');
  assert.match(ui, /if \(lowRel && !r\.stats && r\.sentences\?\.length\) \{[\s\S]{0,400}traditionalList\(/);
  assert.match(ui, /if \(!r\.stats && !lowRel\) parts\.push\(sourceList/);
});

// ───────── #200 英文地點題 ─────────

test('#200 where can I get a flu shot／jab：shot＝vaccine，答地點、不先出態勢卡、接種點連結排第一', () => {
  for (const q of ['where can I get a flu shot', 'Where can I get a flu jab?']) {
    const r = ask(q, 'en');
    assert.equal(r.refused, false, q);
    assert.match(text(r), /health cent|clinic/i, q);
    assert.ok(!r.situation, `${q}：不應有態勢卡`);
    assert.match(String(r.actions[0]?.href), /vaxmap/, q);
  }
  // 中文地點題同樣不出態勢卡
  assert.ok(!ask('流感疫苗去哪裡打').situation);
});

// ───────── #202 相關頁面的發布日與舊聞 ─────────

test('#202 相關頁面：新聞稿／通函帶發布日與「舊聞」旗標，畫面顯示「發布」與「舊聞」', () => {
  // 合併後「小孩發燒39度要去急診嗎」已有內容組的 FAQ 直接回答（不再列相關頁面），改直接驗相關頁面清單本身
  const r = { list: engine().traditionalList('流感疫苗接種踴躍', 'public', 'zh-TW', 20) };
  const news = (r.list ?? []).filter((x) => x.type === 'news');
  assert.ok(news.length, '相關頁面應含新聞稿');
  for (const n of news) {
    assert.ok(n.publishedAt, n.id);
    assert.equal(n.old, (Date.parse(DEMO_TODAY) - Date.parse(n.publishedAt)) / 864e5 > 30, n.id);
  }
  assert.ok(!r.list.filter((x) => x.type !== 'news' && x.type !== 'letter').some((x) => 'publishedAt' in x), '常設內容不標發布日');
  const html = traditionalList(
    [{ url: '/news/a/', title: '舊新聞', ownerName: '急性傳染病組', reviewedAt: '2026-10-06', publishedAt: '2026-10-06', old: true }],
    '相關頁面',
  );
  assert.match(html, /發布 2026-10-06/);
  assert.match(html, /舊聞/);
});

test('#202 時間衰減：同一則新聞稿發布越久排名分數越低（同題同內容，只差發布日）', () => {
  const s = site();
  const list = (today) => engineFromSite({ ...s, today }).traditionalList('流感疫苗接種踴躍', 'public', 'zh-TW', 20);
  const a = list('2026-10-07').find((x) => x.type === 'news');
  const b = list('2027-03-01').find((x) => x.id === a?.id);
  assert.ok(a && b, a?.id);
  assert.ok(b.score < a.score, `${a.score} → ${b.score}`);
  assert.equal(a.old, false);
  assert.equal(b.old, true);
});

// ───────── #198 出國＋疫苗 ─────────

test('#198 去日本要打流感疫苗嗎：近 30 天提到日本的新聞稿排第一、過舊的旅遊建議標年份、長照句不混入', () => {
  const r = ask('去日本要打流感疫苗嗎');
  assert.equal(r.sources[0].contentId, 'news.2026-12-15-enhanced-flu-vaccine-65plus');
  assert.match(r.sentences[0].text, /出國請提早至少 2 星期/);
  assert.ok(!cites(r).includes('topic.ltc-infection-control'));
  assert.ok(
    (r.notes ?? []).some((n) => /2023 年.*已逾一年/.test(n)),
    JSON.stringify(r.notes),
  );
  // 發布逾 30 天後不再當「近期新聞」
  const later = ask('去日本要打流感疫苗嗎', 'zh-TW', engineFromSite({ ...site(), today: '2027-02-01' }));
  assert.ok(!cites(later).includes('news.2026-12-15-enhanced-flu-vaccine-65plus') || later.sources[0].type !== 'news');
});

test('#198 出國＋疫苗沒講到「出國前多久接種」時，從同疾病的常設內容補通則句', () => {
  const r = ask('我1968年生，下個月要去越南，要打MMR嗎');
  assert.match(text(r), /出國前 2[–-]4 週/);
  assert.ok(
    cites(r).some((c) => c.startsWith('disease.measles') || c.startsWith('faq.measles') || c.startsWith('vaccine.mmr')),
    cites(r),
  );
});

// ───────── #212 禽流感 ─────────

test('#212 H5N1／H5N6／禽流感／bird flu 都對到新型A型流感，人傳人問題由待確認 FAQ 回答', () => {
  const g = JSON.parse(fs.readFileSync('content/master/glossary.json', 'utf8'));
  const term = (g.data ?? g).find((x) => x.id === 'term.novel-influenza-a');
  for (const a of ['禽流感', 'H5N1', 'H7N9', 'H5N6']) assert.ok(term.aliases.includes(a), a);
  const faq = JSON.parse(fs.readFileSync('content/faq/novel-influenza-a-human-to-human.json', 'utf8'));
  assert.equal(faq.verification.status, 'pending');
  assert.equal(faq.owner, 'unit.preparedness');
  assert.ok(faq.publishedAt <= DEMO_TODAY && faq.reviewedAt <= DEMO_TODAY);
  assert.ok(faq.verification.sources.some((x) => x.url.startsWith('https://www.cdc.gov.tw/')));
  for (const [q, lang] of [
    ['H5N1禽流感會人傳人嗎', 'zh-TW'],
    ['禽流感會人傳人嗎', 'zh-TW'],
    ['Can bird flu spread between people?', 'en'],
  ]) {
    const r = ask(q, lang);
    assert.equal(r.refused, false, q);
    assert.ok(cites(r).includes('faq.novel-influenza-a-human-to-human'), `${q}：${cites(r)}`);
    assert.ok(!cites(r).includes('disease.influenza'), `${q}：不得拿季節性流感回答`);
  }
});
