// 第八十三輪：嵌入的疫苗地圖與「我的縣市」雙向同步（vaxmap-next PR #17 的 postMessage；docs/map-integration.md §2.6）。
//   一、純函式：state 驗證（只認主檔縣市名或空字串）、iframe 網址是否帶 city、嵌入網址加 embed=1、收到 state 後的決策。
//   二、面板與載入：疫苗地圖 iframe 標 data-vx-sync、referrer 只送 origin、網址 hash 加 embed=1；county-boot 只在有疫苗地圖面板時載入。
//   三、端到端（需要 BASE_PATH='' 的 dist 與 Chromium，沒有就 skip）：在真實地圖網域上放「假疫苗地圖」，
//       驗證面板帶 embed=1、開面板推偏好、地圖內換縣市寫回偏好、本站換縣市送 set、別的來源的 state 不採用。
import './helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { distBasePath, distEnv } from './helpers.mjs';

globalThis.__cdcVxSyncNoAuto = true;
const { parseState, srcHasCity, decide, countyByName, MSG_SET, MSG_STATE } = await import('../src/client/vaxmap-sync.js');
const { vaxmapEmbedSrc } = await import('../src/client/vaxmap-embed.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIST = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/master/counties.json'), 'utf8')).counties;
const KHH = LIST.find((c) => c.code === '64000');

// ───────── 一、純函式 ─────────
test('parseState：只收 vaxmap:state、city 為主檔正式名稱或空字串；別名、數字、缺欄位都不收', () => {
  assert.equal(MSG_SET, 'vaxmap:set');
  assert.equal(MSG_STATE, 'vaxmap:state');
  assert.deepEqual(parseState({ type: 'vaxmap:state', city: '高雄市', dist: '', groups: ['flu'], products: [], today: false, stock: true, id: null }, LIST), { city: '高雄市' });
  assert.deepEqual(parseState({ type: 'vaxmap:state', city: '' }, LIST), { city: '' });
  for (const bad of [null, 'vaxmap:state', [], { type: 'vaxmap:set', city: '高雄市' }, { type: 'vaxmap:state', city: '台北市' }, { type: 'vaxmap:state', city: 64000 }, { type: 'vaxmap:state' }, { type: 'vaxmap:state', city: '火星市' }])
    assert.equal(parseState(bad, LIST), null, JSON.stringify(bad));
  assert.equal(countyByName('高雄市', LIST)?.code, '64000');
  assert.equal(countyByName('', LIST), null);
});

test('srcHasCity：hash 帶 city 才算', () => {
  assert.equal(srcHasCity('https://ancientsky.github.io/vaxmap-next/#g=flu&city=%E9%AB%98%E9%9B%84%E5%B8%82'), true);
  assert.equal(srcHasCity('https://ancientsky.github.io/vaxmap-next/#g=flu'), false);
  assert.equal(srcHasCity('https://ancientsky.github.io/vaxmap-next/'), false);
  assert.equal(srcHasCity('not a url'), false);
});

test('vaxmapEmbedSrc：hash 加 embed=1，保留原有參數；壞網址原樣回傳', () => {
  assert.equal(typeof vaxmapEmbedSrc, 'function');
  const u = new URL(vaxmapEmbedSrc('https://ancientsky.github.io/vaxmap-next/#g=flu&lang=en'));
  const p = new URLSearchParams(u.hash.slice(1));
  assert.equal(p.get('embed'), '1');
  assert.equal(p.get('g'), 'flu');
  assert.equal(p.get('lang'), 'en');
  assert.equal(new URLSearchParams(new URL(vaxmapEmbedSrc('https://ancientsky.github.io/vaxmap-next/')).hash.slice(1)).get('embed'), '1');
  assert.equal(vaxmapEmbedSrc('::bad'), '::bad');
});

test('decide：第一則推本站偏好（網址沒帶縣市時）；之後採用地圖的縣市；全部縣市不清偏好', () => {
  assert.deepEqual(decide({ city: '' }, { first: true, srcCity: false, pref: KHH }, LIST), { send: '高雄市' });
  assert.deepEqual(decide({ city: '高雄市' }, { first: true, srcCity: false, pref: KHH }, LIST), {}, '已一致');
  assert.deepEqual(decide({ city: '臺南市' }, { first: true, srcCity: true, pref: KHH }, LIST), {}, '網址指定的縣市不覆蓋');
  assert.deepEqual(decide({ city: '' }, { first: true, srcCity: false, pref: null }, LIST), {}, '沒選縣市');
  assert.deepEqual(decide({ city: '臺南市' }, { first: false, srcCity: false, pref: KHH }, LIST), { adopt: '67000' });
  assert.deepEqual(decide({ city: '臺南市' }, { first: false, srcCity: false, pref: null }, LIST), { adopt: '67000' });
  assert.deepEqual(decide({ city: '高雄市' }, { first: false, srcCity: false, pref: KHH }, LIST), {});
  assert.deepEqual(decide({ city: '' }, { first: false, srcCity: false, pref: KHH }, LIST), {}, '地圖選全部縣市不清除偏好');
});

// ───────── 二、面板與載入 ─────────
test('面板：疫苗地圖 iframe 標 data-vx-sync、referrer 只送 origin、hash 加 embed=1；送出不用 *；答案頁不載入', () => {
  const ms = fs.readFileSync(path.join(ROOT, 'src/client/map-sheet.js'), 'utf8');
  assert.match(ms, /f\.setAttribute\('referrerpolicy', 'strict-origin'\)/);
  assert.match(ms, /else f\.dataset\.vxSync = ''/);
  assert.match(ms, /f\.src = kind === 'vaxmap' \? vaxmapEmbedSrc\(src\) : src/);
  const sync = fs.readFileSync(path.join(ROOT, 'src/client/vaxmap-sync.js'), 'utf8').replace(/\/\/.*$/gm, '');
  assert.ok(!sync.includes("'*'"), 'postMessage 不用 *');
  assert.match(sync, /ev\.origin !== rec\.origin/);
  assert.match(sync, /x\.contentWindow === ev\.source/);
  const boot = fs.readFileSync(path.join(ROOT, 'src/client/county-boot.js'), 'utf8');
  assert.match(boot, /a\[data-map-sheet="vaxmap"\], iframe\[data-vx-sync\]'\)\) import\('\.\/vaxmap-sync\.js'\)/);
  for (const f of fs.readdirSync(path.join(ROOT, 'src/client/answer')))
    assert.ok(!fs.readFileSync(path.join(ROOT, 'src/client/answer', f), 'utf8').includes('vaxmap-sync'), `answer/${f} 不載入（JS 預算）`);
});

// ───────── 三、端到端 ─────────
const DIST = path.join(ROOT, 'dist');
const PW = process.env.PW_MODULE || '/opt/node22/lib/node_modules/playwright/index.mjs';
const CHROME = process.env.CHROME_BIN || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const freePort = () =>
  new Promise((r) => {
    const s = net.createServer();
    s.listen(0, () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });

// 假疫苗地圖：照 vaxmap-next public/js/embed.js 的協定（載入後送 state、收到 set 改縣市並回報）。
const FAKE_MAP = (hostOrigin) => `<!doctype html><meta charset="utf-8"><title>fake vaxmap</title><body><p id="c"></p><p id="e"></p><script>
const HOST = ${JSON.stringify(hostOrigin)};
const p = new URLSearchParams(location.hash.slice(1));
let city = p.get('city') || '';
window.__sets = [];
document.getElementById('e').textContent = p.get('embed') || '';
const show = () => { document.getElementById('c').textContent = city || 'all'; };
const report = () => parent.postMessage({ type: 'vaxmap:state', city, dist: '', groups: ['flu'], products: [], today: false, stock: false, id: null }, HOST);
addEventListener('message', (e) => {
  if (e.origin !== HOST || e.source !== parent || !e.data || e.data.type !== 'vaxmap:set') return;
  window.__sets.push(e.data.city);
  city = e.data.city; show(); report();
});
window.__userPick = (c) => { city = c; show(); report(); };
show(); report();
</script>`;

test('端到端：面板帶 embed=1、推偏好給地圖、地圖內換縣市寫回偏好、本站換縣市送 set、別的來源的 state 不採用', async (tc) => {
  const page = 'vaccines/influenza/index.html';
  if (!fs.existsSync(path.join(DIST, page))) return tc.skip('dist 尚未建置');
  if (distBasePath(DIST) !== '') return tc.skip("需要 BASE_PATH='' 的 dist");
  if (!fs.existsSync(PW) || !fs.existsSync(CHROME)) return tc.skip('沒有 Playwright／Chromium');
  if (!fs.readFileSync(path.join(DIST, page), 'utf8').includes('data-map-sheet="vaxmap"')) return tc.skip('流感疫苗頁沒有疫苗地圖面板按鈕');
  const { chromium } = await import(pathToFileURL(PW).href);
  const port = await freePort();
  const srv = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { cwd: ROOT, stdio: 'ignore', env: distEnv(DIST) });
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const base = `http://127.0.0.1:${port}`;
  try {
    for (let i = 0; i < 50; i++) {
      try {
        if ((await fetch(base + '/')).ok) break;
      } catch {
        /* 等伺服器 */
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.route('https://ancientsky.github.io/vaxmap-next/**', (r) => r.fulfill({ contentType: 'text/html', body: FAKE_MAP(base) }));
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(`${base}/vaccines/influenza/`, { waitUntil: 'networkidle' });
    // 先開面板（尚未選縣市 ⇒ 連結沒帶 city），再在本站選縣市：測「第一則之後」的 set
    await p.locator('a[data-map-sheet="vaxmap"]').first().click();
    await p.waitForSelector('dialog.c-mapsheet[open] iframe[data-vx-sync]');
    assert.equal(await p.locator('dialog.c-mapsheet iframe').getAttribute('referrerpolicy'), 'strict-origin');
    const frame = () => p.frames().find((f) => f.url().startsWith('https://ancientsky.github.io/vaxmap-next/'));
    for (let i = 0; i < 50 && !frame(); i++) await p.waitForTimeout(100);
    const f = frame();
    assert.ok(f, '面板 iframe 載入假地圖');
    assert.equal(await f.evaluate(() => document.getElementById('e').textContent), '1', 'iframe 網址帶 embed=1');
    await f.waitForFunction(() => document.getElementById('c')?.textContent === 'all');
    await p.waitForTimeout(200);
    // 1) 本站選高雄市 ⇒ 送 set
    await p.evaluate(async () => {
      const { setCounty } = await import('/assets/js/county-pref.js');
      setCounty('64000');
    });
    await f.waitForFunction(() => document.getElementById('c')?.textContent === '高雄市', null, { timeout: 5000 });
    assert.deepEqual(await f.evaluate(() => window.__sets), ['高雄市']);
    // 2) 地圖裡換成臺南市 ⇒ 偏好跟著換
    await f.evaluate(() => window.__userPick('臺南市'));
    await p.waitForFunction(() => localStorage.getItem('cdc.county') === '67000', null, { timeout: 5000 });
    // 3) 地圖選全部縣市 ⇒ 偏好不清除
    await f.evaluate(() => window.__userPick(''));
    await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => localStorage.getItem('cdc.county')), '67000');
    // 4) 同樣的訊息從本頁自己送來 ⇒ 不採用
    await p.evaluate(() => postMessage({ type: 'vaxmap:state', city: '臺北市' }, '*'));
    await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => localStorage.getItem('cdc.county')), '67000');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally {
    await browser.close();
    srv.kill();
  }
});
