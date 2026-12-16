// 第九十五輪：搬遷與移交文件——現行官網 55 項選單都有新站去處、欄位對照、個資處理、排程清單；文件不含金額與非公開資料
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../scripts/lib/load.mjs';

const doc = fs.readFileSync(path.join(ROOT, 'docs/migration-handover.md'), 'utf8');
const DIST = path.join(ROOT, 'dist');
const navRows = [...doc.matchAll(/^\| ([^|]+) \| (https:\/\/[^ |]+) \| ([^|]+) \|$/gm)].map((m) => ({ title: m[1].trim(), old: m[2], to: m[3].trim() }));

test('選單對照：55 項、舊網址都是現行官網實際網址（沒有 {id} 佔位）、每項都有新站去處', () => {
  assert.equal(navRows.length, 55);
  for (const r of navRows) {
    assert.match(r.old, /^https:\/\/(www\.cdc\.gov\.tw|vaxmap\.cdc\.gov\.tw)\//, r.title);
    assert.ok(!r.old.includes('{'), r.title);
    assert.ok(r.to && r.to !== '—', `${r.title} 要有去處`);
  }
  for (const k of ['重大政策', '衛生調查訓練班(FETP)', '國家衛生指揮中心(NHCC)', '手部衛生專區', '檢疫業務', '外國人健康管理']) assert.ok(navRows.some((r) => r.title === k), k);
});

test('選單對照的新站路徑在建置結果裡都存在（dist 不存在時略過）', { skip: !fs.existsSync(path.join(DIST, 'index.html')) }, () => {
  for (const r of navRows) {
    const m = /`(\/[^`#]*)(#[^`]*)?`/.exec(r.to);
    if (!m) continue; // 外部系統
    assert.ok(fs.existsSync(path.join(DIST, m[1], 'index.html')), `${r.title} → ${m[1]}`);
  }
});

test('欄位對照、個資處理、排程與移交四節都在；活動報名標銷毀；新站排程表的檔案都存在', () => {
  for (const h of ['## 2. 舊資料欄位 → 新站欄位（MIG-03）', '## 3. 個資：封存、移轉與銷毀（MIG-12～15）', '## 4. 排程清單（INT-15）', '## 5. 移交清單（骨架）']) assert.ok(doc.includes(h), h);
  for (const f of ['上架時間', '下架時間', '點閱數', '焦點排序', '維護狀態', '對象', '疾病分類']) assert.ok(doc.includes(`| ${f}`), f);
  assert.match(doc, /活動報名資料（MIG-14） \| \*\*銷毀\*\*/);
  for (const wf of [...doc.matchAll(/`(\.github\/workflows\/[\w-]+\.yml)`/g)].map((m) => m[1])) assert.ok(fs.existsSync(path.join(ROOT, wf)), wf);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  for (const s of [...doc.matchAll(/`npm run ([\w:-]+)`/g)].map((m) => m[1])) assert.ok(pkg.scripts[s], s);
});

test('公開文件規則：不寫金額、人月；導覽文件不再自稱推斷', () => {
  assert.doesNotMatch(doc, /新臺幣|萬元|人月|\d+\s*元/);
  const nav = fs.readFileSync(path.join(ROOT, 'docs/navigation.md'), 'utf8');
  assert.match(nav, /2026-12-16 實際讀取/);
  assert.doesNotMatch(nav, /\*\*現行官網（推斷/);
});
