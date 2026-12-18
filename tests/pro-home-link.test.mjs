// 第一百一十輪：專業模式下「回首頁」連到專業首頁。
// 問題：在 /pro/ 點左上 logo 回到 /，首頁只有民眾版內容，頁首身分鈕卻因為記住的 cdc.view 仍標「醫事與防疫人員」，看起來像壞掉。
// 做法：站名 logo 與麵包屑第一格「首頁」標 data-home-link；ui.js applyView() 在專業模式改連頁首專業鈕的路徑，切回民眾還原。
// 結構斷言用 renderAllPages（不需瀏覽器）；端到端需要先 build，沒有 dist／Chromium 就 skip。設計理由見 docs/navigation.md §8。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { govern, memWriter, config, distBasePath, distEnv } from './helpers.mjs';
import { renderAllPages } from '../scripts/lib/pages.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = process.env.DIST_DIR ? path.resolve(process.env.DIST_DIR) : path.join(ROOT, 'dist');

const site = govern('2026-10-13');
const mem = memWriter();
await renderAllPages(site, mem.write);
const page = (p) => {
  const k = [`${p}index.html`.replace(/^\//, ''), `${p}.html`.replace(/^\//, '')].find((x) => mem.files.has(x));
  assert.ok(k, `找不到輸出頁 ${p}`);
  return mem.files.get(k);
};
const crumbHome = (h) => (h.match(/<nav class="c-breadcrumb"[^>]*><ol><li><a [^>]*>/) || [''])[0];

test('站名 logo 每頁都標 data-home-link，伺服器輸出仍連民眾首頁', () => {
  for (const p of ['/', '/diseases/dengue/', '/pro/', '/pro/curriculum/']) {
    const brand = page(p).match(/<a class="brand"[^>]*>/)?.[0] || '';
    assert.match(brand, /data-home-link/, `${p} 的 logo 沒標 data-home-link`);
    assert.match(brand, new RegExp(`href="${config.basePath}/"`), `${p} 的 logo 伺服器輸出應連 /`);
  }
});

test('麵包屑「首頁」標 data-home-link；已在 /pro/ 底下的頁不標（下一格就是專業首頁）', () => {
  assert.match(crumbHome(page('/diseases/dengue/')), /data-home-link/);
  const pro = crumbHome(page('/pro/curriculum/'));
  assert.ok(pro, '/pro/curriculum/ 應有麵包屑');
  assert.doesNotMatch(pro, /data-home-link/);
});

const PW = process.env.PW_MODULE || '/opt/node22/lib/node_modules/playwright/index.mjs';
const CHROME = process.env.CHROME_BIN || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });

test('端到端：從 /pro/ 點 logo 回到專業首頁；切回民眾後 logo 與麵包屑還原為 /', async (tc) => {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) return tc.skip('dist 尚未建置');
  if (!fs.existsSync(PW) || !fs.existsSync(CHROME)) return tc.skip('沒有 Playwright／Chromium');
  const { chromium } = await import(pathToFileURL(PW).href);
  const port = await freePort();
  const srv = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { cwd: ROOT, stdio: 'ignore', env: distEnv(DIST) });
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    const bp = distBasePath(DIST);
    const base = `http://localhost:${port}${bp}`;
    for (let i = 0; i < 50; i++) {
      try { if ((await fetch(`${base}/`)).ok) break; } catch { /* wait */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    const pg = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    const errors = [];
    pg.on('pageerror', (e) => errors.push(String(e)));
    await pg.goto(`${base}/pro/`, { waitUntil: 'networkidle' });
    await pg.locator('a.brand').click();
    await pg.waitForLoadState('networkidle');
    assert.equal(new URL(pg.url()).pathname, `${bp}/pro/`, '專業模式點 logo 應回專業首頁');
    // 一般頁：專業模式下麵包屑「首頁」也連專業首頁
    await pg.goto(`${base}/diseases/dengue/`, { waitUntil: 'networkidle' });
    assert.equal(await pg.locator('.c-breadcrumb a[data-home-link]').getAttribute('href'), `${bp}/pro/`);
    assert.equal(await pg.locator('a.brand').getAttribute('href'), `${bp}/pro/`);
    assert.equal(await pg.locator('a.audience__btn[data-view-set="pro"]').getAttribute('aria-current'), 'page');
    // 就地切回民眾：兩個連結還原
    await pg.locator('a.audience__btn[data-view-set="public"]').click();
    assert.equal(await pg.locator('a.brand').getAttribute('href'), `${bp}/`);
    assert.equal(await pg.locator('.c-breadcrumb a[data-home-link]').getAttribute('href'), `${bp}/`);
    // 民眾模式點 logo 回民眾首頁，身分鈕標民眾
    await pg.locator('a.brand').click();
    await pg.waitForLoadState('networkidle');
    assert.equal(new URL(pg.url()).pathname, `${bp}/`);
    assert.equal(await pg.locator('a.audience__btn[data-view-set="public"]').getAttribute('aria-current'), 'page');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    srv.kill();
  }
});
