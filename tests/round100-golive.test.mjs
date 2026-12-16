// 第一百輪（ChatGPT Dot 複審，ARCHITECTURE 101.3）：#239 上線驗收加「疫情尖峰的精簡入口」與失效演練。
// 原型能驗的：驗收清單寫在 docs/deploy.md §42（情境、模擬方式、驗收、負責人待定），以及建置結果裡「沒有 JS 也看得到」的關鍵資訊。
// 負載數字、回復目標、負責人是機關決定，測試只確認文件沒有替機關填。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CACHE_RULES } from '../scripts/lib/emit-headers.mjs';

const doc = fs.readFileSync('docs/deploy.md', 'utf8');
const sec = doc.slice(doc.indexOf('## 42. 第一百輪：上線驗收'));

test('#239 docs/deploy.md §42：八個失效情境都有模擬方式、驗收與負責人欄（待定），只在 staging 演練', () => {
  assert.ok(sec.startsWith('## 42.'), '要有 §42');
  for (const k of ['來源逾時', '搜尋', '地圖', '智慧問答', 'CDN', '發布排隊', '解除高峰', '同日更正']) assert.ok(sec.includes(k), k);
  const rows = sec.slice(sec.indexOf('### 42.2'), sec.indexOf('### 42.3')).split('\n').filter((l) => /^\| \d+ \|/.test(l));
  assert.equal(rows.length, 8);
  for (const r of rows) assert.match(r, /待定/, '負責人由機關指派，原型不代填');
  assert.match(sec, /只在經授權的 staging 用合成流量做，不打公開站/);
  assert.match(sec, /不以拿掉無障礙功能換速度/);
  assert.doesNotMatch(sec.slice(sec.indexOf('### 42.3'), sec.indexOf('### 42.4')), /\d+\s*(秒|分鐘|小時|rps|RPS|%)/, '42.3 不替機關填數字');
});

test('#239 HTML 與 v1 資料不被長快取擋住（緊急發布、切換高峰要立刻看得到）', () => {
  const nc = CACHE_RULES.find((r) => r.id === 'no-cache');
  for (const p of ['/', '/**/*.html', '/v1/**']) assert.ok(nc.paths.includes(p), p);
});

test('#239 建置結果：精簡入口的關鍵資訊在 HTML 裡（不靠 JS）', () => {
  // CI 的 test job 不建置 dist；本機與預覽建置後照樣驗
  if (!fs.existsSync('dist/situation/index.html')) return;
  const read = (p) => fs.readFileSync(`dist/${p}`, 'utf8');
  const sit = read('situation/index.html');
  assert.match(sit, /c-sitprov/, '數據來源與分級判讀');
  assert.match(sit, /資料截至/);
  assert.match(read('report/index.html'), /id="nidrs-fallback"/);
  assert.match(read('contact/index.html'), /c-nonvoice[\s\S]*?0800-655955/);
  for (const p of ['index.html', 'en/index.html', 'vi/index.html']) assert.match(read(p), /c-sit-card/, `${p} 疫情卡`);
  const v1 = JSON.parse(read('v1/situation.json')).data;
  assert.match(v1.version.id, /^situation\.\d{4}-\d{2}-\d{2}(\.r\d+)?$/);
  assert.ok(['prototype', 'approved'].includes(v1.classification.status));
  const rss = read('feeds/situation.xml');
  assert.ok(rss.includes(`<guid isPermaLink="false">${v1.version.id}</guid>`), 'RSS guid 與 API 的版本 id 相同，節點比對用同一個值');
});
