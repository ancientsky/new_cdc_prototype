// 第一百輪（#215）：外國人健檢試算——換身分別或改日期後，舊結果、分享網址與行事曆檔不能還留著。
// 說明：docs/foreign-worker-health-check.md §4；ARCHITECTURE.md 101.2。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fhcKeepDate, fhcFresh, fhcShareUrl, fhcSchedule, fhcIcs, parseDate, FHC_CATEGORIES } from '../src/client/fhc-rules.js';

const TODAY = '2026-12-15';
const icsOf = (shown, href) => fhcIcs(shown.base, fhcSchedule(shown.base, TODAY), { url: fhcShareUrl(href, shown) });

test('#215 換身分別：起計日定義不同（聘僱許可生效日 ↔ 入國日）就清掉日期；境內聘僱不算日期', () => {
  assert.equal(FHC_CATEGORIES['second-class'].base, 'permit');
  assert.equal(FHC_CATEGORIES['skilled-abroad'].base, 'entry');
  assert.equal(fhcKeepDate('second-class', 'skilled-abroad'), false, '聘僱許可生效日不能拿去當入國日');
  assert.equal(fhcKeepDate('skilled-abroad', 'second-class'), false);
  assert.equal(fhcKeepDate('second-class', 'second-class'), true);
  assert.equal(fhcKeepDate('skilled-domestic', 'second-class'), false);
  assert.equal(fhcKeepDate('second-class', 'skilled-domestic'), false);
});

test('#215 結果是否仍對應目前輸入：換身分別、改日期（未重新計算）、日期打一半都算作廢', () => {
  const shown = { cat: 'second-class', base: '2025-06-20' };
  assert.equal(fhcFresh(shown, 'second-class', '2025/06/20'), true, '同一天不同寫法仍有效');
  assert.equal(fhcFresh(shown, 'skilled-abroad', '2025-06-20'), false, '換身分別');
  assert.equal(fhcFresh(shown, 'second-class', '2025-06-21'), false, '改日期但還沒按計算');
  assert.equal(fhcFresh(shown, 'second-class', '2025-06-'), false, '打到一半');
  assert.equal(fhcFresh(shown, 'skilled-domestic', '2025-06-20'), false, '境內聘僱只顯示說明');
  assert.equal(fhcFresh(null, 'second-class', '2025-06-20'), false);
});

test('#215 驗收情境：第二類外國人 → 國外引進外國技術人力，兩個日期；第二次的畫面、分享網址、ICS 一致；舊書籤可重建', () => {
  const href0 = 'https://example.test/foreign-workers/health-check/?utm=x#tool';
  // 第一次：第二類外國人，聘僱許可生效日 2025-06-20
  const first = { cat: 'second-class', base: '2025-06-20' };
  const url1 = fhcShareUrl(href0, first);
  assert.match(url1, /cat=second-class/);
  assert.match(url1, /d=2025-06-20/);
  // 換身分別 ⇒ 日期清空、結果作廢、網址拿掉 cat／d（其他參數與 #hash 留著）
  assert.equal(fhcKeepDate(first.cat, 'skilled-abroad'), false);
  const cleared = fhcShareUrl(url1, null);
  assert.equal(cleared, href0, '作廢後回到原本的網址，沒有舊日期');
  // 第二次：國外引進，入國日 2025-01-01
  const second = { cat: 'skilled-abroad', base: parseDate('2025/01/01') };
  const url2 = fhcShareUrl(cleared, second);
  const rows = fhcSchedule(second.base, TODAY);
  const ics = icsOf(second, cleared);
  assert.match(ics, new RegExp(`DTSTART;VALUE=DATE:${rows[0].start.replace(/-/g, '')}`), 'ICS 用第二次的日期');
  assert.doesNotMatch(ics, /20251220|2025-06-20/, 'ICS 沒有第一次的日期');
  const unfolded = ics.replace(/\r\n /g, '');
  assert.ok(unfolded.includes(url2), 'ICS 裡的連結就是第二次的分享網址');
  // 舊書籤（第一次的網址）進來：仍能重建第一次的結果
  const q = new URL(url1).searchParams;
  assert.deepEqual(fhcSchedule(parseDate(q.get('d')), TODAY), fhcSchedule(first.base, TODAY));
  assert.ok(FHC_CATEGORIES[q.get('cat')].periodic);
});

test('#215 前端：換身分別、改日期都會作廢；列印、行事曆只在結果仍有效時才動作；ICS 不用 location.href', () => {
  const src = fs.readFileSync('src/client/fhc.js', 'utf8');
  assert.match(src, /input\.addEventListener\('input', \(\) => \{ if \(!fhcFresh\(/);
  assert.match(src, /fhcKeepDate\(lastCat, c\)/);
  assert.match(src, /data-fhc-print\]'\)\.addEventListener\('click', \(\) => \{ if \(fhcFresh\(/);
  assert.match(src, /!rows\.length \|\| !fhcFresh\(/);
  assert.doesNotMatch(src, /url: location\.href/);
});
