// 第一百輪（ChatGPT Dot 複審 #242／#243／#244／#232）：外語頁退回段落的 lang、NHCC 轉址不繞回自己、
// 旅遊頁不內嵌整張世界地圖、外語首頁外籍人士卡先到在地語服務頁。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { makeCtx } from '../scripts/lib/pages.mjs';
import * as topics from '../src/templates/public/topics.mjs';
import * as travel from '../src/templates/public/travel.mjs';
import * as home from '../src/templates/public/home.mjs';
import { govern } from './helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const site = govern();
const topicHtml = (lang, tp) => String(topics.render(makeCtx(site, lang, { path: `/topics/${tp.slug}/` }), { item: tp }));

/* ───────── #242 ───────── */
test('#242 越南語來台指引：缺譯的段落（英文來源）在標題與段落標 lang="en"，有越南語譯文的段落不標', () => {
  const tp = site.byId.get('topic.visiting-taiwan');
  const missing = tp.blocks.filter((b) => !(tp.i18n?.vi?.blocks ?? []).some((x) => x.key === b.key));
  assert.ok(missing.length, '這個專區目前至少有一段沒有越南語（測試前提）');
  const h = topicHtml('vi', tp);
  for (const b of missing) {
    const sec = h.slice(h.indexOf(`id="s-${b.key}"`), h.indexOf('</section>', h.indexOf(`id="s-${b.key}"`)));
    assert.match(sec, /<h2[^>]*><span lang="en">/, `${b.key} 標題要標 lang="en"`);
    assert.match(sec, /<div class="c-prose" lang="en">/, `${b.key} 段落要標 lang="en"`);
  }
  const translated = tp.blocks.find((b) => !missing.includes(b));
  const sec = h.slice(h.indexOf(`id="s-${translated.key}"`), h.indexOf('</section>', h.indexOf(`id="s-${translated.key}"`)));
  assert.doesNotMatch(sec, /lang="en"/, '已有越南語譯文的段落不標');
});

test('#242 合成資料：越南語頁缺一欄（introMarkdown）退回英文來源 ⇒ 該段 lang="en"；id／th／tl 抽查同規則', () => {
  const tp = {
    ...site.byId.get('topic.visiting-taiwan'), id: 'topic.r100-synthetic', slug: 'r100-synthetic', links: [{ label: 'Source page', href: '/travel/' }], contentIds: [],
    i18n: { vi: { title: 'Tiêu đề', blocks: [] }, id: { title: 'Judul' }, th: {}, tl: { introMarkdown: 'Tagalog intro' } },
  };
  for (const lang of ['vi', 'id', 'th']) {
    const h = topicHtml(lang, tp);
    assert.match(h, /<div class="c-prose" lang="en">/, `${lang}：簡介退回英文`);
    assert.match(h, /<a href="[^"]*\/travel\/"[^>]*lang="en">Source page/, `${lang}：連結文字退回英文`);
  }
  assert.match(topicHtml('th', tp), /<h1 lang="en">/, 'th 沒有標題譯文 ⇒ h1 標 en');
  assert.match(topicHtml('vi', tp), /<h1>Tiêu đề<\/h1>/, 'vi 有標題譯文 ⇒ 不標');
  assert.doesNotMatch(topicHtml('tl', tp).split('c-cols__main')[1].split('</div>')[0], /lang="en"/, 'tl 有簡介譯文 ⇒ 簡介不標');
});

test('#242 sectionOf 回報每一欄的實際語言（給模板與機讀版共用）', () => {
  const tp = { sourceLang: 'en', blocks: [{ key: 'a', heading: 'H', markdown: 'M' }], i18n: { vi: { blocks: [{ key: 'a', heading: 'Tiêu đề' }] } } };
  const s = topics.sectionOf({ lang: 'vi' }, tp, tp.blocks[0]);
  assert.equal(s.headingLang, 'vi');
  assert.equal(s.markdownLang, 'en', '只有標題有譯文，段落仍是英文');
});

/* ───────── #243 ───────── */
const norm = (u) => String(u ?? '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/#.*$/, '').replace(/\/$/, '').toLowerCase();
test('#243 CI：移轉清單要轉址的舊網址，不可出現在轉址目標自己的內容裡（否則點「看資源」會繞回同一頁）', () => {
  const loops = [];
  for (const list of site.migration.lists) {
    for (const it of list.items ?? []) {
      if (!it.oldUrl || !it.target || !['migrated', 'merged'].includes(it.status)) continue;
      const target = site.byId.get(it.target);
      if (!target) continue;
      const urls = JSON.stringify({ links: target.links, blocks: target.blocks, introMarkdown: target.introMarkdown, bodyMarkdown: target.bodyMarkdown }).match(/https?:\/\/[^\s"')\]]+/g) ?? [];
      if (urls.some((u) => norm(u) === norm(it.oldUrl))) loops.push(`${list.id}#${it.key} → ${it.target}`);
    }
  }
  assert.deepEqual(loops, []);
});

test('#243 NHCC：架構圖與照片各有獨立網址（圖檔路徑，不是將被轉址的介紹頁）、標圖檔格式、待權責單位驗收', () => {
  const tp = site.byId.get('topic.nhcc');
  const old = 'https://www.cdc.gov.tw/Category/MPage/6CJ7RCriP1wF4BmtgAhKuA';
  const imgs = tp.links.filter((l) => /\/Uploads\/[\w-]+\.jpg$/.test(l.href));
  assert.ok(imgs.length >= 2, '至少架構圖＋空間圖');
  assert.ok(imgs.some((l) => /架構/.test(l.label)), '有運作架構圖');
  assert.equal(new Set(imgs.map((l) => l.href)).size, imgs.length, '每張圖各自的網址');
  assert.ok(!tp.links.some((l) => norm(l.href) === norm(old)));
  assert.equal(topics.fileKindOf(imgs[0]), 'JPG');
  assert.ok(tp.verification.pendingItems.some((x) => /架構圖與照片/.test(x)));
  const h = topicHtml('zh-TW', tp);
  assert.match(h, /運作架構圖[^<]*<span class="sr-only">（JPG）<\/span>/);
});

/* ───────── #244 ───────── */
test('#244 /travel/ 不內嵌世界地圖：改連 /travel/map/（普通連結、標大小），導覽錨點 tv-mp-h 保留；查詢與等級表仍是伺服器輸出', () => {
  for (const lang of ['zh-TW', 'en', 'vi']) {
    const h = String(travel.render(makeCtx(site, lang, { path: '/travel/' }), {}));
    assert.doesNotMatch(h, /<svg[^>]*viewBox/, `${lang}：不含地圖 SVG`);
    assert.match(h, /id="tv-mp-h"/);
    assert.match(h, /href="[^"]*\/travel\/map\/"/);
    assert.match(h, /SVG · ~\d+ KB/);
    assert.match(h, /id="tv-lookup"/);
    assert.match(h, /id="tv-tb-h"/);
  }
});

test('#244 /travel/map/ 有地圖、等級表（地圖的文字替代）與回查詢的連結；每個語言都有這一頁', () => {
  const h = String(travel.render(makeCtx(site, 'zh-TW', { path: '/travel/map/' }), { map: true }));
  assert.match(h, /<svg[^>]*viewBox/);
  assert.match(h, /id="tv-tb-h"/);
  assert.match(h, /\/travel\/#tv-lookup/);
  assert.ok(travel.pages(site).some((p) => p.path === '/travel/map/' && p.lang === '*'));
  const m = travel.meta(makeCtx(site, 'zh-TW', { path: '/travel/map/' }), { map: true });
  assert.match(m.title, /世界地圖/);
});

test('#244 位元組：/travel/ 的 HTML 主體（gzip）比加上地圖的版本少至少 25%', () => {
  const ctx = makeCtx(site, 'zh-TW', { path: '/travel/' });
  const lite = String(travel.render(ctx, {}));
  const map = String(travel.render(makeCtx(site, 'zh-TW', { path: '/travel/map/' }), { map: true }));
  const svg = map.slice(map.indexOf('<svg'), map.lastIndexOf('</svg>') + 6);
  const gz = (s) => zlib.gzipSync(s, { level: 6 }).length;
  assert.ok(svg.length > 50_000, '地圖本身很大（測試前提）');
  assert.ok(gz(lite) < gz(lite + svg) * 0.75, `lite ${gz(lite)} vs with-map ${gz(lite + svg)}`);
});

/* ───────── #232 ───────── */
test('#232 vi／id／th／tl 首頁「給外籍勞工與居民」：主要入口是新住民／移工專區（在地語頁），智慧查詢是次要入口', () => {
  const tp = site.byId.get('topic.new-residents-migrant-health');
  for (const lang of ['vi', 'id', 'th', 'tl']) {
    const h = String(home.render(makeCtx(site, lang, { path: '/' })));
    const card = h.slice(h.indexOf('c-task--foreign'), h.indexOf('</div>', h.indexOf('c-task--foreign')));
    const links = [...card.matchAll(/<a class="c-task__half" href="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(links.length, 2, `${lang}：兩個入口`);
    assert.match(links[0], new RegExp(`/${lang}/topics/new-residents-migrant-health/$`), `${lang}：第一個是在地語專區`);
    assert.match(links[1], /\/ask\/\?q=/, `${lang}：第二個才是智慧查詢`);
    assert.ok(tp.languages[lang]?.status && tp.languages[lang].status !== 'none', `${lang} 有版本（否則應連英文並標 English）`);
  }
});

test('#232 專區沒有該語言版本時連英文版並明寫 (English)、hreflang="en"', () => {
  const tp0 = site.byId.get('topic.new-residents-migrant-health');
  const tp = { ...tp0, languages: { ...tp0.languages, tl: { status: 'none' } }, i18n: { ...tp0.i18n, tl: undefined } };
  const h = String(home.foreignCard(makeCtx(site, 'tl', { path: '/' }), tp));
  assert.match(h, /href="[^"]*\/en\/topics\/new-residents-migrant-health\/" hreflang="en"/);
  assert.match(h, /<span lang="en">\(English\)<\/span>/);
});

test('#232 原始碼：外語首頁外籍卡不再整張連到預填智慧查詢', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/templates/public/home.mjs'), 'utf8');
  assert.match(src, /foreignCard\(ctx, migrantTopic\(site\)\)/);
});
