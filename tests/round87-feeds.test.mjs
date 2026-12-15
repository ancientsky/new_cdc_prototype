// 第八十七輪：每個疾病一個 RSS、英文 RSS、澄清專區（衛福部轉載格式）、舊站 RSS 網址 301（規格 FE-32、FE-33）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildExtraFeeds, diseaseFeedRows, clarificationRows, LEGACY_RSS, CLARIFICATION_FEED_LIMIT } from '../scripts/lib/feeds-extra.mjs';
import { feedCatalog, parseRss } from '../scripts/lib/feed-catalog.mjs';
import { TOPIC_IDS } from '../src/client/subscribe-rules.js';
import { buildRedirects, serverRedirects } from '../scripts/lib/emit-api.mjs';
import { publicView } from '../scripts/lib/lanes.mjs';
import { govern } from './helpers.mjs';

const site = govern('2026-12-15');
const feeds = buildExtraFeeds(site);

test('每個有內容的疾病都有頻道；登革熱頻道收疾病頁、新聞與通函，最新在前', () => {
  const rows = diseaseFeedRows(site);
  assert.ok(rows.length >= 16, `至少涵蓋 16 個疾病頁（實際 ${rows.length}）`);
  for (const r of rows) assert.ok(feeds[`feeds/diseases/${r.master.slug}.xml`], r.master.slug);
  const dengue = parseRss(feeds['feeds/diseases/dengue.xml']);
  assert.match(dengue.title, /登革熱/);
  assert.ok(parseRss(feeds['feeds/diseases.xml']).items.some((i) => i.link.endsWith('/diseases/dengue/')), '疾病頁在傳染病介紹頻道');
  assert.ok(dengue.items.some((i) => i.categories.includes('致醫界通函')), '通函有 category');
  for (let i = 1; i < dengue.items.length; i++) assert.ok(dengue.items[i - 1].date >= dengue.items[i].date);
  assert.ok(dengue.items.length <= 30);
});

test('英文頻道只收有英文版的內容，機器翻譯有標示；連結指英文頁', () => {
  const en = parseRss(feeds['feeds/en/news.xml']);
  assert.ok(en.items.length > 0);
  assert.ok(en.items.every((i) => /\/en\//.test(i.link)), '英文頁網址');
  assert.ok(en.items.every((i) => !/[一-鿿]{4,}/.test(i.title)), '標題是英文');
  assert.match(feeds['feeds/en/news.xml'], /<language>en<\/language>/);
  assert.ok(en.items.some((i) => i.categories.includes('Machine translation')));
  assert.ok(parseRss(feeds['feeds/en/diseases.xml']).items.length > 0);
});

test('澄清專區：最新 20 則、description 是 CDATA 包的 HTML、link 指到各則頁面而不是首頁', () => {
  const xml = feeds['feeds/clarifications.xml'];
  const rows = clarificationRows(site);
  assert.ok(rows.length > 0 && rows.length <= CLARIFICATION_FEED_LIMIT);
  assert.match(xml, /<generator>/);
  assert.match(xml, /<description><!\[CDATA\[<p>/);
  const links = [...xml.matchAll(/<item>[\s\S]*?<link>([^<]+)<\/link>/g)].map((m) => m[1]);
  assert.equal(links.length, rows.length);
  assert.ok(links.every((l) => /\/factcheck\/|\/news\//.test(l)));
});

test('Email 主題清單不變：新頻道不進 feedCatalog', () => {
  assert.deepEqual(feedCatalog(site).map((f) => f.id), TOPIC_IDS);
});

test('舊站 7 個 RSS 網址都 301 到新頻道（含 query string ?type=）', () => {
  const server = serverRedirects(buildRedirects(publicView(site)));
  for (const r of LEGACY_RSS) {
    const hit = server.entries.find((e) => e.from.toLowerCase() === r.oldUrl.replace('https://www.cdc.gov.tw', '').toLowerCase());
    assert.ok(hit, `${r.key} 有轉址`);
    assert.equal(hit.to, r.newPath);
  }
});
