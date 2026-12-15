// 第八十三輪：疫苗地圖「院所資訊有誤回報」（/vaccines/sites/report/；docs/map-integration.md §2.3）。
//   一、設定：forms.siteReport 收件單位＝資訊室（Yulun 2026-12-15「先由資訊室收」）、預設 mock、post 端點進 CSP。
//   二、純函式：代碼規則與 vaxmap 完全相同、?code= 預填、驗證（含說明裡的 email／身分證號）、代碼 → 縣市檔、找院所、前綴表。
//   三、模板與 dist：七種語言都有頁、沒有任何個資欄位、告知不寫個資法權利、post 模式有 action、只有本頁載入 site-report.js。
//   四、端到端（需要 BASE_PATH='' 的 dist 與 Chromium，沒有就 skip）：預填＋顯示院所、錯誤摘要與 aria-invalid、mock 不連網只顯示預覽、
//       post 模式（把資料島改成 post）送到端點並顯示收件編號。
import './helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { config, govern, distBasePath, distEnv } from './helpers.mjs';
import { formSetting, formErrors, formOrigins, FORM_KEYS } from '../scripts/lib/forms.mjs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import * as tpl from '../src/templates/public/vaccine-site-report.mjs';
import { STRINGS } from '../src/client/i18n.js';
import {
  CODE_RE, ERROR_TYPES, NOTE_MAX, normalizeCode, codeFromSearch, looksPersonal, validate, reportFields, countyForCode, findSite, buildPrefixMap,
} from '../src/client/site-report-rules.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const LANG_DIRS = ['', 'en/', 'ja/', 'tl/', 'vi/', 'id/', 'th/'];
const str = (r) => String(r);

// ───────── 一、設定 ─────────
test('設定：forms.siteReport 收件單位為資訊室、預設 mock；post 端點自動進 CSP 來源', () => {
  assert.ok(FORM_KEYS.includes('siteReport'));
  assert.equal(config.forms.siteReport.receiver, 'unit.it', 'Yulun 2026-12-15：先由資訊室收');
  assert.equal(formSetting(config, 'siteReport').active, 'mock');
  assert.deepEqual(formErrors(config), []);
  const live = { ...config, forms: { ...config.forms, siteReport: { endpoint: 'https://forms.example.gov.tw/site-report', mode: 'post', receiver: 'unit.it' } } };
  assert.equal(formSetting(live, 'siteReport').active, 'post');
  assert.ok(formOrigins(live).includes('https://forms.example.gov.tw'));
  const bad = { ...config, forms: { ...config.forms, siteReport: { endpoint: '', mode: 'post', receiver: 'unit.it' } } };
  assert.ok(formErrors(bad).some((e) => e.includes('forms.siteReport') && e.includes('FORM_SITE_REPORT_ENDPOINT')), '設定矛盾在建置時報錯');
});

// ───────── 二、純函式 ─────────
test('代碼規則：與 vaxmap-next public/js/links.js 的 CODE_RE 逐字相同；分院區字母大小寫都收', () => {
  assert.equal(CODE_RE.source, '^[0-9A-Za-z]{10}[A-Za-z]?$');
  for (const ok of ['0102020011', '0101090517a', '0433050018B']) assert.ok(CODE_RE.test(ok), ok);
  for (const bad of ['', '010202001', '0102020011ab', '01020200111', '0102-020011', '0102020011<']) assert.ok(!CODE_RE.test(bad), bad);
});

test('codeFromSearch／normalizeCode：只預填合格代碼；全形、空白、連字號正規化', () => {
  assert.equal(codeFromSearch('?code=0101090517a'), '0101090517a');
  assert.equal(codeFromSearch('?code=%EF%BC%90%EF%BC%91%EF%BC%90%EF%BC%92020011'), '0102020011', '全形數字');
  assert.equal(codeFromSearch('?code=0102-020-011'), '0102020011');
  assert.equal(codeFromSearch('?code=<script>'), '');
  assert.equal(codeFromSearch('?code=123'), '');
  assert.equal(codeFromSearch(''), '');
  assert.equal(codeFromSearch('?x=1'), '');
  assert.equal(normalizeCode(' 0102 020011 '), '0102020011');
});

test('validate：必填、格式、選「其他」說明必填、500 字上限、說明裡的 email／身分證號擋下（電話不擋）', () => {
  assert.deepEqual(ERROR_TYPES, ['address', 'phone', 'hours', 'closed', 'stock', 'other']);
  assert.equal(NOTE_MAX, 500);
  assert.deepEqual(validate({ code: '0102020011', type: 'phone', note: '' }), {});
  assert.deepEqual(validate({}), { code: 'required', type: 'required' });
  assert.deepEqual(validate({ code: '123', type: 'x' }), { code: 'format', type: 'required' });
  assert.deepEqual(validate({ code: '0102020011', type: 'other', note: '  ' }), { note: 'required' });
  assert.deepEqual(validate({ code: '0102020011', type: 'other', note: '字'.repeat(501) }), { note: 'long' });
  assert.deepEqual(validate({ code: '0102020011', type: 'other', note: '字'.repeat(500) }), {});
  assert.deepEqual(validate({ code: '0102020011', type: 'phone', note: '請回信 someone@example.com' }), { note: 'personal' });
  assert.deepEqual(validate({ code: '0102020011', type: 'phone', note: '我是 A123456789' }), { note: 'personal' });
  assert.deepEqual(validate({ code: '0102020011', type: 'phone', note: '居留證 AB12345678' }), { note: 'personal' });
  assert.deepEqual(validate({ code: '0102020011', type: 'phone', note: '正確電話 02-1234-5678、0912-345-678' }), {}, '院所電話（含手機）是回報內容，不擋');
  assert.ok(!looksPersonal('代碼 0102020011'), '院所代碼本身不是個資');
  assert.deepEqual(reportFields({ code: ' 0102020011 ', type: 'hours', note: ' 週六下午沒看診 ' }), { code: '0102020011', type: 'hours', note: '週六下午沒看診' });
  assert.deepEqual(Object.keys(reportFields({ code: '0102020011', type: 'hours', note: '' })), ['code', 'type', 'note'], '只有三欄、沒有任何個資欄');
});

test('前綴表／countyForCode／findSite：前 4 碼對一個縣市；衝突的前綴不放；分院區字母忽略大小寫', () => {
  const counties = [{ code: '63000', name: '臺北市' }, { code: '64000', name: '高雄市' }];
  const sites = [
    { code: '0101090517a', city: '臺北市' }, { code: '0101010010', city: '臺北市' },
    { code: '0102020011', city: '高雄市' },
    { code: '9999000001', city: '臺北市' }, { code: '9999000002', city: '高雄市' },
    { code: '8888000001', city: '火星市' },
  ];
  const m = buildPrefixMap(sites, counties);
  assert.deepEqual(m, { '0101': '63000', '0102': '64000' });
  assert.equal(countyForCode('0101090517A', m), '63000');
  assert.equal(countyForCode('9999000001', m), null, '衝突前綴不猜');
  assert.equal(countyForCode('bad', m), null);
  assert.equal(countyForCode('0101090517a', null), null);
  const list = [{ code: '0101090517a', name: '松德' }, { code: '0101090517', name: '本院' }];
  assert.equal(findSite(list, '0101090517a').name, '松德');
  assert.equal(findSite(list, '0101090517A').name, '松德');
  assert.equal(findSite(list, '0101090517').name, '本院');
  assert.equal(findSite(list, '0000000000'), null);
  assert.equal(findSite(null, '0101090517'), null);
  // 真實快照：每個前綴只對應一個縣市（前提成立才值得用前綴表；若哪天不成立，該前綴只顯示代碼、不會抓錯）
  const snap = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/snapshots/vaccine-sites.json'), 'utf8'));
  const all = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/master/counties.json'), 'utf8')).counties;
  if (snap.sites?.length) {
    const real = buildPrefixMap(snap.sites, all);
    const covered = snap.sites.filter((s) => countyForCode(s.code, real)).length;
    assert.ok(covered / snap.sites.length > 0.95, `前綴表涵蓋 ${covered}/${snap.sites.length}`);
  }
});

// ───────── 三、模板與 dist ─────────
test('模板：mock 有示範橫幅與預覽區、告知寫收件單位資訊室且不列個資法權利；post 有 action、沒有示範橫幅', () => {
  const s = govern('2026-12-15');
  const ctx = makeCtx(s, 'zh-TW', { path: tpl.PATH });
  const h = str(tpl.render(ctx));
  assert.match(h, /data-form-notice="siteReport" data-form-mode="mock"/);
  assert.match(h, /收件單位：<a[^>]*>資訊室<\/a>/);
  assert.match(h, /收件與用途說明/);
  assert.ok(!/data-fn="rights"/.test(h), '不收個資的表單不寫個資法權利');
  assert.match(h, /data-demo-banner/);
  assert.match(h, /data-sr-preview hidden/);
  assert.match(h, /href="tel:1922"/);
  assert.match(h, /data-sr-nopii/);
  assert.ok(!/<form[^>]*action=/.test(h), 'mock 沒有 action：不會整頁送出');
  assert.deepEqual(tpl.meta(ctx).scripts, ['/assets/js/site-report.js']);
  const live = { ...s, config: { ...s.config, forms: { ...s.config.forms, siteReport: { endpoint: 'https://forms.example.gov.tw/site-report', mode: 'post', receiver: 'unit.it' } } } };
  const h2 = str(tpl.render(makeCtx(live, 'zh-TW', { path: tpl.PATH })));
  assert.match(h2, /<form class="c-apply__form" data-sr-form data-form="site-report" novalidate action="https:\/\/forms\.example\.gov\.tw\/site-report" method="post">/);
  assert.match(h2, /data-form-mode="post"/);
  assert.ok(!/data-demo-banner/.test(h2));
  assert.match(h2, /forms\.example\.gov\.tw（疾管署的個資表單系統）/);
  for (const k of ['sitereport.title', 'sitereport.nopii', 'sitereport.err.note.personal', 'form.notice.purpose.siteReport', 'form.notice.t.nopii'])
    for (const L of Object.keys(STRINGS)) assert.ok(STRINGS[L][k], `${L} ${k}`);
});

test('dist：七種語言都有頁（vaxmap 7 語連結不會 404）；沒有個資欄位；只有本頁載入 site-report.js', (tc) => {
  if (!fs.existsSync(path.join(DIST, 'vaccines/sites/report/index.html'))) return tc.skip('dist 尚未建置');
  for (const d of LANG_DIRS) {
    const h = fs.readFileSync(path.join(DIST, d, 'vaccines/sites/report/index.html'), 'utf8');
    assert.match(h, /data-site-report/, d || 'zh');
    assert.match(h, /assets\/js\/site-report\.js/);
    const inputs = [...h.matchAll(/<(input|textarea|select)\b[^>]*>/g)].map((m) => m[0]).filter((x) => /data-sr-|name="(code|type|note)"/.test(x));
    for (const x of inputs) {
      assert.ok(!/type="(email|tel)"/.test(x), x);
      assert.ok(!/name="(name|email|phone|tel|mobile|idno)"/.test(x), x);
      assert.ok(!/autocomplete="(name|email|tel)/.test(x), x);
    }
    const names = new Set(inputs.map((x) => /name="([^"]+)"/.exec(x)?.[1]));
    assert.deepEqual([...names].sort(), ['code', 'note', 'type'], `${d || 'zh'} 只有三個欄位`);
  }
  const en = fs.readFileSync(path.join(DIST, 'en/vaccines/sites/report/index.html'), 'utf8');
  assert.match(en, /<html[^>]*lang="en"/);
  assert.match(en, /Information Management Office/);
  // 別的頁不載入；ui.js、答案引擎不 import
  assert.ok(!fs.readFileSync(path.join(DIST, 'vaccines/index.html'), 'utf8').includes('site-report.js'));
  assert.ok(!fs.readFileSync(path.join(ROOT, 'src/client/ui.js'), 'utf8').includes('site-report'));
  for (const f of fs.readdirSync(path.join(ROOT, 'src/client/answer'))) assert.ok(!fs.readFileSync(path.join(ROOT, 'src/client/answer', f), 'utf8').includes('site-report'), `answer/${f}`);
  // 瀏覽器端畫面文字一律 textContent；回報內容不存進瀏覽器
  const js = fs.readFileSync(path.join(ROOT, 'src/client/site-report.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.doesNotMatch(js, /localStorage|sessionStorage/);
  // 本頁字串不進每頁都載的語言檔
  assert.ok(!fs.readFileSync(path.join(DIST, 'assets/js/i18n.zh-TW.js'), 'utf8').includes('sitereport.'));
});

// ───────── 四、端到端 ─────────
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

test('端到端：預填＋顯示院所、錯誤摘要與 aria-invalid、mock 不連網只顯示預覽、post 送到端點顯示收件編號', async (tc) => {
  const page = 'vaccines/sites/report/index.html';
  if (!fs.existsSync(path.join(DIST, page))) return tc.skip('dist 尚未建置');
  if (distBasePath(DIST) !== '') return tc.skip("需要 BASE_PATH='' 的 dist");
  if (!fs.existsSync(PW) || !fs.existsSync(CHROME)) return tc.skip('沒有 Playwright／Chromium');
  const khh = path.join(DIST, 'v1/vaccine-sites/64000.json');
  if (!fs.existsSync(khh)) return tc.skip('沒有接種點快照');
  const site = JSON.parse(fs.readFileSync(khh, 'utf8')).data.sites[0];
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
    // ── mock ──
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await ctx.newPage();
    const errors = [];
    const foreign = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:')) foreign.push(r.url()); });
    await p.goto(`${base}/vaccines/sites/report/?code=${site.code}`, { waitUntil: 'networkidle' });
    assert.equal(await p.inputValue('#sr-code'), site.code, '?code= 預填');
    await p.waitForFunction((n) => document.querySelector('[data-sr-site]')?.textContent.includes(n), site.name, { timeout: 5000 });
    // 什麼都沒選就送出 ⇒ 錯誤摘要取得焦點、radio 標 aria-invalid
    await p.click('form[data-sr-form] button[type=submit]');
    await p.waitForSelector('[data-sr-errors]:not([hidden])');
    assert.equal(await p.evaluate(() => document.activeElement?.hasAttribute('data-sr-errors')), true, '摘要移焦');
    assert.equal(await p.getAttribute('input[name=type][value=address]', 'aria-invalid'), 'true');
    assert.match(await p.textContent('[data-sr-errors]'), /請選擇錯誤類型/);
    // 說明裡有 email ⇒ 擋下
    await p.check('input[name=type][value=phone]');
    await p.fill('#sr-note', '請回信到 someone@example.com');
    await p.click('form[data-sr-form] button[type=submit]');
    await p.waitForFunction(() => document.querySelector('#sr-note')?.getAttribute('aria-invalid') === 'true');
    assert.match(await p.textContent('#sr-note-e'), /email/);
    // 修正後送出 ⇒ 只顯示預覽，沒有任何對外連線
    await p.fill('#sr-note', '正確電話 07-555-2565');
    await p.click('form[data-sr-form] button[type=submit]');
    await p.waitForSelector('[data-sr-preview]:not([hidden])');
    const sent = JSON.parse(await p.textContent('[data-sr-preview-body]'));
    assert.deepEqual(sent.fields, { code: site.code, type: 'phone', note: '正確電話 07-555-2565' });
    assert.equal(sent.form, 'site-report');
    assert.match(await p.textContent('[data-sr-status]'), /資訊室/);
    assert.equal(await p.getAttribute('[data-sr-errors]', 'hidden'), '');
    assert.equal(await p.locator('[aria-invalid]').count(), 0);
    // 不合格的 ?code= 不預填
    await p.goto(`${base}/vaccines/sites/report/?code=%3Cb%3E`, { waitUntil: 'networkidle' });
    assert.equal(await p.inputValue('#sr-code'), '');
    assert.deepEqual(foreign, [], 'mock 模式不連任何外部網址');
    assert.deepEqual(errors, []);
    await ctx.close();

    // ── post：把資料島改成 post＋端點（等同 FORM_SITE_REPORT_ENDPOINT 建置），端點由 Playwright 攔截回收件編號 ──
    const EP = 'https://forms.example.gov.tw/site-report';
    const ctx2 = await browser.newContext();
    const bodies = [];
    await ctx2.route(`${base}/en/vaccines/sites/report/**`, async (r) => {
      const res = await r.fetch();
      const html = (await res.text()).replace('"mode":"mock","endpoint":""', `"mode":"post","endpoint":"${EP}"`);
      await r.fulfill({ response: res, body: html });
    });
    await ctx2.route(EP, async (r) => {
      const cors = { 'Access-Control-Allow-Origin': base, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type, Accept' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      bodies.push(JSON.parse(r.request().postData() || '{}'));
      return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ ok: true, receiptNo: 'SR-0001' }) });
    });
    const p2 = await ctx2.newPage();
    const errors2 = [];
    p2.on('pageerror', (e) => errors2.push(String(e)));
    await p2.goto(`${base}/en/vaccines/sites/report/?code=${site.code}`, { waitUntil: 'networkidle' });
    await p2.check('input[name=type][value=hours]');
    await p2.click('form[data-sr-form] button[type=submit]');
    await p2.waitForFunction(() => document.querySelector('[data-sr-status]')?.textContent.includes('SR-0001'), null, { timeout: 5000 });
    assert.equal(bodies.length, 1);
    assert.equal(bodies[0].form, 'site-report');
    assert.deepEqual(bodies[0].fields, { code: site.code, type: 'hours', note: '' });
    assert.ok(bodies[0].submissionId, '冪等鍵');
    assert.equal(await p2.inputValue('#sr-code'), '', '送出成功後清空');
    assert.deepEqual(errors2, []);
    await ctx2.close();
  } finally {
    await browser.close();
    srv.kill();
  }
});
