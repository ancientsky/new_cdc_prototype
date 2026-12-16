// 第一百輪（#217）：同一頁「同意 → 不同意 → 再同意」GA4 的同意狀態要跟著畫面走。以假的 dataLayer 驗推入佇列的順序。
// 說明：docs/online-apply.md §5.1；ARCHITECTURE.md 101.2。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyConsent, storedChoice } from '../src/client/consent.js';

function fakeEnv(href = 'https://example.test/ask/?q=%E7%99%BB%E9%9D%A9%E7%86%B1') {
  const scripts = [];
  const w = { location: { href } };
  const d = { referrer: '', createElement: () => ({}), head: { append: (s) => scripts.push(s) } };
  const log = () => (w.dataLayer ?? []).map((a) => [...a]).map(([k, x, y]) => (k === 'consent' ? `${x}:${y.analytics_storage}/${y.ad_storage}` : k));
  return { w, d, scripts, log };
}

test('#217 同意 → 不同意 → 再同意：每次都送 update；標籤只載入一次；廣告永遠 denied', () => {
  const e = fakeEnv();
  applyConsent('granted', 'G-TEST123', e);
  applyConsent('denied', 'G-TEST123', e);
  applyConsent('granted', 'G-TEST123', e);
  assert.deepEqual(e.log(), ['default:denied/denied', 'update:granted/denied', 'js', 'config', 'update:denied/denied', 'update:granted/denied']);
  assert.equal(e.scripts.length, 1, 'gtag.js 只載入一次');
  const cfg = e.w.dataLayer.find((a) => a[0] === 'config');
  assert.doesNotMatch(cfg[2].page_location, /[?&]q=/, '仍拿掉問句（#193）');
});

test('#217 第一次就拒絕：不載入標籤、不送任何東西；之後同意才載入', () => {
  const e = fakeEnv();
  applyConsent('denied', 'G-TEST123', e);
  assert.equal(e.w.dataLayer, undefined);
  assert.equal(e.scripts.length, 0);
  applyConsent('granted', 'G-TEST123', e);
  assert.deepEqual(e.log(), ['default:denied/denied', 'update:granted/denied', 'js', 'config']);
});

test('#217 重新載入與政策版本變更：依儲存的選擇決定；版本不同視為沒選（不載入）', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  storage.setItem('cdc.consent.analytics', JSON.stringify({ choice: 'granted', version: 'v1', at: 'x' }));
  assert.equal(storedChoice(storage, 'v1'), 'granted');
  assert.equal(storedChoice(storage, 'v2'), null, '政策改版要重新詢問');
  const e = fakeEnv();
  const c = storedChoice(storage, 'v2');
  if (c === 'granted') applyConsent(c, 'G-TEST123', e);
  assert.equal(e.scripts.length, 0);
  assert.equal(applyConsent('granted', '', e), undefined, '沒有 GA4 編號什麼都不做');
  assert.equal(e.scripts.length, 0);
});
