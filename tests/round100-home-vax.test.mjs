// 第一百輪（ChatGPT Dot 複審，ARCHITECTURE 101.3）：#218 疫情高峰首頁的主按鈕與當前疫情一致、#220 同季兩種流感疫苗不算兩個應打項目。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import * as home from '../src/templates/public/home.mjs';
import { statusFor, statusWithDone, groupResults, coveredGroups, seasonOf, doneToken, doneFromTokens, buildHash, parseHash, DONE_ELIGIBLE, RESULT_ORDER } from '../src/client/vaxschedule.js';
import { govern } from './helpers.mjs';

const site = govern();

/* ───────── #218 ───────── */
const banner = (id, over) => ({ id: `banner.${id}`, type: 'banner', status: 'published', startAt: '2026-01-01', endAt: '2027-12-31', priority: 5, headline: id, imageWide: '/img/banners/2026-flu-vaccine-wide.svg', ...over });
const FLU = banner('flu', { priority: 1, vaccines: ['vaccine.influenza'], cta: { label: '流感接種地點', url: '/vaccines/influenza/' } });
const DENGUE = banner('dengue', { priority: 2, diseases: ['disease.dengue'], imageWide: '/img/banners/2026-summer-dengue-wide.svg', cta: { label: '登革熱防治重點', url: '/diseases/dengue/' } });
const peakSite = (disease, banners) => {
  const items = site.situation.items.map((i) => ({ ...i, status: i.disease === disease ? 'peak' : i.status === 'peak' ? 'stable' : i.status, pinned: i.pinned || i.disease === disease }));
  return { ...site, situation: { ...site.situation, items }, collections: { ...site.collections, banners } };
};
const heroB = (s) => {
  const h = String(home.render(makeCtx(s, 'zh-TW', { path: '/', alternates: ['zh-TW', 'en'] })));
  const i = h.indexOf('<section class="c-hero c-hero--situational');
  assert.ok(i >= 0, '高峰時要有情境式 hero');
  return h.slice(i, h.indexOf('</section>', i));
};

test('#218 peakBanner：只取同一疾病的 Banner（diseases 或疫苗對應的疾病），不拿第一張湊數', () => {
  const s = peakSite('disease.dengue', [FLU, DENGUE]);
  assert.equal(home.peakBanner(s, 'disease.dengue')?.id, 'banner.dengue');
  assert.equal(home.peakBanner(s, 'disease.influenza')?.id, 'banner.flu', '流感 Banner 只標疫苗，靠疫苗主檔對回流感');
  assert.equal(home.peakBanner(s, 'disease.measles'), null);
});

test('#218 登革熱高峰、流感 Banner 排第一：主按鈕與底圖是登革熱的，不是流感接種', () => {
  const h = heroB(peakSite('disease.dengue', [FLU, DENGUE]));
  assert.match(h, /登革熱/);
  assert.match(h, /登革熱防治重點/);
  assert.match(h, /2026-summer-dengue-wide\.svg/);
  assert.doesNotMatch(h, /流感接種地點|2026-flu-vaccine-wide/);
});

test('#218 流感高峰：用流感 Banner；沒有相符 Banner（麻疹高峰）：不放底圖、次按鈕回到疾病頁或疾病列表', () => {
  assert.match(heroB(peakSite('disease.influenza', [DENGUE, FLU])), /流感接種地點/);
  const h = heroB(peakSite('disease.measles', [FLU, DENGUE]));
  assert.doesNotMatch(h, /c-hero__art|流感接種地點|登革熱防治重點/);
  assert.match(h, /data-peak-fallback/);
  assert.match(h, /href="\/new_cdc_prototype\/(diseases\/measles\/|diseases\/)"/);
  assert.doesNotMatch(h, /<script/, '純伺服器端輸出，沒有 JS 也一樣');
});

/* ───────── #220 ───────── */
const ITEMS = JSON.parse(fs.readFileSync('content/master/immunization-schedule.json', 'utf8'));
const byId = new Map(ITEMS.map((i) => [i.id, i]));
const reg = byId.get('sched.influenza-older');
const enh = byId.get('sched.influenza-older-enhanced');
const Y = (y) => y * 12;

test('#220 主檔：所有流感列同一個互斥群組；加強型標「依資格」並附官方公告', () => {
  const flu = ITEMS.filter((i) => i.vaccine === 'vaccine.influenza');
  assert.ok(flu.length >= 7);
  assert.ok(flu.every((i) => i.exclusiveGroup === 'influenza-season'));
  assert.equal(enh.eligibility, 'official');
  assert.match(enh.source.url, /^https:\/\/www\.cdc\.gov\.tw\//);
  assert.ok(RESULT_ORDER.includes('official') && DONE_ELIGIBLE.includes('official'));
});

test('#220 加強型只說「依資格」，不說「現在可打」；1/5 前後、出生界線兩側（同月齡）都一樣，不做個人化資格斷言', () => {
  for (const m of [Y(65), Y(65) + 1, Y(80)]) assert.equal(statusFor(enh, m), 'official', String(m));
  assert.equal(statusFor(enh, Y(64)), 'none', '年齡不到下限仍照一般規則');
  assert.equal(statusFor(reg, Y(70)), 'due', '一般流感照舊現在可打');
});

test('#220 同季已勾任一列流感疫苗：其他流感列改成「本季已接種同類疫苗」，不再列為應打', () => {
  const m = Y(70);
  for (const doneId of ['sched.influenza-older', 'sched.influenza-older-enhanced']) {
    const done = new Set([doneId]);
    const cov = coveredGroups(ITEMS, m, done);
    assert.ok(cov.has('influenza-season'), doneId);
    const other = doneId === reg.id ? enh : reg;
    assert.equal(statusWithDone(other, m, done, cov), 'covered');
    const g = groupResults(ITEMS, m, done);
    assert.ok(!g.due.some((i) => i.vaccine === 'vaccine.influenza'), '「現在可打」不再出現流感');
    assert.ok(!g.official.some((i) => i.vaccine === 'vaccine.influenza'));
    assert.ok(g.done.some((i) => i.id === other.id), '併入「已接種」組顯示');
  }
  // 只輸入年齡、沒勾任何流感：一般型現在可打、加強型依資格，兩列都在但不是兩個「現在可打」
  const g0 = groupResults(ITEMS, m, new Set());
  // 55 歲以上原住民那列（符合條件公費）另列在「符合條件」小標下；一般公費的流感「現在可打」只有一列
  assert.equal(g0.due.filter((i) => i.vaccine === 'vaccine.influenza' && i.funded === 'public').length, 1);
  assert.deepEqual(g0.official.map((i) => i.id), [enh.id]);
});

test('#220 下一季不承接前季勾選：每年一劑的勾選帶季別，季別不符或舊網址沒有季別就丟掉', () => {
  assert.equal(seasonOf(reg), 2026);
  assert.equal(seasonOf(enh), 2026, '2027-01-05 開打的加強型仍屬 2026 季');
  assert.equal(seasonOf(byId.get('sched.hepatitis-b-1')), null);
  assert.equal(doneToken(reg), 'sched.influenza-older.s2026');
  const h = buildHash({ months: Y(70), done: new Set([reg.id, 'sched.hepatitis-b-1']) }, byId);
  assert.equal(h, '#age=70&done=hepatitis-b-1,influenza-older.s2026');
  assert.deepEqual([...doneFromTokens(parseHash(h).done, byId)].sort(), ['sched.hepatitis-b-1', 'sched.influenza-older']);
  assert.deepEqual([...doneFromTokens(parseHash('#done=influenza-older.s2025').done, byId)], [], '上一季的勾選不承接');
  assert.deepEqual([...doneFromTokens(parseHash('#done=influenza-older').done, byId)], [], '舊網址沒有季別：不猜是哪一季');
  assert.doesNotMatch(h, /\d{4}-\d{2}-\d{2}/, '網址不帶生日（只有歲數與勾選）');
});
