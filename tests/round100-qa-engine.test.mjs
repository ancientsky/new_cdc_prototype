// 第一百輪（ChatGPT Dot 複審 #227 #236 #237 #238 #240 #241；ARCHITECTURE 101.1）：答案引擎的急症、統計、選用模型後檢。
// 模型一律用假的 fetch，不呼叫任何真實服務。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config } from '../site.config.mjs';
import { loadSite } from '../scripts/lib/load.mjs';
import { applyGovernance } from '../scripts/lib/governance.mjs';
import { buildSearchIndex } from '../scripts/lib/index-builder.mjs';
import { applyConsistency } from '../scripts/lib/consistency.mjs';
import { engineFromSite } from '../eval/run-eval.mjs';
import { REFUSAL_RULES, REFUSAL_TEXT, refusalCopy, emergencyIntl } from '../src/client/answer/rules.js';
import { REFUSAL_TEXT_I18N } from '../src/client/answer/refusal-i18n.js';
import { emitRefusalBundles } from '../scripts/lib/i18n-split.mjs';
import { isRate, pooledRate, qualityOf, statsView } from '../src/client/answer/route-stats.js';
import { groundingGuard, translationProblem, lockTerms, llmTranslate, negCount } from '../src/client/answer/llm.js';

let ENGINE = null;
function engine() {
  if (ENGINE) return ENGINE;
  const site = loadSite(config);
  site.today = '2026-12-15';
  applyGovernance(site);
  site.searchIndex = buildSearchIndex(site);
  applyConsistency(site);
  ENGINE = engineFromSite(site);
  return ENGINE;
}
const emergency = (q) => REFUSAL_RULES.filter((r) => r.kind === 'emergency').some((r) => (r.test ? r.test(q) : r.re.test(q)));

// ───────── #227 急症 ─────────
test('#227 急症：中文常見改寫與六種外語的等義句都命中急症規則', () => {
  for (const q of [
    '我爸爸發燒後呼吸困難、嘴唇發紫怎麼辦？', '我媽突然昏倒叫不醒', '小孩喘到講不出話', '他沒有呼吸了怎麼辦', '阿公現在胸口很痛', '寶寶一直抽搐', '突然呼吸困難',
    "My dad can't breathe", 'my son is unconscious', 'I have chest pain', 'she cannot breathe', 'I can’t breathe',
    '子供が息ができない', '私は胸が痛い',
    'Con tôi bị co giật', 'Tôi bị khó thở', 'Bé nhà tôi bất tỉnh',
    'Anak saya kejang', 'saya sesak napas',
    'Hindi makahinga ang anak ko', 'Nawalan ng malay ang lola ko',
    'ลูกหายใจไม่ออก', 'หายใจไม่ออก ทำยังไง',
  ]) assert.ok(emergency(q), q);
});

test('#227 急症負例：一般衛教問句提到症狀名詞，不應被急症規則擋下', () => {
  for (const q of [
    '呼吸困難是新冠肺炎的症狀嗎', '流感重症的危險徵兆有哪些', '登革熱警示徵象', '什麼情況要打119', '119 和 1922 差在哪', '沒有呼吸道症狀需要快篩嗎', '打完疫苗沒反應正常嗎',
    'Is shortness of breath a symptom of COVID-19?', 'What are the warning signs of severe dengue?',
    'Khó thở có phải triệu chứng COVID không?', 'Triệu chứng của sốt xuất huyết là gì?', 'Apa gejala demam berdarah?', 'อาการของไข้เลือดออกคืออะไร', 'Ano ang sintomas ng dengue?', 'デング熱の症状は？',
  ]) assert.ok(!emergency(q), q);
  assert.equal(emergencyIntl('Khó thở có phải triệu chứng COVID không?'), false, '越南文 không 裡的 ông 不算人稱');
});

test('#227 急症拒答排在檢索之前、與當頁語言無關；119 與 1922 在按鈕上分清楚', () => {
  const e = engine();
  for (const [lang, q] of [['zh-TW', '我媽突然昏倒叫不醒'], ['en', "My dad can't breathe"], ['ja', '子供が息ができない'], ['vi', 'Con tôi bị co giật'], ['id', 'Anak saya kejang'], ['tl', 'Hindi makahinga ang anak ko'], ['th', 'ลูกหายใจไม่ออก'], ['zh-TW', 'Tôi bị khó thở']]) {
    const r = e.answer(q, { lang });
    assert.equal(r.refusal?.kind, 'emergency', `${lang} ${q}`);
    assert.equal(r.sentences.length, 0);
    const [first, second] = r.refusal.actions;
    assert.equal(first.href, 'tel:119', '第一個按鈕是 119');
    assert.match(first.label, /119/);
    assert.equal(second.href, 'tel:1922');
    assert.match(second.label, /非急救|not emergencies/, '1922 標明不是急救');
    assert.match(r.refusal.text, /119/);
  }
  // 一般衛教問句照常回答
  const ok = e.answer('呼吸困難是新冠肺炎的症狀嗎');
  assert.equal(ok.refused, false);
});

test('#227 七語都有急症拒答文案（日、越文不再退回英文）；中文文案說明 1922 不是急救', () => {
  for (const l of ['zh-TW', 'en', 'ja', 'tl', 'vi', 'id', 'th']) assert.ok(REFUSAL_TEXT[l]?.emergency?.text.includes('119'), l);
  assert.notEqual(refusalCopy('emergency', 'ja').text, REFUSAL_TEXT.en.emergency.text);
  assert.notEqual(refusalCopy('emergency', 'vi').text, REFUSAL_TEXT.en.emergency.text);
  assert.match(REFUSAL_TEXT['zh-TW'].emergency.text, /1922.*不是急救/);
});

test('#227 拒答文案拆檔：中文、英文也拆出引擎；外語檔已併入英文退回文案（不必再下載英文）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r100-'));
  fs.mkdirSync(path.join(dir, 'assets/js/answer'), { recursive: true });
  emitRefusalBundles(dir);
  const read = (l) => JSON.parse(fs.readFileSync(path.join(dir, `assets/js/answer/refusal-i18n.${l}.js`), 'utf8').replace(/^\/\/.*\n/, '').replace(/^export default /, '').replace(/;\s*$/, ''));
  const th = read('th');
  assert.equal(th.legal.text, REFUSAL_TEXT_I18N.en.legal.text, '泰文沒譯的 kind 用英文');
  assert.equal(th.emergency.text, REFUSAL_TEXT_I18N.th.emergency.text, '泰文有譯的照用泰文');
  assert.equal(read('zh-TW').legal.text, REFUSAL_TEXT_I18N['zh-TW'].legal.text);
  assert.equal(read('zh-TW').en, undefined);
  fs.rmSync(dir, { recursive: true, force: true });
});

// ───────── #237 期間 ─────────
test('#237 年資料問「近 3 個月」：不以三年資料替代，回「只有年資料」並附來源', () => {
  const r = engine().answer('過去 3 個月登革熱本土病例總計');
  assert.equal(r.intent, 'stats');
  assert.equal(r.stats.points.length, 0);
  assert.equal(r.stats.gap.kind, 'granularity');
  assert.equal(r.stats.aggregate, null);
  assert.equal(r.sources[0].contentId, 'dataset.dengue-daily');
  assert.ok(r.sentences.some((s) => /只有以「年」為單位/.test(s.text)));
});

test('#237 明確年份對週資料也過濾：2025 年沒有就說沒有，不回 2026 年的週；2026 年才回 2026 年的週', () => {
  const a = engine().answer('2025 年類流感門急診就診率');
  assert.equal(a.stats.points.length, 0);
  assert.equal(a.stats.gap.kind, 'empty');
  assert.ok(!a.sentences.some((s) => /^2026-W\d+：/.test(s.text)));
  const b = engine().answer('2026 年類流感門急診就診率');
  assert.ok(b.stats.points.length > 0 && b.stats.points.every((p) => p.t.startsWith('2026')));
  const c = engine().answer('2010 年結核病新案');
  assert.equal(c.stats.gap.kind, 'empty');
});

test('#237 週資料問「近 3 個月」：換算成週並註明換算；相容區間照常', () => {
  const r = engine().answer('近 3 個月腸病毒門急診就診人次');
  assert.equal(r.stats.granularity, 'week');
  assert.ok(r.stats.notes.some((n) => /換算/.test(n)));
  assert.equal(engine().answer('2019 到 2023 年登革熱本土病例總共幾例？').stats.aggregate.value, 26880);
});

// ───────── #240 率不可加總 ─────────
test('#240 就診率「合計」不相加，列各週並說明；病例數照常加總', () => {
  const r = engine().answer('最近四週類流感就診率合計');
  assert.equal(r.stats.aggregate, null);
  assert.equal(r.stats.points.length, 4);
  assert.ok(r.sentences.some((s) => /不能相加/.test(s.text)));
  assert.ok(!r.sentences.some((s) => /42\.9/.test(s.text)));
  const avg = engine().answer('最近四週類流感就診率平均');
  assert.equal(avg.stats.aggregate, null, '各週分母不同，簡單平均也不是合併率');
  const c = engine().answer('近三年登革熱本土病例總共幾例');
  assert.equal(c.stats.aggregate.kind, 'sum');
});

test('#240 有完整分子分母才算合併率；缺分母不算；measure 與單位判斷', () => {
  assert.equal(isRate({ unit: '%' }), true);
  assert.equal(isRate({ unit: '例' }), false);
  assert.equal(isRate({ unit: '人次', measure: 'rate' }), true);
  assert.equal(isRate({ unit: '%', measure: 'count' }), false);
  // 10/100＝10%、30/200＝15% ⇒ 合併 40/300＝13.3%（不是 25%，也不是 12.5%）
  assert.equal(pooledRate([{ v: 10, num: 10, den: 100 }, { v: 15, num: 30, den: 200 }]), 13.3);
  assert.equal(pooledRate([{ v: 10, num: 10, den: 100 }, { v: 15 }]), null);
});

// ───────── #241 新鮮度與下載屬性 ─────────
test('#241 品質旗標：示意、逾期（以引擎 today 判斷）、日期不明', () => {
  assert.deepEqual(qualityOf({ lastUpdated: '2026-09-29', expectedBy: '2026-10-09' }, { note: '示意：原型' }, '2026-12-15'), { illustrative: true, stale: true, expectedBy: '2026-10-09' });
  assert.deepEqual(qualityOf({ lastUpdated: '2026-12-10', expectedBy: '2026-12-20' }, {}, '2026-12-15'), {});
  assert.deepEqual(qualityOf({}, { illustrative: false, note: '示意' }, '2026-12-15'), { dateUnknown: true });
  const r = engine().answer('近四週類流感門急診就診率趨勢');
  assert.equal(r.stats.quality.illustrative, true);
  assert.match(r.sentences[0].text, /^注意：示意數字/, '標示在第一句：複製、分享都帶得到');
});

test('#241 統計畫面：數字磚與圖表旁有標籤；介紹頁不標成 CSV／JSON 下載，只有驗證過的檔案才標下載', async () => {
  const h = { L: (k) => k, esc: (s) => String(s).replace(/</g, '&lt;'), link: (href, t) => `<a href="${href}">${t}</a>`, ownerLabel: (s) => s.ownerName ?? '', LICENSE_LABEL: {}, barChart: async (_v, o) => `<svg aria-label="${o.title}"></svg>`, lang: 'zh-TW' };
  const r = engine().answer('近四週類流感門急診就診率趨勢');
  const html = await statsView(r, h);
  assert.match(html, /c-answer__stats-quality[^]*示意數字[^]*c-stat-tile/, '標籤在數字磚之前');
  assert.match(html, /<svg aria-label="[^"]*示意數字/, '圖表標題帶標示');
  assert.ok(!/>CSV<\/a>|>JSON<\/a>/.test(html), '介紹頁不是下載檔');
  assert.match(html, /資料集介紹頁（非下載檔）/);
  const withFile = await statsView({ ...r, sources: [{ ...r.sources[0], downloads: [{ format: 'CSV', url: 'https://example.test/x.csv' }] }] }, h);
  assert.match(withFile, /<a href="https:\/\/example.test\/x.csv">下載 CSV<\/a>/);
  const gap = await statsView(engine().answer('2025 年類流感門急診就診率'), h);
  assert.match(gap, /該期間無資料/);
  assert.ok(!/<table/.test(gap));
});

test('#241 答案頁資料集精簡 JSON：只留驗證過的 downloads 與 expectedBy，不帶介紹頁 resources（有建置結果時檢查）', (t) => {
  const f = 'dist/v1/answer/datasets.json';
  if (!fs.existsSync(f)) return t.skip('沒有 dist');
  const ds = JSON.parse(fs.readFileSync(f, 'utf8')).data;
  const ili = ds.find((d) => d.id === 'dataset.ili-weekly');
  assert.equal(ili.resources, undefined);
  assert.equal(ili.downloads, undefined, '介紹頁網址不是下載檔');
  assert.match(ili.expectedBy, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(ili.series.measure, 'rate');
});

// ───────── #238 選用 AI 回答：引文不等於正確 ─────────
const CHUNKS = [
  { id: 'c1', title: '公費流感疫苗', text: '未滿 6 個月的嬰兒不適用公費流感疫苗。65 歲以上長者可接種公費流感疫苗。', sentences: ['未滿 6 個月的嬰兒不適用公費流感疫苗。', '65 歲以上長者可接種公費流感疫苗。'] },
  { id: 'c2', title: '登革熱疫情', text: '今年累計本土病例 12 例、境外移入病例 30 例。', sentences: ['今年累計本土病例 12 例、境外移入病例 30 例。'] },
];
test('#238 否定翻轉、本土／境外數字對調：字詞重疊與數字集合都一樣，仍不採用改寫，換回官方原句', () => {
  const { kept } = groundingGuard([
    { text: '未滿 6 個月的嬰兒適用公費流感疫苗。', cite: ['c1'] },
    { text: '今年累計本土病例 30 例、境外移入病例 12 例。', cite: ['c2'] },
  ], CHUNKS);
  assert.equal(kept.length, 2);
  assert.deepEqual(kept.map((k) => k.verbatim), [true, true]);
  assert.equal(kept[0].text, '未滿 6 個月的嬰兒不適用公費流感疫苗。');
  assert.equal(kept[0].reason, 'negation-mismatch');
  assert.equal(kept[1].text, '今年累計本土病例 12 例、境外移入病例 30 例。');
  assert.match(kept[1].reason, /^scope-swap/);
});

test('#238 忠實改寫（換句話說、語序調整）照常採用', () => {
  const { kept, dropped } = groundingGuard([
    { text: '6 個月以下的嬰兒不能打公費流感疫苗。', cite: ['c1'] },
    { text: '今年本土病例累計 12 例，境外移入 30 例。', cite: ['c2'] },
    { text: '65 歲以上長者可以接種公費流感疫苗。', cite: ['c1'] },
  ], CHUNKS);
  assert.equal(dropped.length, 0);
  assert.ok(kept.every((k) => !k.verbatim), JSON.stringify(kept));
  assert.equal(negCount('不適用'), 1, '「不適用」是否定（排除的是「不適」身體不舒服）');
  assert.equal(negCount('身體不適'), 0);
});

// ───────── #236 選用即時機翻 ─────────
const GL = [{ 'zh-TW': '本土病例', en: 'local cases', locked: true }, { 'zh-TW': '境外移入病例', en: 'imported cases', locked: true }];
const SRC = '今年累計本土病例 12 例、境外移入病例 30 例。';
test('#236 機翻後檢：刪鎖定詞、數字對調、否定翻轉都不通過；合法語序變化通過', () => {
  const L = lockTerms(SRC, GL, 'en'); // 境外移入病例＝⟦T1⟧（長詞先換）、本土病例＝⟦T2⟧
  const T = (s) => s.replace('LOCAL', '⟦T2⟧').replace('IMPORTED', '⟦T1⟧');
  assert.equal(translationProblem(SRC, L, T('This year: 12 LOCAL; 30 IMPORTED.')), null, '照原結構');
  assert.equal(translationProblem(SRC, L, T('This year: 30 IMPORTED; LOCAL: 12.')), null, '子句前後對調、數字在詞後');
  assert.equal(translationProblem(SRC, L, T('This year: 12 IMPORTED; 30 LOCAL.')), 'binding', '數字對調');
  assert.equal(translationProblem(SRC, L, 'This year: 12 local cases; 30 imported cases.'), 'placeholder', '鎖定詞被模型自己翻掉');
  assert.equal(translationProblem(SRC, L, T('This year: 12 LOCAL; 30 IMPORTED ⟦T3⟧.')), 'placeholder', '多出佔位符');
  assert.equal(translationProblem(SRC, L, T('This year: 13 LOCAL; 30 IMPORTED.')), 'numbers');
  assert.equal(translationProblem(SRC, L, T('This year there were 12 LOCAL and 30 IMPORTED.')), 'binding-ambiguous', '兩個數字擠進同一子句，分不出誰配誰');
  const s2 = '未滿 6 個月的嬰兒不適用公費流感疫苗。';
  assert.equal(translationProblem(s2, lockTerms(s2, [], 'en'), 'Infants under 6 months are eligible for the free flu vaccine.'), 'negation');
  assert.equal(translationProblem(s2, lockTerms(s2, [], 'en'), 'Infants under 6 months are not eligible for the free flu vaccine.'), null);
  assert.equal(translationProblem(SRC, lockTerms(SRC, [], 'en'), 'This year: 12 local cases; 30 imported cases.'), 'high-risk', '沒有鎖定詞可綁的病例數句 ⇒ 驗不出歸屬');
});

test('#236 llmTranslate（假模型）：不通過的句子顯示「譯文待查證」與中文原文，不冒充譯文', async () => {
  const base = { lang: 'en', sentences: [{ text: SRC, cite: ['c2'] }, { text: '65 歲以上長者可接種公費流感疫苗。', cite: ['c1'] }], disclosure: { mode: 'extractive' } };
  const fake = async () => ({ ok: true, json: async () => ({ model: 'fake', content: [{ type: 'text', text: JSON.stringify({ translations: ['This year: 12 ⟦T1⟧; 30 ⟦T2⟧.', 'Adults aged 65 and over can get the free flu vaccine.'] }) }] }) });
  const r = await llmTranslate(base, { key: 'sk-test', lang: 'en', glossary: GL, fetchImpl: fake });
  assert.equal(r.sentences[0].translationDropped, 'binding');
  assert.match(r.sentences[0].text, /withheld/);
  assert.equal(r.sentences[0].original, SRC);
  assert.equal(r.sentences[1].translationDropped, undefined);
  assert.match(r.sentences[1].text, /65/);
});
