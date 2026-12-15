// 第八十二輪：嵌入的登革熱地圖與「我的縣市」雙向同步（denguemap PR #21 的 postMessage；docs/map-integration.md §2.5）。
//   一、純函式：state 驗證（caseType）、iframe 網址是否帶 county、收到 state 後的決策（第一則推本站偏好、之後採用地圖的縣市、全國不清偏好）。
//   二、模板與載入：面板／專區內嵌的 iframe 標 data-dm-sync、referrer 只送 origin；county-boot 只在有登革熱地圖時載入同步模組。
//   三、端到端（需要 BASE_PATH='' 的 dist 與 Chromium，沒有就 skip）：以 route 攔截在真實地圖網域上放一個「假地圖」，
//       驗證開面板推偏好、地圖內換縣市寫回偏好與小卡、本站換縣市送 set、別的來源送來的 state 不採用。
import './helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { distBasePath, distEnv } from './helpers.mjs';

globalThis.__cdcDmSyncNoAuto = true;
const { parseState, srcHasCounty, decide, MSG_SET, MSG_STATE } = await import('../src/client/denguemap-sync.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ───────── 一、純函式 ─────────
test('parseState：只收 denguemap:state、已知視圖、5 碼或 null 縣市、caseType 三值或 null', () => {
  assert.equal(MSG_SET, 'denguemap:set');
  assert.equal(MSG_STATE, 'denguemap:state');
  assert.deepEqual(parseState({ type: 'denguemap:state', view: 'map', county: '64000', caseType: 'local' }), { view: 'map', county: '64000', caseType: 'local' });
  assert.deepEqual(parseState({ type: 'denguemap:state', view: 'about', county: null, caseType: null, extra: 1 }), { view: 'about', county: null, caseType: null });
  for (const bad of [
    null,
    'denguemap:state',
    [],
    { type: 'denguemap:set', county: '64000' },
    { type: 'denguemap:state', view: 'evil', county: null, caseType: null },
    { type: 'denguemap:state', view: 'map', county: '6400', caseType: 'local' },
    { type: 'denguemap:state', view: 'map', county: 64000, caseType: 'local' },
    { type: 'denguemap:state', view: 'map', county: '64000', caseType: 'bogus' },
    { type: 'denguemap:state', view: 'map', county: '64000', type2: 'local' }, // caseType 缺（undefined）
  ])
    assert.equal(parseState(bad), null, JSON.stringify(bad));
});

test('srcHasCounty：hash 路由或查詢字串帶 5 碼 county 才算', () => {
  assert.equal(srcHasCounty('https://ancientsky.github.io/denguemap/?embed=1#/map?county=64000&type=local'), true);
  assert.equal(srcHasCounty('https://ancientsky.github.io/denguemap/?embed=1#/map?type=local'), false);
  assert.equal(srcHasCounty('https://ancientsky.github.io/denguemap/?embed=1&county=67000#/map'), true);
  assert.equal(srcHasCounty('not a url'), false);
});

test('decide：第一則推本站偏好（網址沒帶縣市時）；之後採用地圖的縣市；全國不清偏好；沒有縣市篩選的視圖不動作', () => {
  const st = (view, county) => ({ view, county, caseType: null });
  assert.deepEqual(decide(st('map', null), { first: true, srcCounty: false, pref: '64000' }), { send: '64000' });
  assert.deepEqual(decide(st('map', '64000'), { first: true, srcCounty: false, pref: '64000' }), {}, '已一致');
  assert.deepEqual(decide(st('map', '67000'), { first: true, srcCounty: true, pref: '64000' }), {}, '網址指定的縣市不覆蓋');
  assert.deepEqual(decide(st('map', null), { first: true, srcCounty: false, pref: null }), {}, '沒選縣市');
  assert.deepEqual(decide(st('trends', '67000'), { first: false, srcCounty: false, pref: '64000' }), { adopt: '67000' });
  assert.deepEqual(decide(st('vector', '64000'), { first: false, srcCounty: false, pref: '64000' }), {});
  assert.deepEqual(decide(st('map', null), { first: false, srcCounty: false, pref: '64000' }), {}, '地圖選全國不清除偏好');
  assert.deepEqual(decide(st('imported', null), { first: true, srcCounty: false, pref: '64000' }), {});
  assert.deepEqual(decide(st('clusters', null), { first: false, srcCounty: false, pref: '64000' }), {});
});

// ───────── 二、模板與載入 ─────────
test('面板與專區內嵌：登革熱 iframe 標 data-dm-sync、referrer 只送 origin；送出不用 *', () => {
  const ms = fs.readFileSync(path.join(ROOT, 'src/client/map-sheet.js'), 'utf8');
  // 第八十三輪起疫苗地圖也雙向同步，面板兩種地圖都送 strict-origin（tests/round83-vaxmap-sync.test.mjs）
  assert.match(ms, /f\.setAttribute\('referrerpolicy', 'strict-origin'\)/);
  assert.match(ms, /if \(kind === 'denguemap'\) f\.dataset\.dmSync = ''/);
  const dm = fs.readFileSync(path.join(ROOT, 'src/templates/public/_denguemap.mjs'), 'utf8');
  assert.match(dm, /referrerpolicy="strict-origin"\s+data-dm-sync/);
  const sync = fs.readFileSync(path.join(ROOT, 'src/client/denguemap-sync.js'), 'utf8').replace(/\/\/.*$/gm, '');
  assert.ok(!sync.includes("'*'"), 'postMessage 不用 *');
  assert.match(sync, /ev\.origin !== rec\.origin/);
  assert.match(sync, /x\.contentWindow === ev\.source/);
  const boot = fs.readFileSync(path.join(ROOT, 'src/client/county-boot.js'), 'utf8');
  assert.match(boot, /a\[data-map-sheet="denguemap"\], iframe\[data-dm-sync\]'\)\) import\('\.\/denguemap-sync\.js'\)/);
  for (const f of fs.readdirSync(path.join(ROOT, 'src/client/answer')))
    assert.ok(!fs.readFileSync(path.join(ROOT, 'src/client/answer', f), 'utf8').includes('denguemap-sync'), `answer/${f} 不載入（JS 預算）`);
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

// 假地圖：照 denguemap src/lib/bridge.ts 的協定（載入後送一次 state、收到白名單來源的 set 改縣市並回覆）。
// window.__sets 記錄收到的 set，window.__userPick(code) 模擬使用者在地圖裡換縣市。
const FAKE_MAP = (hostOrigin) => `<!doctype html><meta charset="utf-8"><title>fake denguemap</title><body><p id="c"></p><script>
const HOST = ${JSON.stringify(hostOrigin)};
const m = /county=(\\d{5})/.exec(location.hash);
let county = m ? m[1] : null;
window.__sets = [];
const show = () => { document.getElementById('c').textContent = county || 'national'; };
const report = () => parent.postMessage({ type: 'denguemap:state', view: 'map', county, caseType: 'local' }, HOST);
addEventListener('message', (e) => {
  if (e.origin !== HOST || e.source !== parent || !e.data || e.data.type !== 'denguemap:set') return;
  window.__sets.push(e.data.county);
  county = e.data.county; show(); report();
});
window.__userPick = (c) => { county = c; show(); report(); };
show(); report();
</script>`;

test('端到端：開面板推偏好給地圖、地圖內換縣市寫回偏好與小卡、本站換縣市送 set、別的來源的 state 不採用', async (tc) => {
  if (!fs.existsSync(path.join(DIST, 'diseases/dengue/index.html'))) return tc.skip('dist 尚未建置');
  if (distBasePath(DIST) !== '') return tc.skip("需要 BASE_PATH='' 的 dist");
  if (!fs.existsSync(PW) || !fs.existsSync(CHROME)) return tc.skip('沒有 Playwright／Chromium');
  const html = fs.readFileSync(path.join(DIST, 'diseases/dengue/index.html'), 'utf8');
  if (!html.includes('data-map-sheet="denguemap"')) return tc.skip('登革熱頁沒有地圖面板按鈕（快照缺失時小卡不產生）');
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
    await ctx.addInitScript(() => localStorage.setItem('cdc.county', '64000'));
    await ctx.route('https://ancientsky.github.io/denguemap/**', (r) => r.fulfill({ contentType: 'text/html', body: FAKE_MAP(base) }));
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(`${base}/diseases/dengue/`, { waitUntil: 'networkidle' });
    await p.locator('a[data-map-sheet="denguemap"]').first().click();
    await p.waitForSelector('dialog.c-mapsheet[open] iframe[data-dm-sync]');
    assert.equal(await p.locator('dialog.c-mapsheet iframe').getAttribute('referrerpolicy'), 'strict-origin');
    const frame = () => p.frames().find((f) => f.url().startsWith('https://ancientsky.github.io/denguemap/'));
    for (let i = 0; i < 50 && !frame(); i++) await p.waitForTimeout(100);
    const f = frame();
    assert.ok(f, '面板 iframe 載入假地圖');
    // 1) 面板網址沒帶 county ⇒ 第一則 state 之後本站送 set 64000
    await f.waitForFunction(() => document.getElementById('c')?.textContent === '64000', null, { timeout: 5000 });
    assert.deepEqual(await f.evaluate(() => window.__sets), ['64000']);
    // 2) 使用者在地圖裡換成臺南市 ⇒ 本站偏好跟著換
    await f.evaluate(() => window.__userPick('67000'));
    await p.waitForFunction(() => localStorage.getItem('cdc.county') === '67000', null, { timeout: 5000 });
    // 登革熱小卡的縣市一行（快照新鮮時才有 [data-dm-county]；過期快照不產生，就不檢查）
    if (await p.locator('[data-dm-county]').count())
      await p.waitForFunction(() => /臺南市/.test(document.querySelector('[data-dm-county]')?.textContent ?? ''), null, { timeout: 5000 });
    // 3) 地圖選全國 ⇒ 偏好不清除
    await f.evaluate(() => window.__userPick(null));
    await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => localStorage.getItem('cdc.county')), '67000');
    // 4) 本站改偏好（模擬頁首選單）⇒ 送 set 給地圖
    await p.evaluate(async () => {
      const { setCounty } = await import('/assets/js/county-pref.js');
      setCounty('63000');
    });
    await f.waitForFunction(() => document.getElementById('c')?.textContent === '63000', null, { timeout: 5000 });
    assert.deepEqual(await f.evaluate(() => window.__sets), ['64000', '63000']);
    // 5) 同樣的訊息從本頁自己（不是地圖 iframe）送來 ⇒ 不採用
    await p.evaluate(() => postMessage({ type: 'denguemap:state', view: 'map', county: '10002', caseType: 'local' }, '*'));
    await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => localStorage.getItem('cdc.county')), '63000');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally {
    await browser.close();
    srv.kill();
  }
});
