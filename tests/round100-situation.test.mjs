// 第一百輪（ChatGPT Dot 複審，ARCHITECTURE 101.3）：疫情態勢的三件事
//   #219 數據來源與分級判讀／核定分開標示（不誤掛疫情中心的名）
//   #221 同日更正：RSS 每次核准發行一個穩定版本 id（guid）與含時區時間
//   #230 趨勢圖保留缺報週（W47、W49 不相鄰），文字寫「未公布」不是 0
// 另含：答案頁資料瘦身（v1/answer/services.json 只留引擎用到的欄位）與 data.js 的對應。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Ajv2020Module from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import { makeCtx } from '../scripts/lib/pages.mjs';
import { buildFeeds } from '../scripts/lib/emit-seo.mjs';
import { sitClassification, sitVersion, sitReleases, classificationText } from '../scripts/lib/situation-provenance.mjs';
import { SERVICE_ANSWER_FIELDS } from '../scripts/lib/emit-api.mjs';
import { barChartSvg, lineChartSvg, sparklineSvg } from '../src/client/charts.js';
import { statusTag, sitCard } from '../src/templates/public/_partials.mjs';
import * as home from '../src/templates/public/home.mjs';
import * as situation from '../src/templates/public/situation.mjs';
import { govern } from './helpers.mjs';

const site = govern();
const withSit = (sit) => ({ ...site, situation: { ...site.situation, ...sit } });
const ctx = (s = site, lang = 'zh-TW', path = '/') => makeCtx(s, lang, { path, alternates: ['zh-TW', 'en'] });
const APPROVED = { classification: { status: 'approved', approvedBy: '疫情中心狀態發布負責人', approvedAt: '2026-12-15' } };

/* ───────── #219 ───────── */
test('#219 分級核定：approved 必須同時有核定者與日期，缺一就當成未核定；沒有 classification 的舊檔也是未核定', () => {
  assert.equal(sitClassification(site.situation).status, 'prototype', '現行資料是原型判讀');
  assert.equal(sitClassification({}).approved, false);
  assert.equal(sitClassification({ classification: { status: 'approved', approvedBy: 'x' } }).approved, false);
  assert.equal(sitClassification({ approvedBy: '疫情中心狀態發布負責人' }).approved, false, '頂層 approvedBy 不算核定');
  const c = sitClassification(APPROVED);
  assert.deepEqual([c.approved, c.approvedBy, c.approvedAt], [true, '疫情中心狀態發布負責人', '2026-12-15']);
  assert.match(classificationText(site.situation), /未經疫情中心核定/);
  assert.match(classificationText(APPROVED), /^四級狀態由疫情中心核定（疫情中心狀態發布負責人，2026-12-15）/);
  // schema：approved 沒填核定者／日期會被擋
  const ajv = new Ajv2020Module.default({ allErrors: true, strict: false });
  addFormatsModule.default(ajv);
  const v = ajv.compile(JSON.parse(fs.readFileSync('schemas/situation.json', 'utf8')));
  const base = { ...site.situation, history: undefined };
  delete base.history; delete base.__file;
  assert.equal(v(base), true, JSON.stringify(v.errors));
  assert.equal(v({ ...base, classification: { status: 'approved' } }), false);
});

test('#219 首頁、疫情頁、狀態浮層、RSS 用同一個判斷：未核定不寫「疫情中心人工發布」，核定後才顯示核定者', () => {
  const proto = { home: String(home.render(ctx())), sit: String(situation.render(ctx(site, 'zh-TW', '/situation/'))), tag: String(statusTag(ctx(), site.situation.items[0])), rss: buildFeeds(site)['feeds/situation.xml'] };
  assert.match(proto.home, /分級為原型判讀、未經疫情中心核定/);
  assert.doesNotMatch(proto.home, /狀態由疫情中心依監測門檻發布/);
  assert.match(proto.sit, /<dl class="c-deflist c-deflist--row c-sitprov" data-classification="prototype">\s*<div><dt>數據來源<\/dt><dd>疾管署新聞稿/);
  assert.doesNotMatch(proto.sit, /疫情狀態由疫情中心依監測門檻人工發布/, '頁首導言也不掛名');
  assert.doesNotMatch(proto.sit, /疫情中心狀態發布負責人/, '未核定時不掛核定者');
  assert.match(proto.tag, /分級判讀<\/b> 原型依新聞稿用語判讀，未經疫情中心核定/);
  assert.doesNotMatch(proto.tag, /狀態由疫情中心人工發布/);
  assert.match(proto.rss, /<description>【四級狀態為原型團隊（OASIS）依官方數據與新聞稿用語判讀，未經疫情中心核定】/);
  const ok = withSit(APPROVED);
  assert.match(String(home.render(ctx(ok))), /狀態由疫情中心依監測門檻發布/);
  assert.match(String(situation.render(ctx(ok, 'zh-TW', '/situation/'))), /疫情中心核定（疫情中心狀態發布負責人，2026-12-15）/);
  assert.match(String(statusTag(ctx(ok), ok.situation.items[0])), /狀態由疫情中心人工發布/);
  assert.match(String(situation.render(ctx(site, 'en', '/situation/'))), /not approved by the Epidemic Intelligence Center/);
});

/* ───────── #221 ───────── */
const R1 = { ...site.situation, publishedAt: '2026-12-15', issuedAt: '2026-12-15T10:00:00+08:00', history: [] };
const R2 = { ...R1, revision: 2, issuedAt: '2026-12-15T17:30:00+08:00', supersedes: 'situation.2026-12-15', correction: '流感週數字更正', history: [R1, ...(site.situation.history ?? [])] };

test('#221 版本 id：第 1 版沿用舊 guid（已發出的不重複通知），同日第 2 版是 .r2；發行時間帶時區', () => {
  assert.equal(sitVersion(R1).id, 'situation.2026-12-15');
  assert.equal(sitVersion({ publishedAt: '2026-12-14' }).id, 'situation.2026-12-14', '舊檔沒有 revision 也一樣');
  assert.equal(sitVersion(R2).id, 'situation.2026-12-15.r2');
  assert.equal(sitVersion({ publishedAt: '2026-12-14' }).issuedAt, '2026-12-14T00:00:00+08:00');
  const rel = sitReleases(R2).map((x) => x.v.id);
  assert.deepEqual(rel.slice(0, 2), ['situation.2026-12-15.r2', 'situation.2026-12-15'], '同日兩版都保留、新版在前');
  assert.equal(new Set(rel).size, rel.length);
});

test('#221 同日兩次發行：RSS 兩則 guid 與 pubDate 都不同、更正版寫明取代關係；重建同一版輸出完全相同', () => {
  const s2 = withSit(R2);
  const xml = buildFeeds(s2)['feeds/situation.xml'];
  const items = [...xml.matchAll(/<item>[\s\S]*?<\/item>/g)].map((m) => m[0]);
  const g = items.map((x) => x.match(/<guid[^>]*>([^<]+)</)[1]);
  assert.deepEqual(g.slice(0, 2), ['situation.2026-12-15.r2', 'situation.2026-12-15']);
  const d = items.slice(0, 2).map((x) => x.match(/<pubDate>([^<]+)</)[1]);
  assert.deepEqual(d, ['Tue, 15 Dec 2026 09:30:00 GMT', 'Tue, 15 Dec 2026 02:00:00 GMT']);
  assert.match(items[0], /<title>疫情態勢更正（2026-12-15 第 2 版，資料截至/);
  assert.match(items[0], /本版取代 situation\.2026-12-15；更正內容：流感週數字更正。/);
  assert.match(items[0], /<category>correction<\/category>/);
  assert.equal(buildFeeds(withSit(R2))['feeds/situation.xml'], xml, '重建不產生新的 guid 或時間');
  // 疫情頁的歷次發布也分得出兩版
  const h = String(situation.render(ctx(s2, 'zh-TW', '/situation/')));
  assert.match(h, /<li id="situation\.2026-12-15\.r2"><time datetime="2026-12-15T17:30:00\+08:00">/);
  assert.match(h, /第 2 版（更正）/);
});

/* ───────── #230 ───────── */
test('#230 圖表保留缺報週：W48 有位置、標「未公布」，W47 與 W49 不相鄰；折線與迷你線在缺值處斷開', () => {
  const labels = ['W46', 'W47', 'W48', 'W49'];
  const bar = barChartSvg([10, 12, null, 9], { labels, title: 't' });
  assert.match(bar, /aria-label="t：W46: 10；W47: 12；W48: 未公布；W49: 9"/);
  assert.equal((bar.match(/<rect /g) ?? []).length, 3, '缺值不畫長條（不是 0 高度的長條）');
  assert.match(bar, /<g class="c-chart__gap">/);
  const x = (svg, re) => [...svg.matchAll(re)].map((m) => Number(m[1]));
  const bx = x(bar, /<rect x="([\d.]+)"/g);
  assert.ok(bx[2] - bx[1] > (bx[1] - bx[0]) * 1.9, 'W47→W49 的間距是 W46→W47 的兩倍');
  assert.equal((lineChartSvg([1, 2, null, 4, 5], { labels: ['a', 'b', 'c', 'd', 'e'] }).match(/<polyline/g) ?? []).length, 2);
  const sp = sparklineSvg([1, 2, null, 4], {});
  assert.match(sp, /aria-label="近 4 期趨勢：1、2、未公布、4"/);
  assert.equal((sp.match(/<polyline/g) ?? []).length, 1, '斷開後只剩一點的段落畫成圓點');
  assert.match(barChartSvg([1, null], { labels: ['W1', 'W2'], missing: 'not published' }), /W2: not published/);
  // 無缺週序列：輸出與以前一樣是連續的長條
  assert.equal((barChartSvg([1, 2, 3], { labels: ['W1', 'W2', 'W3'] }).match(/<rect /g) ?? []).length, 3);
});

test('#230 資料：週標籤連續（缺報週以 null 補位）、weekly 與標籤等長；疫情頁與首頁趨勢卡都寫「未公布」', () => {
  for (const it of [site.situation, ...(site.situation.history ?? [])].flatMap((s) => s.items ?? [])) {
    if (!it.weekly) continue;
    assert.equal(it.weekly.length, (it.weeklyLabels ?? it.weekly).length, it.disease);
    const w = (it.weeklyLabels ?? []).map((l) => /^W(\d+)$/.exec(l)?.[1]).filter(Boolean).map(Number);
    for (let i = 1; i < w.length; i++) if (w[i] > w[i - 1]) assert.equal(w[i] - w[i - 1], 1, `${it.disease} ${w[i - 1]}→${w[i]} 跳週，缺報週請補 null`);
  }
  const flu = site.situation.items.find((i) => i.disease === 'disease.influenza');
  assert.equal(flu.weekly[flu.weeklyLabels.indexOf('W48')], null);
  const h = String(situation.render(ctx(site, 'zh-TW', '/situation/')));
  assert.match(h, /W47: 88986；W48: 未公布；W49: 88122/);
  assert.match(String(situation.render(ctx(site, 'en', '/situation/'))), /W48: not published/);
  assert.match(String(sitCard(ctx(), { ...flu, cardStyle: 'chart' })), /W47 88986、W48 未公布、W49 88122/);
});

/* ───────── 答案頁資料瘦身 ───────── */
test('v1/answer/services.json 只留答案引擎（data.js）讀的欄位；兩邊清單一致', () => {
  const src = fs.readFileSync('src/client/answer/data.js', 'utf8');
  const m = /services: \(services \?\? \[\]\)\.map\(\(x\) => \(\{([^}]+)\}\)\)/.exec(src);
  assert.ok(m, 'data.js 的 services 對應改了：請同步 emit-api.mjs 的 SERVICE_ANSWER_FIELDS');
  const keys = [...m[1].matchAll(/(\w+): x\./g)].map((x) => x[1]);
  assert.deepEqual([...keys].sort(), [...SERVICE_ANSWER_FIELDS].sort());
});
