// 第一百零九輪：ChatGPT Dot 無障礙 issue #254–#262。
//   結構斷言（不需瀏覽器）：複製共用處理、登入初始化順序、週報查詢不自動捲動、主題卡不截斷、工具列名稱含可見字、
//   後台說明頁不用登入且頁尾連得到、CI 的後台任務表（每個功能頁都有允許的示範角色、拒絕角色真的被拒）。
//   端到端（有 dist 與 Chromium 才跑，否則 skip）：剪貼簿被拒時不說「已複製」、已登入再開登入頁沒有執行期錯誤、週報查詢後畫面不離開表單。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ADMIN_TASKS, PAGES } from '../scripts/a11y.mjs';
import { DEMO_ACCOUNTS, canAccess, makeSession, PUBLIC_ADMIN_PAGES } from '../src/client/admin/auth-rules.js';
import { distBasePath, distEnv } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const DIST = process.env.DIST_DIR ? path.resolve(process.env.DIST_DIR) : path.join(ROOT, 'dist');

test('#254 複製：成功才說已複製、失敗給可選取欄位、結果用 role=status；各頁不再自己吞掉剪貼簿錯誤', () => {
  const copy = read('src/client/copy.js');
  assert.match(copy, /setAttribute\('role', 'status'\)/);
  assert.match(copy, /execCommand\('copy'\)/, '要有 execCommand 後備');
  assert.match(copy, /c-copyfield/);
  assert.match(copy, /無法複製/);
  assert.doesNotMatch(copy, /btn\.textContent\s*=/, '按鈕名稱不變');
  for (const f of ['src/client/ui.js', 'src/client/pro.js', 'src/client/search.js', 'src/client/answer/render.js', 'src/client/admin/common.js']) {
    assert.doesNotMatch(read(f), /clipboard\.writeText/, `${f} 應改用 copy.js`);
  }
});

test('#258 登入頁：處理既有工作階段的程式在 needConsent／CONSENT_KEY 宣告與表單註冊之後', () => {
  const js = read('src/client/admin/login.js');
  const cur = js.indexOf('const cur = getSession()');
  assert.ok(cur > js.indexOf('const needConsent ='), 'needConsent 要先宣告');
  assert.ok(cur > js.indexOf('const CONSENT_KEY ='), 'CONSENT_KEY 要先宣告');
  assert.ok(cur > js.indexOf("$('#lg-manual-form')"), '表單處理器要先註冊');
  assert.doesNotMatch(js, /\balert\('/, '錯誤訊息寫在頁面上，不用 alert');
});

test('#256 首頁主題卡摘要不再兩行截斷（1.4.12 文字間距）', () => {
  assert.doesNotMatch(read('src/styles/components.css'), /\.c-topiccard__s\{[^}]*line-clamp/);
});

test('#257 週報日期查詢：找到後不自動捲動；捲動只在使用者按「在清單中查看這一期」後', () => {
  const js = read('src/client/reports.js');
  const run = js.slice(js.indexOf('const run ='), js.indexOf("form.addEventListener('submit'"));
  const scrolls = [...run.matchAll(/scrollIntoView/g)].map((m) => m.index);
  const jump = run.indexOf("jump.addEventListener('click'");
  assert.ok(jump > 0);
  for (const i of scrolls) assert.ok(i > jump, 'scrollIntoView 只能在按鈕的 click 處理器裡');
});

test('#260 上架工具列：可存取名稱以看得到的字開頭；預覽區塊不是 role=button', () => {
  const tpl = read('src/templates/admin/publish.mjs');
  const tools = [...tpl.matchAll(/\['(\w+)', '([^']*)', '([^']*)'\]/g)].map((m) => ({ cmd: m[1], text: m[2].replace(/<[^>]+>/g, ''), label: m[3] }));
  assert.ok(tools.length >= 12);
  for (const t of tools) if (t.text.length > 1 && !/^[—]$/.test(t.text)) assert.ok(t.label.includes(t.text), `${t.cmd}：名稱「${t.label}」要包含可見字「${t.text}」`);
  assert.doesNotMatch(read('src/client/admin/page-preview.js'), /role="button"/);
  assert.doesNotMatch(read('src/client/admin/bulletin-edit-core.js'), /role="button"/);
});

test('#261 上架頁右側分頁列只在桌機（右欄自己捲動）時黏住，並有 scroll-padding', () => {
  const css = read('src/styles/admin.css');
  assert.doesNotMatch(css, /^\.adm-tabs--pane \{[^}]*position: sticky/m, '窄畫面不能黏在視窗頂端');
  assert.match(css, /@media \(min-width: 1101px\) \{\s*\.adm-tabs--pane \{ position: sticky/);
  assert.match(css, /\.adm-result--sticky \{ scroll-padding-top:/);
  assert.match(css, /html \{ scroll-padding-bottom: calc\(var\(--adm-sticky-bottom/);
});

test('#262 後台輔具操作說明：不用登入、每個後台頁頁尾都連得到、至少五個代表任務', () => {
  assert.ok(PUBLIC_ADMIN_PAGES.includes('help'));
  assert.match(read('src/templates/admin/_layout.mjs'), /\/admin\/help\//);
  const tpl = read('src/templates/admin/help.mjs');
  assert.ok((tpl.match(/\['t-/g) ?? []).length >= 5);
  for (const h of ['鍵盤操作', '放大文字', '螢幕報讀', '遇到問題找誰']) assert.match(tpl, new RegExp(h));
  assert.match(read('src/templates/public/guide.mjs'), /href="https:\/\/github\.com\/ancientsky\/new_cdc_prototype\/blob\/main\/docs\/guide-staff\.md"/);
});

test('#255 CI 後台任務表：每個後台功能頁都有任務；允許的角色進得去、拒絕的角色進不去', () => {
  const adminPages = PAGES.filter((p) => p.startsWith('/admin/') && !p.startsWith('/admin/login/'));
  for (const p of adminPages) assert.ok(ADMIN_TASKS[p], `${p} 在 PAGES 裡，但 ADMIN_TASKS 沒有它的角色與任務控制項`);
  for (const [p, t] of Object.entries(ADMIN_TASKS)) {
    assert.ok(PAGES.includes(p), `${p} 不在 PAGES`);
    assert.ok(t.ready, `${p} 缺 ready 選擇器`);
    if (t.public) continue;
    const key = p === '/admin/' ? 'dashboard' : p.split('/')[2];
    const acct = makeSession(DEMO_ACCOUNTS.find((a) => a.sub === t.as) ?? {});
    assert.ok(acct, `${p}：示範帳號 ${t.as} 不存在`);
    assert.ok(canAccess(acct, key), `${p}：${t.as} 應可進入`);
    if (t.deny) assert.ok(!canAccess(makeSession(DEMO_ACCOUNTS.find((a) => a.sub === t.deny)), key), `${p}：${t.deny} 應被拒`);
  }
});

// ───────────────────────── 端到端 ─────────────────────────
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
async function launch() {
  let pw;
  try { pw = await import('playwright'); } catch { return null; }
  const exe = process.env.CHROME_BIN || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
  try { return await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } catch { return null; }
}

test('端到端：剪貼簿被拒不說已複製；已登入重開登入頁沒有錯誤；週報查詢畫面不離開表單', async (tc) => {
  if (!fs.existsSync(path.join(DIST, 'index.html')) || !fs.existsSync(path.join(DIST, 'factcheck', 'index.html'))) return tc.skip('dist 尚未建置');
  const browser = await launch();
  if (!browser) return tc.skip('沒有 Playwright／Chromium');
  const port = await freePort();
  const srv = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { cwd: ROOT, stdio: 'ignore', env: distEnv(DIST) });
  try {
    const base = `http://localhost:${port}${distBasePath(DIST)}`;
    for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/`)).ok) break; } catch { /* 還沒起來 */ } await new Promise((r) => setTimeout(r, 100)); }

    // #254：Clipboard API 與 execCommand 都失敗
    const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
    await ctx.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) } });
      document.execCommand = () => false;
    });
    const page = await ctx.newPage();
    await page.goto(`${base}/factcheck/`, { waitUntil: 'networkidle' });
    const btn = page.locator('[data-copy-target]').first();
    if (await btn.count()) {
      const name = await btn.textContent();
      await btn.focus(); await page.keyboard.press('Enter');
      const st = btn.locator('xpath=following-sibling::*[contains(@class,"c-copystatus")][1]');
      await st.waitFor(); await page.waitForFunction((el) => el.textContent.length > 0, await st.elementHandle());
      assert.equal(await st.getAttribute('role'), 'status');
      assert.match(await st.textContent(), /無法複製/);
      assert.equal(await btn.textContent(), name, '按鈕名稱不變');
      assert.ok(await page.locator('.c-copyfield').first().isVisible(), '失敗時給可選取的欄位');
      assert.equal(await page.evaluate(() => document.activeElement?.matches('[data-copy-target]')), true, '焦點留在按鈕');
    }

    // #258：已登入再開登入頁
    const errors = [];
    const p2 = await ctx.newPage();
    p2.on('pageerror', (e) => errors.push(String(e)));
    await p2.goto(`${base}/admin/login/`, { waitUntil: 'networkidle' });
    await p2.evaluate(async (acct) => {
      const { makeSession } = await import(`${document.documentElement.dataset.base}/assets/js/admin/auth-rules.js`);
      const s = makeSession(acct);
      localStorage.setItem('cdc.admin.session', JSON.stringify(s));
      localStorage.setItem('cdc.admin.consent', JSON.stringify({ [s.sub]: { version: '2026-12', at: new Date().toISOString() } }));
    }, DEMO_ACCOUNTS[0]);
    await p2.goto(`${base}/admin/login/`, { waitUntil: 'networkidle' });
    assert.deepEqual(errors, [], `登入頁執行期錯誤：${errors.join('；')}`);
    assert.ok(await p2.locator('#lg-switch').isVisible(), '有「改用其他身分」');

    // #257：週報查詢後焦點與畫面都在表單
    const p3 = await ctx.newPage();
    if (fs.existsSync(path.join(DIST, 'reports', 'ev-weekly', 'index.html'))) {
      await p3.goto(`${base}/reports/ev-weekly/`, { waitUntil: 'networkidle' });
      await p3.fill('#rep-date', '2025-03-12');
      const sub = p3.locator('[data-rep-find] button[type=submit]');
      await sub.scrollIntoViewIfNeeded(); await sub.focus(); // 真人用 Tab 走到按鈕時瀏覽器會把它捲進畫面；Playwright 的 focus() 不會
      await p3.keyboard.press('Enter');
      await p3.waitForSelector('[data-rep-out] a');
      await p3.waitForTimeout(400);
      const r = await p3.evaluate(() => { const a = document.activeElement.getBoundingClientRect(); return { top: a.top, bottom: a.bottom, vh: innerHeight }; });
      assert.ok(r.top >= 0 && r.bottom <= r.vh, `查詢鈕要在畫面內（top ${r.top}）`);
      await p3.keyboard.press('Tab');
      const n = await p3.evaluate(() => { const a = document.activeElement.getBoundingClientRect(); return { top: a.top, bottom: a.bottom, vh: innerHeight, t: document.activeElement.textContent }; });
      assert.ok(n.top >= 0 && n.bottom <= n.vh, `下一個焦點「${n.t}」要在畫面內`);
    }
    await ctx.close();
  } finally { await browser.close(); srv.kill(); }
});
