// 第一百零九輪：ChatGPT Dot 無障礙 issue #254–#262。
//   結構斷言（不需瀏覽器）：複製共用處理、登入初始化順序、週報查詢不自動捲動、主題卡不截斷、工具列名稱含可見字、
//   後台說明頁不用登入且頁尾連得到、CI 的後台任務表（每個功能頁都有允許的示範角色、拒絕角色真的被拒）。
//   端到端（有 dist 與 Chromium 才跑，否則 skip；CI 以 E2E_REQUIRED=1 在建置後另跑、不准略過，#267）：剪貼簿被拒、已登入重開登入頁、週報查詢、上架頁焦點不等平滑捲動（#268）。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ADMIN_TASKS, PAGES } from '../scripts/a11y.mjs';
import { DEMO_ACCOUNTS, canAccess, makeSession, PUBLIC_ADMIN_PAGES, CONSENT_VERSION } from '../src/client/admin/auth-rules.js';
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

test('#267 CI：瀏覽器回歸測試在預覽建置與 Chromium 之後、以 E2E_REQUIRED=1 執行，結果擋合併', () => {
  const wf = read('.github/workflows/content-pr.yml');
  const at = (needle) => { const i = wf.indexOf(needle); assert.ok(i > 0, `content-pr.yml 缺 ${needle}`); return i; };
  const e2e = at('id: e2e');
  assert.ok(e2e > at('id: preview_build') && e2e > at('id: a11y_browser'), 'e2e 要排在預覽建置與 Chromium 安裝之後');
  const step = wf.slice(e2e, wf.indexOf('- name:', e2e));
  assert.match(step, /E2E_REQUIRED: '1'/);
  assert.match(step, /DIST_DIR: \$\{\{ runner\.temp \}\}\/preview-dist/);
  assert.match(step, /tests\/round109-a11y-dot\.test\.mjs/);
  assert.match(wf, /steps\.e2e\.outcome != 'success'\)\) \|\| steps\.pii\.outcome/, 'Fail when checks failed 要看 e2e');
  assert.match(wf, /O_A11Y: \$\{\{ \(steps\.a11y\.outcome == 'success' && steps\.e2e\.outcome != 'success'\) && 'failure'/, '回歸測試失敗要併入無障礙那一列');
});

test('#268 後台不用平滑捲動（鍵盤移焦的長距離捲動立即到位）', () => {
  assert.match(read('src/styles/admin.css'), /^html \{ scroll-behavior: auto; \}/m);
  assert.doesNotMatch(read('src/client/admin/page-preview.js'), /behavior: 'smooth'/);
});

// ───────────────────────── 端到端 ─────────────────────────
// 第一百一十一輪（#267）：npm test 在 CI 是建置「之前」就在背景跑，這裡會因沒有 dist 而略過；所以 content-pr.yml 在預覽建置與
// Chromium 都就緒後，另以 E2E_REQUIRED=1 單獨再跑本檔（「Browser regression」步驟）。E2E_REQUIRED=1 時任何前提不成立
// （沒有 dist、沒有 Chromium、頁面上沒有要測的按鈕或週報頁）都直接判失敗，不准略過——略過的測試在報表上看起來像「沒事」。
// 四個情境拆成各自具名的測試，報表看得出每一個都真的執行了。
const REQUIRED = process.env.E2E_REQUIRED === '1';
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
async function launch() {
  let pw;
  try { pw = await import('playwright'); } catch { return null; }
  const exe = process.env.CHROME_BIN || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
  try { return await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } catch (e) { if (REQUIRED) throw e; return null; }
}
/** 前提不成立：一般 npm test 略過；E2E_REQUIRED=1 判失敗 */
const need = (tc, ok, why) => { if (ok) return true; if (REQUIRED) assert.fail(`E2E_REQUIRED=1：${why}（CI 不允許略過瀏覽器回歸測試）`); tc.skip(why); return false; };

let env = null; // { browser, srv, base }
async function setup(tc) {
  if (env) return env;
  if (!need(tc, fs.existsSync(path.join(DIST, 'index.html')), `${DIST} 尚未建置`)) return null;
  const browser = await launch();
  if (!need(tc, !!browser, '沒有 Playwright／Chromium')) return null;
  const port = await freePort();
  const srv = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { cwd: ROOT, stdio: 'ignore', env: distEnv(DIST) });
  const base = `http://localhost:${port}${distBasePath(DIST)}`;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${base}/`)).ok) break; } catch { /* 還沒起來 */ } await new Promise((r) => setTimeout(r, 100)); }
  env = { browser, srv, base };
  return env;
}
after(async () => { if (env) { await env.browser.close(); env.srv.kill(); } });
const session = async (ctx, sub) => {
  const s = makeSession(DEMO_ACCOUNTS.find((a) => a.sub === sub));
  await ctx.addInitScript((kv) => { for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, JSON.stringify(v)); },
    { 'cdc.admin.session': s, 'cdc.admin.unit': s.unit, 'cdc.admin.consent': { [s.sub]: { version: CONSENT_VERSION, at: new Date().toISOString() } } });
};

test('端到端 #254：剪貼簿被拒（Clipboard API 與 execCommand 都失敗）不說已複製；role=status、按鈕名稱與焦點不變、給可選取欄位', async (tc) => {
  const e = await setup(tc); if (!e) return;
  if (!need(tc, fs.existsSync(path.join(DIST, 'factcheck', 'index.html')), '沒有 /factcheck/')) return;
  const ctx = await e.browser.newContext({ viewport: { width: 390, height: 780 } });
  try {
    await ctx.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) } });
      document.execCommand = () => false;
    });
    const page = await ctx.newPage();
    await page.goto(`${e.base}/factcheck/`, { waitUntil: 'networkidle' });
    const btn = page.locator('[data-copy-target]').first();
    if (!need(tc, (await btn.count()) > 0, '/factcheck/ 沒有複製按鈕')) return;
    const name = await btn.textContent();
    await btn.focus(); await page.keyboard.press('Enter');
    const st = btn.locator('xpath=following-sibling::*[contains(@class,"c-copystatus")][1]');
    await st.waitFor(); await page.waitForFunction((el) => el.textContent.length > 0, await st.elementHandle());
    assert.equal(await st.getAttribute('role'), 'status');
    assert.match(await st.textContent(), /無法複製/);
    assert.equal(await btn.textContent(), name, '按鈕名稱不變');
    assert.ok(await page.locator('.c-copyfield').first().isVisible(), '失敗時給可選取的欄位');
    assert.equal(await page.evaluate(() => document.activeElement?.matches('[data-copy-target]')), true, '焦點留在按鈕');
  } finally { await ctx.close(); }
});

test('端到端 #258：已登入再開登入頁沒有執行期錯誤，「改用其他身分」可用', async (tc) => {
  const e = await setup(tc); if (!e) return;
  const ctx = await e.browser.newContext({ viewport: { width: 390, height: 780 } });
  try {
    await session(ctx, 'demo-001');
    const errors = [];
    const p = await ctx.newPage();
    p.on('pageerror', (x) => errors.push(String(x)));
    await p.goto(`${e.base}/admin/login/`, { waitUntil: 'networkidle' });
    assert.deepEqual(errors, [], `登入頁執行期錯誤：${errors.join('；')}`);
    assert.ok(await p.locator('#lg-switch').isVisible(), '有「改用其他身分」');
  } finally { await ctx.close(); }
});

test('端到端 #257：週報日期查詢後，查詢鈕與下一個 Tab（下載連結）都在畫面內', async (tc) => {
  const e = await setup(tc); if (!e) return;
  if (!need(tc, fs.existsSync(path.join(DIST, 'reports', 'ev-weekly', 'index.html')), '沒有 /reports/ev-weekly/')) return;
  const ctx = await e.browser.newContext({ viewport: { width: 390, height: 780 } });
  try {
    const p = await ctx.newPage();
    await p.goto(`${e.base}/reports/ev-weekly/`, { waitUntil: 'networkidle' });
    await p.fill('#rep-date', '2025-03-12');
    const sub = p.locator('[data-rep-find] button[type=submit]');
    await sub.scrollIntoViewIfNeeded(); await sub.focus(); // 真人用 Tab 走到按鈕時瀏覽器會把它捲進畫面；Playwright 的 focus() 不會
    await p.keyboard.press('Enter');
    await p.waitForSelector('[data-rep-out] a');
    await p.waitForTimeout(400);
    const r = await p.evaluate(() => { const a = document.activeElement.getBoundingClientRect(); return { top: a.top, bottom: a.bottom, vh: innerHeight }; });
    assert.ok(r.top >= 0 && r.bottom <= r.vh, `查詢鈕要在畫面內（top ${r.top}）`);
    await p.keyboard.press('Tab');
    const n = await p.evaluate(() => { const a = document.activeElement.getBoundingClientRect(); return { top: a.top, bottom: a.bottom, vh: innerHeight, t: document.activeElement.textContent }; });
    assert.ok(n.top >= 0 && n.bottom <= n.vh, `下一個焦點「${n.t}」要在畫面內`);
  } finally { await ctx.close(); }
});

test('端到端 #268：上架頁 320／390 px、預設與 200% 字級，連續 Tab／Shift+Tab 經過表單與預覽交界，焦點按下當下就看得到（不等平滑捲動）', async (tc) => {
  const e = await setup(tc); if (!e) return;
  for (const width of [320, 390]) for (const scale of [100, 200]) {
    const ctx = await e.browser.newContext({ viewport: { width, height: 700 } }); // 不開 reducedMotion：問題只在一般偏好下出現
    try {
      await session(ctx, 'demo-001');
      const p = await ctx.newPage();
      await p.goto(`${e.base}/admin/publish/`, { waitUntil: 'networkidle' });
      await p.evaluate((sc) => { document.documentElement.style.fontSize = `${sc}%`; }, scale);
      const edit = p.locator('.adm-pv__edit').first();
      if (!need(tc, (await edit.count()) > 0, '預覽沒有「編輯 X」按鈕')) return;
      // 從表單最後一個欄位開始往下 Tab，一路走到預覽第二個「編輯」按鈕；再反向 Shift+Tab 走回表單
      const visibleNow = () => p.evaluate(() => {
        const r = document.activeElement.getBoundingClientRect();
        return { ok: r.bottom > 0 && r.top < innerHeight, top: Math.round(r.top), name: (document.activeElement.textContent || document.activeElement.id || '').trim().slice(0, 20) };
      });
      await p.locator('.adm-pv__edit').nth(1).focus(); await p.evaluate(() => { scrollTo(0, 0); });
      const seen = [];
      for (const [key, n] of [['Shift+Tab', 12], ['Tab', 12]]) {
        for (let i = 0; i < n; i++) {
          await p.keyboard.press(key);
          await p.waitForTimeout(60); // 遠短於平滑捲動的動畫（約 300–600 ms）：按下當下就要看得到
          const v = await visibleNow();
          seen.push(v.name);
          assert.ok(v.ok, `${width}px／${scale}%：${key} 第 ${i + 1} 下，焦點「${v.name}」不在畫面內（top ${v.top}）`);
        }
      }
      assert.ok(seen.some((x) => x.startsWith('編輯')), '走查有經過預覽的「編輯 X」按鈕');
    } finally { await ctx.close(); }
  }
});
