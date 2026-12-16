// 第九十八輪 content（#197、#201、#208、#209、#210）：態勢卡日期與連動待辦、症狀就醫指引、諾羅／黴漿菌疾病頁、
// Banner 完整日期規則、每頁一個 h1。說明見 docs/content-governance-r98.md。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { govern, mk, addItem, config, DEMO_TODAY } from './helpers.mjs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import * as home from '../src/templates/public/home.mjs';
import { sitWhen } from '../src/templates/public/_partials.mjs';
import { bannerDateFindings, validateSite } from '../scripts/lib/validate.mjs';
import { SITUATION_STALE_DAYS } from '../scripts/lib/governance.mjs';
import { DEFAULT_ASK_DATA_KB } from '../scripts/lib/js-budget.mjs';
import { buildSearchIndex } from '../scripts/lib/index-builder.mjs';
import { engineFromSite } from '../eval/run-eval.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const readJSON = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const h1Count = (h) => (String(h).match(/<h1[\s>]/g) ?? []).length;
const site = govern();
const ctxOf = (s, lang = 'zh-TW') => makeCtx(s, lang, { path: '/', alternates: config.langs.map((l) => l.code) });

// ───── #210：每頁只有一個 h1 ─────

test('#210 首頁七語都只有一個 h1（預設 A 版；B 版的主標題降為 h2／p）', () => {
  for (const { code } of config.langs) {
    const h = String(home.render(ctxOf(site, code)));
    assert.equal(h1Count(h), 1, `${code} 首頁 h1 數量`);
    assert.match(h, /<h1 id="hero-h">/, `${code}：A 版是主版，h1 在 A`);
  }
});

test('#210 尖峰期自動切 B 版時，h1 換到 B 版、A 版降為 h2，仍只有一個', () => {
  const s = govern(DEMO_TODAY, (x) => { const flu = x.situation.items.find((i) => i.disease === 'disease.influenza'); flu.pinned = true; flu.status = 'peak'; });
  for (const { code } of config.langs) {
    const h = String(home.render(ctxOf(s, code)));
    assert.equal(h1Count(h), 1, `${code} 尖峰首頁 h1 數量`);
    assert.match(h, /<h1 class="c-hero__prompt">/, code);
    assert.match(h, /<h2 id="hero-h">/, code);
  }
});

test('#210 已建置的 dist：每個頁面（含後台）剛好一個 h1（dist 不存在就略過）', (t) => {
  const dist = path.join(ROOT, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) return t.skip('沒有 dist（先 npm run build）');
  const bad = [];
  let n = 0;
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!(dir === dist && ['assets', 'pagefind', 'img', 'files'].includes(e.name))) walk(p); continue; }
      if (!e.name.endsWith('.html')) continue;
      const h = fs.readFileSync(p, 'utf8');
      if (/http-equiv="refresh"/i.test(h)) continue; // 轉址頁沒有內容
      n++;
      const c = h1Count(h);
      if (c !== 1) bad.push(`${path.relative(dist, p)}:${c}`);
    }
  };
  walk(dist);
  assert.ok(n > 100, `掃到的頁數太少：${n}`);
  assert.deepEqual(bad, [], `h1 不是剛好一個的頁面：${bad.slice(0, 20).join('、')}`);
});

// ───── #209：Banner 日期要寫年份、未來生效要有 effectiveAt ─────

const banner = (over) => mk({ type: 'banner', title: 'T', ...over });

test('#209 沒寫年份的「X月X日起」、斜線月日、英文日月都會被抓出來', () => {
  const f = (o) => bannerDateFindings(banner(o), '2026-12-15').map((x) => x.problem);
  assert.deepEqual(f({ subline: '1月5日起開打' }), ['no-year']);
  assert.deepEqual(f({ subline: '1/5 起開打' }), ['no-year']);
  assert.deepEqual(f({ i18n: { en: { subline: 'From 5 January' } } }), ['no-year']);
  assert.deepEqual(f({ i18n: { en: { subline: 'Starting January 5' } } }), ['no-year']);
  assert.deepEqual(f({ subline: '2027 年 1 月 5 日起開打' }), ['needs-effectiveAt']);
  assert.deepEqual(f({ subline: '2027 年 1 月 5 日起開打', effectiveAt: '2027-01-06' }), ['effectiveAt-mismatch']);
  assert.deepEqual(f({ subline: '2027 年 1 月 5 日起開打', effectiveAt: '2027-01-05' }), []);
  assert.deepEqual(f({ subline: '2026 年 10 月 1 日起開打' }), [], '已經生效的日期不需要 effectiveAt');
});

test('#209 流感 Banner：完整日期、「在此之前可先接種」、兩個 CTA、effectiveAt，中英文都沒有違規', () => {
  const b = readJSON('content/banners/2026-flu-vaccine.json');
  assert.match(b.subline, /2027 年 1 月 5 日起/);
  assert.match(b.subline, /在此之前可先接種一般公費流感疫苗/);
  assert.equal(b.effectiveAt, '2027-01-05');
  assert.ok(b.cta?.label && b.cta2?.label && b.cta.url !== b.cta2.url);
  assert.match(b.i18n.en.subline, /5 January 2027/);
  assert.ok(b.i18n.en.cta2?.label);
  const live = site.byId.get(b.id);
  assert.deepEqual(bannerDateFindings(live, DEMO_TODAY), []);
  const h = String(home.render(ctxOf(site)));
  assert.ok(h.includes(b.cta2.label), '首頁 Banner 有第二顆按鈕');
  assert.match(h, /2027-01-05 起實施，尚未開始/);
});

test('#209 validateSite：已發布 Banner 沒寫年份會擋建置', () => {
  const s = govern(DEMO_TODAY, (x) => addItem(x, banner({ subline: '3月1日起實施' })));
  assert.ok(validateSite(s).some((e) => /沒有寫年份/.test(e)));
});

// ───── #197：態勢卡資料期間／發布日、資料較舊、有較新的新聞稿 ─────

test('#197 current.json 更新到第 49 週（12/15 新聞稿真實數字），舊版封存', () => {
  const cur = readJSON('content/situation/current.json');
  assert.equal(cur.publishedAt, '2026-12-15');
  assert.ok(cur.publishedAt <= DEMO_TODAY);
  const flu = cur.items.find((i) => i.disease === 'disease.influenza');
  assert.equal(flu.dataWeek, 49);
  assert.equal(flu.dataPeriodStart, '2026-12-06');
  assert.equal(flu.dataPeriodEnd, '2026-12-12');
  assert.equal(flu.sourceDate, '2026-12-15');
  assert.match(flu.metricValue, /88,122/);
  assert.ok(fs.existsSync(path.join(ROOT, 'content/situation/history/2026-12-14.json')));
  assert.ok(!JSON.stringify(cur).includes('生效日'));
});

test('#197 卡片分開顯示「資料期間（第 N 週、起訖）」與「發布日」；超過 14 日標資料較舊', () => {
  assert.equal(SITUATION_STALE_DAYS, 14);
  const ctx = ctxOf(site);
  const flu = site.situation.items.find((i) => i.disease === 'disease.influenza');
  const h = String(sitWhen(ctx, flu));
  assert.match(h, /資料期間 第 49 週（12\/6–12\/12）/);
  assert.match(h, /發布日 2026-12-15/);
  assert.ok(!h.includes('資料較舊'));
  assert.equal(site.gov.situation.cards['disease.enterovirus'].stale, true, '腸病毒停在 11/28，12/15 已超過 14 日');
  assert.match(String(sitWhen(ctx, site.situation.items.find((i) => i.disease === 'disease.enterovirus'))), /資料較舊/);
  const en = String(sitWhen(ctxOf(site, 'en'), flu));
  assert.ok(!/資料|發布/.test(en), '英文卡不混中文標籤');
});

test('#197 有比卡片 sourceDate 更新、標了該疾病的新聞稿 ⇒ 卡片連結＋「態勢待更新」待辦；通函不算', () => {
  const s = govern('2026-12-18', (x) => {
    addItem(x, mk({ type: 'news', id: 'news.test-flu-w50', title: '流感測試新聞稿', publishedAt: '2026-12-17', diseases: ['disease.influenza'] }));
    addItem(x, mk({ type: 'news', id: 'news.test-covid-letter', title: '致醫界通函', newsType: 'letter', publishedAt: '2026-12-17', diseases: ['disease.covid-19'] }));
  });
  const card = s.gov.situation.cards['disease.influenza'];
  assert.equal(card.newerNews?.id, 'news.test-flu-w50');
  const todo = s.gov.todos.find((t) => t.kind === 'situation-newer-news' && t.newsId === 'news.test-flu-w50');
  assert.ok(todo, '應開態勢待更新待辦');
  assert.equal(todo.dueAt, '2026-12-19');
  assert.equal(s.gov.todoKindLabels['situation-newer-news'], '態勢待更新（有較新的新聞稿）');
  assert.equal(s.gov.situation.cards['disease.covid-19'].newerNews, null);
  const h = String(sitWhen(ctxOf(s), s.situation.items.find((i) => i.disease === 'disease.influenza')));
  assert.match(h, /有較新的新聞稿 →/);
  // 現行內容（12/15）沒有比卡片新的新聞稿：不應有這類待辦
  assert.ok(!site.gov.todos.some((t) => t.kind === 'situation-newer-news'));
});

// ───── #208：諾羅病毒、黴漿菌肺炎、主題覆蓋清單 ─────

test('#208 兩個疾病頁：非法定（legalCategory null）、待確認、引用 cdc.gov.tw、未提供翻譯', () => {
  for (const id of ['disease.norovirus', 'disease.mycoplasma-pneumoniae']) {
    const d = site.byId.get(id);
    assert.ok(d && d.status === 'published', id);
    assert.equal(d.legalCategory, null);
    assert.equal(d.verification?.status, 'pending');
    assert.ok(d.owner);
    assert.ok((d.verification.sources ?? []).every((u) => /^https:\/\/www\.cdc\.gov\.tw\//.test(u.url ?? u)), id);
    for (const [lang, v] of Object.entries(d.languages)) if (lang !== 'zh-TW') assert.equal(v.status, 'none', `${id} ${lang}`);
    assert.ok(site.diseaseMasterById.get(id), '疾病主檔有這筆');
  }
  assert.ok(!site.gov.notifyTable.flatMap((g) => g.diseases).some((d) => d.id === 'disease.norovirus' || d.id === 'disease.mycoplasma-pneumoniae'), '非法定傳染病不進通報時限表');
});

test('#208 消毒 FAQ 寫出漂白水濃度；FAQ 都標待確認', () => {
  const f = site.byId.get('faq.norovirus-disinfect');
  assert.match(f.answerMarkdown, /1,000 ppm/);
  assert.match(f.answerMarkdown, /5,000 ppm/);
  for (const id of ['faq.norovirus-contagious-period', 'faq.norovirus-symptoms', 'faq.mycoplasma-symptoms', 'faq.mycoplasma-transmission']) assert.equal(site.byId.get(id)?.verification?.status, 'pending', id);
});

test('#208 主題覆蓋清單：統計對得上、沒有不一致；狀態值只能是三種', () => {
  const c = site.gov.diseaseCoverage;
  assert.ok(c.total >= 90);
  assert.equal(c.migrated + c.pending + c.notMigrating, c.total);
  assert.deepEqual(c.mismatches, []);
  assert.ok(c.migrated >= 18);
  const s = govern(DEMO_TODAY, (x) => { x.governance.diseaseCoverage.items.find((i) => i.diseaseId === 'disease.norovirus').status = 'pending'; });
  assert.ok(s.gov.diseaseCoverage.mismatches.some((m) => m.includes('病毒性腸胃炎')));
  assert.ok(validateSite(s).some((e) => /覆蓋清單|清單/.test(e)));
});

// ───── #201：症狀就醫指引 ─────

test('#201 症狀就醫指引頁：三層分級、119 與 1922、待確認與權責單位', () => {
  const p = site.byId.get('page.symptom-care-guide');
  assert.equal(p.slug, 'tasks/symptoms/when-to-see-doctor');
  assert.equal(p.verification?.status, 'pending');
  assert.equal(p.owner, 'unit.acute-infectious');
  const body = JSON.stringify(p);
  for (const k of ['立即就醫', '119', '1922', '居家觀察', '門診', '發燒', '咳嗽', '腹瀉', '皮疹']) assert.ok(body.includes(k), k);
});

test('#201 問答引擎：「小孩發燒39度要去急診嗎」引用 child-fever-er FAQ', () => {
  const s = govern();
  s.searchIndex = buildSearchIndex(s);
  const r = engineFromSite(s).answer('小孩發燒39度要去急診嗎');
  assert.ok(!r.refused);
  assert.ok(r.sentences.some((x) => (x.cite ?? []).some((c) => String(c.id ?? c).startsWith('faq.child-fever-er'))), JSON.stringify(r.sentences.map((x) => x.text)));
});

// ───── 預算 ─────

test('問答資料預算 480 KB（由 460 調高，理由寫在 docs/content-governance-r98.md 與 docs/deploy.md）', () => {
  assert.equal(DEFAULT_ASK_DATA_KB, 480);
  const doc = fs.readFileSync(path.join(ROOT, 'docs/content-governance-r98.md'), 'utf8');
  assert.match(doc, /460/);
  assert.match(doc, /480/);
});
