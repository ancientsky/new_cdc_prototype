// 第九十八輪（Grokbot 第六批）資安：#193 問句個資不留在網址、#211 /subscribe/ 不在靜態主機探測 /api/health。
// 說明：docs/ask-search-llm.md §22、ARCHITECTURE.md 99.1。端到端部分需要 dist 與 Chromium，沒有就 skip。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PII_RULES, maskPII, hasMaskLabel, maskSearchQ } from '../src/client/pii-mask.js';
import * as text from '../src/client/answer/text.js';
import { gaSafeUrl } from '../src/client/consent.js';
import { detectBackend, LOOPBACK_HOST, createBrowserBackend } from '../src/client/subscribe.js';
import { t } from '../src/client/i18n.js';
import { distBasePath } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = process.env.DIST_DIR ? path.resolve(process.env.DIST_DIR) : path.join(ROOT, 'dist');
const hasDist = fs.existsSync(path.join(DIST, 'ask/index.html'));
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const RAW_ID = 'A123456789';
const RAW_MOBILE = '0912345678';
const Q = `我身分證${RAW_ID}，電話${RAW_MOBILE}，要查接種紀錄`;

// ───────── #193 純函式 ─────────
test('#193 maskSearchQ：?q= 的身分證與手機遮蔽，其他參數原樣；changed／masked 旗標', () => {
  const sp = new URLSearchParams({ q: Q, view: 'pro', disease: 'dengue' });
  const m = maskSearchQ(`?${sp}`);
  assert.equal(m.changed, true);
  assert.equal(m.masked, true);
  const out = new URLSearchParams(m.search);
  assert.equal(out.get('q'), '我身分證[身分證]，電話[電話]，要查接種紀錄');
  assert.equal(out.get('view'), 'pro');
  assert.equal(out.get('disease'), 'dengue');
  for (const s of [m.search, decodeURIComponent(m.search.replace(/\+/g, ' '))]) {
    assert.ok(!s.includes(RAW_ID) && !s.includes(RAW_MOBILE), `查詢字串不得留原文：${s}`);
  }
  // 沒有個資：不改寫、不提醒；沒有 q：不動
  assert.deepEqual(maskSearchQ('?q=登革熱').changed, false);
  assert.deepEqual(maskSearchQ('?q=登革熱').masked, false);
  assert.deepEqual(maskSearchQ('?hero=A'), { search: 'hero=A', changed: false, masked: false });
  // 首頁表單送出前已遮蔽 ⇒ 到 /ask/ 時原文不在，仍要提醒
  const pre = maskSearchQ(`?q=${encodeURIComponent('我叫[姓名]要查')}`);
  assert.equal(pre.changed, false);
  assert.equal(pre.masked, true);
});

test('#193 hasMaskLabel 由 PII_RULES 的標記產生（不另抄一份）', () => {
  for (const r of PII_RULES) assert.ok(hasMaskLabel(`x${r.label.replace('$1', '')}y`), r.kind);
  assert.equal(hasMaskLabel('登革熱症狀'), false);
  assert.equal(hasMaskLabel(maskPII(Q)), true);
});

test('#193 遮蔽規則只有一份：answer/text.js 轉匯出 pii-mask.js，不得自己定義 regex', () => {
  assert.equal(text.PII_RULES, PII_RULES, '同一個陣列物件');
  assert.equal(text.maskPII, maskPII);
  const src = read('src/client/answer/text.js');
  assert.ok(!/export const PII_RULES\s*=/.test(src), 'text.js 不得再定義 PII_RULES');
  assert.match(src, /from '\.\.\/pii-mask\.js'/);
});

test('#193 ui.js：載入時 replaceState、送出前 capture 遮蔽，且在改語言切換連結之前', () => {
  const src = read('src/client/ui.js');
  assert.match(src, /from '\.\/pii-mask\.js'/);
  const iReplace = src.indexOf('history.replaceState(history.state');
  const iLang = src.indexOf("a[data-lang-path][data-same=\"1\"]");
  const iParams = src.indexOf('const params = new URLSearchParams(location.search)');
  assert.ok(iReplace > 0 && iReplace < iLang && iReplace < iParams, '遮蔽必須在讀 params、改語言連結之前');
  assert.match(src, /addEventListener\('submit',[\s\S]{0,200}input\[name="q"\][\s\S]{0,200}maskPII[\s\S]{0,200}\}, true\)/, 'submit 要在 capture 階段遮蔽');
});

test('#193 答案頁模板有遮蔽提醒；全文搜尋連結用引擎已遮蔽的 r.query', () => {
  const tpl = read('src/templates/public/ask.mjs');
  assert.match(tpl, /data-pii-notice role="status" hidden>\$\{t\('ask\.piiMasked'\)\}/);
  for (const lang of ['zh-TW', 'en', 'ja', 'tl', 'vi', 'id', 'th']) assert.ok(t(lang, 'ask.piiMasked') !== 'ask.piiMasked', lang);
  assert.match(read('src/client/answer/ui.js'), /fullTextLink\(r\.query \?\? lastQ\)/);
});

test('#193 GA4：page_location／page_referrer 拿掉 q，其他參數保留', () => {
  assert.equal(gaSafeUrl(`https://www.cdc.gov.tw/ask/?q=${encodeURIComponent(Q)}&view=pro#a`), 'https://www.cdc.gov.tw/ask/?view=pro#a');
  assert.equal(gaSafeUrl('https://www.cdc.gov.tw/diseases/dengue/'), 'https://www.cdc.gov.tw/diseases/dengue/');
  assert.equal(gaSafeUrl(''), '', 'document.referrer 空字串');
  // 第一百輪（#217）：載入改由 applyConsent(choice, id, { w, d }) 負責，window／document 改成可注入（行為測試見 round100-consent-sync）
  assert.match(read('src/client/consent.js'), /gtag\('config', id, \{ page_location: gaSafeUrl\(w\.location\?\.href \?\? ''\), page_referrer: gaSafeUrl\(d\.referrer\) \}\)/);
});

// ───────── #211 ─────────
test('#211 detectBackend：非本機主機（GitHub Pages）完全不送 /api/health；本機才探測', async () => {
  const mk = () => createBrowserBackend({ storage: { getItem: () => null, setItem() {} }, linksFor: () => ({}) });
  let calls = 0;
  const fetchFn = async () => { calls++; return { ok: true, json: async () => ({ service: 'cdc-prototype-subscriptions' }) }; };
  for (const hostname of ['ancientsky.github.io', 'www.cdc.gov.tw', 'example.localhost.evil.test', '127.0.0.1.nip.io']) {
    assert.equal((await detectBackend({ fetchFn, makeBrowser: mk, hostname })).kind, 'mock-browser', hostname);
  }
  assert.equal(calls, 0, '靜態主機上不得發出任何探測請求（避免主控台 404）');
  for (const hostname of ['localhost', '127.0.0.1', '[::1]']) {
    assert.ok(LOOPBACK_HOST.test(hostname));
    assert.equal((await detectBackend({ fetchFn, makeBrowser: mk, hostname })).kind, 'mock-http', hostname);
  }
  assert.equal(calls, 3);
});

// ───────── #193 端到端 ─────────
const PW = process.env.PW_MODULE || '/opt/node22/lib/node_modules/playwright/index.mjs';
const CHROME = process.env.CHROME_BIN || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml' };

async function withPage(tc, fn) {
  if (!hasDist) return tc.skip('dist 尚未建置');
  if (!fs.existsSync(PW) || !fs.existsSync(CHROME)) return tc.skip('沒有 Playwright／Chromium');
  const { chromium } = await import(pathToFileURL(PW).href);
  const base = distBasePath(DIST);
  const requested = [];
  const srv = http.createServer((req, res) => {
    requested.push(req.url);
    let u = decodeURIComponent(req.url.split('?')[0]);
    if (base && u.startsWith(base)) u = u.slice(base.length) || '/';
    let f = path.join(DIST, u);
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) { res.statusCode = 404; f = path.join(DIST, '404.html'); }
    res.setHeader('Content-Type', MIME[path.extname(f)] ?? 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${srv.address().port}${base}`;
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    const page = await (await browser.newContext()).newPage();
    await fn({ page, origin, requested });
  } finally { await browser.close(); srv.close(); }
}
const noRaw = (s, what) => assert.ok(!s.includes(RAW_ID) && !s.includes(RAW_MOBILE), `${what} 不得含原文`);

test('#193 端到端：/ask/?q=（含身分證、手機）⇒ 網址列、語言切換、全文搜尋連結都只剩遮蔽版，顯示提醒', async (tc) => {
  await withPage(tc, async ({ page, origin }) => {
    await page.goto(`${origin}/ask/?q=${encodeURIComponent(Q)}`);
    await page.waitForSelector('[data-fulltext]', { timeout: 30000 });
    noRaw(decodeURIComponent(page.url()), 'location.href');
    noRaw(await page.content(), '渲染後 HTML');
    const hrefs = await page.$$eval('a[href]', (a) => a.map((x) => decodeURIComponent(x.getAttribute('href'))));
    noRaw(hrefs.join('\n'), '所有連結');
    assert.ok(hrefs.some((h) => h.includes('[身分證]') && /\/en\/ask\/|\/ja\/ask\//.test(h)), '語言切換仍帶遮蔽後的問句');
    assert.equal(await page.isVisible('[data-pii-notice]'), true, '顯示個資提醒');
    noRaw(await page.inputValue('#ask-q'), '問題框');
  });
});

test('#193 端到端：首頁問題框送出含個資的問句 ⇒ 送到伺服器的請求就已遮蔽', async (tc) => {
  await withPage(tc, async ({ page, origin, requested }) => {
    await page.goto(`${origin}/`);
    const input = page.locator('form[role="search"] input[name="q"]').first();
    await input.fill(Q);
    await Promise.all([page.waitForURL(/\/ask\//), input.press('Enter')]);
    noRaw(decodeURIComponent(page.url()), '送出後的網址');
    noRaw(requested.map((u) => decodeURIComponent(u)).join('\n'), '伺服器收到的請求');
  });
});
