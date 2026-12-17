// 第一百零四輪（docs/news-and-notices.md）：首頁最新消息頁籤、新聞稿／致醫界通函各自的 RSS、澄清不重複、舊站「其他訊息」分流。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import * as home from '../src/templates/public/home.mjs';
import * as news from '../src/templates/public/news.mjs';
import * as notices from '../src/templates/public/notices.mjs';
import { buildExtraFeeds, LEGACY_RSS, kindRows } from '../scripts/lib/feeds-extra.mjs';
import { buildFeeds } from '../scripts/lib/emit-seo.mjs';
import { parseRss } from '../scripts/lib/feed-catalog.mjs';
import { kindOf, dedupeClarifications, KIND_FEED } from '../src/client/news-kinds.js';
import { routeOtherNotice, NOTICE_ROUTES } from '../scripts/lib/notice-routes.mjs';
import { govern } from './helpers.mjs';

const site = govern();
const extra = buildExtraFeeds(site);
const feeds = buildFeeds(site);
const render = (mod, lang = 'zh-TW', path = '/') => String(mod.render(makeCtx(site, lang, { path, alternates: ['zh-TW', 'en'] })));
const legacyServices = JSON.parse(fs.readFileSync(new URL('../content/migration/legacy-services.json', import.meta.url), 'utf8'));

test('kindOf：通函（type letter 或 newsType letter）、新聞稿、兩種澄清、其他', () => {
  assert.equal(kindOf({ type: 'letter', newsType: 'letter' }), 'letter');
  assert.equal(kindOf({ type: 'news', newsType: 'letter' }), 'letter');
  assert.equal(kindOf({ type: 'news', newsType: 'press' }), 'press');
  assert.equal(kindOf({ type: 'news', newsType: 'clarification' }), 'clarification');
  assert.equal(kindOf({ type: 'clarification' }), 'clarification');
  assert.equal(kindOf({ type: 'news', newsType: 'other' }), 'other');
});

test('同一則澄清只留澄清專區那筆；沒有對應的新聞型澄清照常保留', () => {
  const items = [{ id: 'clar.a', type: 'clarification' }, { id: 'news.a', type: 'news', newsType: 'clarification', relatedClarification: 'clar.a' }, { id: 'news.b', type: 'news', newsType: 'clarification', relatedClarification: 'clar.zzz' }];
  assert.deepEqual(dedupeClarifications(items).map((i) => i.id), ['clar.a', 'news.b']);
});

test('舊站兩個 RSS 網址各自 301 到自己的頻道（不再都導到合併頻道）；搬遷登記與程式一致', () => {
  const to = Object.fromEntries(LEGACY_RSS.map((r) => [r.key, r.newPath]));
  assert.equal(to['rss-press'], KIND_FEED.press);
  assert.equal(to['rss-letters'], KIND_FEED.letter);
  assert.equal(to['rss-clarifications'], KIND_FEED.clarification);
  const rows = (legacyServices.items ?? legacyServices.services ?? legacyServices).filter?.((s) => /^rss-/.test(s.key)) ?? [];
  for (const r of LEGACY_RSS.filter((x) => x.key !== 'rss-index')) {
    const row = rows.find((s) => s.key === r.key);
    if (row) assert.equal(row.newPath, r.newPath, `${r.key} 在 legacy-services.json 的 newPath 要同步`);
  }
});

test('feeds/press.xml 只有新聞稿、feeds/letters.xml 只有通函：舊站形狀（generator、全文 description）、新到舊', () => {
  for (const [file, kind] of [['feeds/press.xml', 'press'], ['feeds/letters.xml', 'letter']]) {
    const xml = extra[file];
    assert.ok(xml, file);
    assert.match(xml, /<generator>/);
    assert.match(xml, /<description><!\[CDATA\[/);
    const ids = kindRows(site, kind).map((n) => n.id);
    const p = parseRss(xml);
    // 舊站形狀的 guid 帶 isPermaLink 屬性（parseRss 只讀本站 rss() 的 <guid>），這裡直接抓
    const guids = [...xml.matchAll(/<guid[^>]*>([^<]+)<\/guid>/g)].map((m) => m[1]);
    assert.ok(guids.length > 0 && guids.length <= 20, file);
    assert.deepEqual(guids, ids, `${file} 依序就是 ${kind} 類`);
    for (let i = 1; i < p.items.length; i++) assert.ok(p.items[i - 1].date >= p.items[i].date);
  }
  const letters = parseRss(extra['feeds/letters.xml']);
  assert.ok(letters.items.every((i) => /通函第\s*\d+\s*號/.test(i.title)), '通函標題帶號次，舊訂戶靠它辨識');
});

test('合併頻道 feeds/news.xml 不再混入其他訊息；category 第一個是類別', () => {
  const p = parseRss(feeds['feeds/news.xml']);
  assert.ok(p.items.length > 0);
  assert.ok(p.items.every((i) => ['press', 'letter', 'clarification'].includes(i.categories[0])), p.items.map((i) => i.categories[0]).join(','));
  const others = (site.collections.news ?? []).filter((n) => n.newsType === 'other').map((n) => n.id);
  assert.ok(others.length > 0, '示範資料有其他訊息');
  assert.ok(p.items.every((i) => !others.includes(i.guid)));
});

test('澄清專區頻道沒有同一件事兩筆', () => {
  const p = parseRss(extra['feeds/clarifications.xml']);
  const clarIds = new Set(p.items.map((i) => i.guid));
  for (const n of site.collections.news ?? []) if (n.relatedClarification && clarIds.has(n.relatedClarification)) assert.ok(!clarIds.has(n.id), `${n.id} 與 ${n.relatedClarification} 重複`);
});

test('首頁最新消息：全部／新聞稿／致醫界通函三個頁籤，各最多 6 則；全部頁籤不含澄清、每則都有類型標籤', () => {
  const h = render(home);
  const sec = h.slice(h.indexOf('<section class="c-news"'), h.indexOf('</section>', h.indexOf('<section class="c-news"')));
  for (const id of ['all', 'press', 'letter']) assert.match(sec, new RegExp(`id="ntab-${id}"`));
  assert.match(sec, /data-tabs-pro="ntab-letter"/, '專業版視角預設通函');
  assert.match(sec, /data-tabs-remember="home-news"/, '記住上次的頁籤');
  const panel = (id) => { const i = sec.indexOf(`id="npanel-${id}"`); return sec.slice(i, sec.indexOf('</div>', i)); };
  for (const id of ['all', 'press', 'letter']) assert.ok((panel(id).match(/<li>/g) ?? []).length <= home.HOME_NEWS_PER_TAB, id);
  const all = panel('all');
  assert.equal((all.match(/<li>/g) ?? []).length, (all.match(/class="c-pill/g) ?? []).length, '全部頁籤每則都有類型標籤');
  assert.ok(!/澄清：網傳/.test(all), '澄清只在右側澄清專區');
  assert.match(panel('press'), /href="[^"]*\/news\/\?type=press"/, '「看全部新聞稿」真的只看新聞稿');
  assert.match(panel('letter'), /href="[^"]*\/feeds\/letters\.xml"/, '通函頁籤附通函 RSS');
  assert.match(panel('letter'), /hidden/, '非預設頁籤在 HTML 就隱藏（不跳動）');
  assert.match(sec, /\/careers\/.*\/procurement\/.*\/notices\//s, '舊站首頁另外三個頁籤一列直達');
});

test('首頁右側澄清專區：同一件事只列一次，附全部澄清與 RSS', () => {
  const h = render(home);
  const i = h.indexOf('<section class="c-clar"');
  const clar = h.slice(i, h.indexOf('</section>', i));
  assert.match(clar, /\/news\/\?type=clarification/);
  assert.match(clar, /\/feeds\/clarifications\.xml/);
  const titles = [...clar.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);
  assert.ok(!titles.some((t) => /噴藥/.test(t)) || titles.filter((t) => /噴藥/.test(t)).length === 1);
});

test('首頁頁籤字串七語齊備（不靠英文備援）', () => {
  for (const lang of ['en', 'ja', 'tl', 'vi', 'id', 'th']) {
    const h = render(home, lang, `/${lang}/`);
    assert.ok(!/news\.home\./.test(h), `${lang} 沒有漏翻的字串鍵`);
  }
});

test('/news/：類型篩選同步網址 ?type=，每類有 RSS；澄清不重複計數', () => {
  const h = render(news, 'zh-TW', '/news/');
  assert.match(h, /data-filterbar="news-list" data-key="kind" data-param="type"/);
  for (const f of Object.values(KIND_FEED)) assert.ok(h.includes(f), f);
  const lis = [...h.matchAll(/<li data-kind="([a-z]+)"[^>]*data-year/g)].map((m) => m[1]);
  const clarCount = lis.filter((k) => k === 'clarification').length;
  assert.match(h, new RegExp(`data-v="clarification" aria-pressed="false">[^<]*\\(${clarCount}\\)`), '按鈕數字等於實際列出的澄清數');
});

/* ───────── 舊站「其他訊息」分流（2026-12-17 讀取的 184 則真實標題） ───────── */
const legacy = JSON.parse(fs.readFileSync(new URL('./fixtures/legacy-other-notices-2026-12-17.json', import.meta.url), 'utf8')).items;

test('184 則舊站其他訊息：至少八成五分流到讀者會去找的地方，分不出來的不超過 2%', () => {
  assert.equal(legacy.length, 184);
  const routes = legacy.map((i) => routeOtherNotice(i.title));
  const moved = routes.filter((r) => !r.stay).length;
  const unknown = routes.filter((r) => r.id === 'other').length;
  assert.ok(moved / legacy.length >= 0.85, `分流 ${moved}/${legacy.length}`);
  assert.ok(unknown / legacy.length <= 0.02, `分不出來 ${unknown}`);
});

test('分流規則抽查：徵才結果→徵才、年度手冊→文件庫、民調→留在公告、績優名單不被當成系統公告', () => {
  const r = (t) => routeOtherNotice(t).id;
  assert.equal(r('公告本署檢疫組約用人員徵才案(徵才案號：0507)初審合格名單及甄試事宜。'), 'recruit');
  assert.equal(r('衛生福利部疾病管制署116年度補助地方衛生局辦理傳染病防治計畫作業手冊(115年11月修訂版)'), 'manual');
  assert.equal(r('115年地方衛生機關防疫業務考評作業手冊-1151101修正'), 'manual');
  assert.equal(r('公告智慧防疫資料分析平臺需求規格廠商意見徵求作業說明'), 'procurement');
  assert.equal(r('疾病管制署「實驗室傳染病自動通報系統」108年申請作業說明'), 'grant');
  assert.equal(r('【防蚊大作戰 蚊子別來亂】線上衛教遊戲活動上線公告'), 'campaign');
  assert.equal(r('公告本署於108/11/16至11/22進行108年愛滋防治政策民意調查'), 'survey');
  assert.equal(r('108年「實驗室傳染病自動通報系統」資料品質獎勵作業績優醫院名單'), 'result');
  assert.equal(r('系統維護公告'), 'service');
});

test('每條分流規則的去處都是新網站真的有的頁面', () => {
  const paths = new Set(['/careers/', '/documents/', '/procurement/', '/apply/', '/pro/', '/campaigns/', '/publications/', '/notices/']);
  for (const x of NOTICE_ROUTES) assert.ok(paths.has(x.path), `${x.id} → ${x.path}`);
});

test('/notices/ 列出舊站其他訊息的去處（不列留在本頁的）', () => {
  const h = render(notices, 'zh-TW', '/notices/');
  assert.match(h, /id="notices-moved-h"/);
  for (const x of NOTICE_ROUTES.filter((r) => !r.stay)) assert.ok(h.includes(`href="${x.path}"`) || h.includes(x.path), x.id);
});
