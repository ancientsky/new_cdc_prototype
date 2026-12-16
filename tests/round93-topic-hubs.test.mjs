// 第九十三輪：舊站有、新站沒有對應頁的欄目（盤點 B 節）→ 十個專區；連結分組、現行官網標示、檔案格式標示、移轉清單對照
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { linkGroups, fileKindOf, isLegacyHref } from '../src/templates/public/topics.mjs';
import { ABOUT_TOPICS } from '../src/templates/public/about.mjs';
import { govern } from './helpers.mjs';

const site = govern('2026-12-15');
const SLUGS = ['major-policies', 'nhcc', 'fetp', 'hand-hygiene', 'preparedness', 'healthcare-infection-control', 'lab-biosafety', 'quarantine', 'foreign-health-management', 'travel-vaccines-medications'];
const topic = (s) => site.byId.get(`topic.${s}`);

test('十個專區都已發布、標「內容待權責單位確認」、舊網址取自現行官網實際網址（不是 {id} 佔位）', () => {
  for (const s of SLUGS) {
    const tp = topic(s);
    assert.ok(tp, s);
    assert.equal(tp.status, 'published');
    assert.equal(tp.verification.status, 'pending', `${s} 要標待確認`);
    assert.ok(tp.legacyUrls.every((u) => /^https:\/\/www\.cdc\.gov\.tw\/Category\/[A-Za-z]+\/[\w-]+$/.test(u)), s);
    assert.ok(tp.gov.annotations.some((a) => a.kind === 'unverified'), `${s} 頁首要有待確認警示`);
    assert.ok((tp.priority ?? 9) > 9, `${s} 不擠進首頁專區列（首頁只取 priority 前 6）`);
  }
});

test('站內連結與相關內容都指向存在的頁面或已發布內容', () => {
  for (const s of SLUGS) for (const id of topic(s).contentIds) assert.equal(site.byId.get(id)?.status, 'published', `${s} → ${id}`);
});

test('連結分組：保留第一次出現的順序；沒有分組回傳 null；同組必須相鄰（否則機讀版會出現重複標題）', () => {
  assert.equal(linkGroups([{ label: 'a', href: '/' }]), null);
  const g = linkGroups([{ label: 'a', href: '/', group: '乙' }, { label: 'b', href: '/', group: '甲' }, { label: 'c', href: '/', group: '乙' }]);
  assert.deepEqual(g.map((x) => [x.name, x.key, x.links.length]), [['乙', 'g1', 2], ['甲', 'g2', 1]]);
  for (const s of SLUGS) {
    const seq = topic(s).links.map((l) => l.group).filter(Boolean);
    const runs = seq.filter((x, i) => x !== seq[i - 1]);
    assert.equal(new Set(runs).size, runs.length, `${s} 同組連結要放在一起`);
  }
  const mp = linkGroups(topic('major-policies').links);
  assert.deepEqual(mp.map((x) => x.name), ['國家防疫一體', '施政計畫', '中長程個案計畫', '自行管制計畫評核']);
  assert.equal(mp.reduce((n, x) => n + x.links.length, 0), 41);
});

test('檔案格式與現行官網標示（WCAG 2.4.4 連結目的；搬遷過渡期讀者知道會離開新站）', () => {
  assert.equal(fileKindOf({ label: '計畫書.pdf', href: 'https://www.cdc.gov.tw/File/Get/x' }), 'PDF');
  assert.equal(fileKindOf({ label: '名冊', href: 'https://a.example/b.pdf?x=1' }), 'PDF');
  assert.equal(fileKindOf({ label: '一般頁面', href: '/travel/' }), null);
  assert.ok(isLegacyHref('https://www.cdc.gov.tw/Category/List/abc'));
  assert.ok(!isLegacyHref('https://www.gov.tw/'));
  assert.ok(!isLegacyHref('/topics/nhcc/'));
});

test('移轉清單：九個欄目對到專區、國際預防接種改用實際網址並標已移轉', () => {
  const list = site.migration.lists.find((l) => l.id === 'migration.topic-hubs');
  assert.ok(list);
  assert.equal(list.items.length, 9);
  for (const it of list.items) {
    assert.equal(it.status, 'migrated');
    assert.equal(it.verified, false);
    assert.ok(site.migration.byTarget.get(it.target)?.length, it.target);
  }
  const travel = JSON.parse(readFileSync('content/migration/travel.json', 'utf8')).items.find((i) => i.key === 'vaccines-medications');
  assert.equal(travel.status, 'migrated');
  assert.equal(travel.target, 'topic.travel-vaccines-medications');
  assert.match(travel.oldUrl, /ListPage\/YipvR33b32K-dsMI2eIrIg$/);
});

test('關於本署列出重大政策、NHCC、FETP；頁尾有「我的E政府」外部連結', () => {
  for (const id of ABOUT_TOPICS) assert.equal(site.byId.get(id)?.status, 'published', id);
  const layout = readFileSync('src/templates/layout.mjs', 'utf8');
  assert.match(layout, /https:\/\/www\.gov\.tw\/" rel="noopener">\$\{t\('footer\.egov'\)\}/);
});

test('分組樣式另檔載入，不加大 components.css', () => {
  const css = readFileSync('src/styles/topics.css', 'utf8');
  assert.match(css, /min-height:44px/, '膠囊與收合標題的點擊區至少 44px');
  assert.match(css, /prefers-reduced-motion/, '平滑捲動只在使用者沒關閉動畫時啟用');
});
