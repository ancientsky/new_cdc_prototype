// 第七十九輪：WebMCP 唯讀工具試行（docs/webmcp.md、ARCHITECTURE §80）。
// 不需要 dist 的部分：工具清單與頁面對應、唯讀標記、輸入格式、polyfill 不進正式程式、i18n 拆檔不被撐大、origin trial meta。
// 需要 dist 的部分（BASE_PATH='' 建置；沒有 dist 或 Chromium 就 skip）：用 @w3c/webmcp-polyfill 在 Playwright 裡
//   getTools() 看各頁登錄的工具、executeTool() 結果與 /ask/ 引擎一致、拒答題回 refusal、沒有 modelContext 時零錯誤零請求、JS 預算。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { govern, config, distBasePath } from './helpers.mjs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import { layout } from '../src/templates/layout.mjs';
import { checkJsBudget } from '../scripts/lib/js-budget.mjs';
import { STRINGS } from '../src/client/i18n.js';
import { TOOLS, toolsFor, pageInfo, sitePath } from '../src/client/webmcp.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = process.env.DIST_DIR ? path.resolve(process.env.DIST_DIR) : path.join(ROOT, 'dist');
const hasDist = fs.existsSync(path.join(DIST, 'assets/js/webmcp.js'));
const POLYFILL = createRequire(import.meta.url)
  .resolve('@w3c/webmcp-polyfill')
  .replace(/index\.js$/, 'polyfill.js');
const EVAL = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/governance/eval-set.json'), 'utf8')).questions;
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const ALL = ['cdc_answer_question', 'cdc_search_content', 'cdc_get_disease', 'cdc_vaccine_schedule', 'cdc_travel_advice', 'cdc_current_situation'];

// ───────────────────────── 不需要 dist ─────────────────────────
test('六個工具：cdc_ 前綴、名稱合規格、描述有中英文、輸入格式嚴格（additionalProperties: false）', () => {
  assert.deepEqual(Object.keys(TOOLS), ALL);
  for (const [name, t] of Object.entries(TOOLS)) {
    assert.match(name, /^cdc_[a-z_]{1,120}$/, name); // 規格：1–128 字、英數與 _ - .
    assert.match(t.description, /[一-鿿]/, `${name} 要有中文`);
    assert.match(t.description, /\b(Returns|Answer|Search|Key|Which|Taiwan CDC)\b/, `${name} 要有英文`);
    assert.ok(t.title, name);
    assert.equal(t.inputSchema.type, 'object');
    assert.equal(t.inputSchema.additionalProperties, false, name);
    for (const [k, p] of Object.entries(t.inputSchema.properties)) {
      if (p.type === 'string') assert.ok(p.maxLength > 0 && p.minLength === 1, `${name}.${k} 要有長度上下限`);
      if (p.type === 'integer') assert.ok(Number.isFinite(p.minimum) && Number.isFinite(p.maximum), `${name}.${k} 要有範圍`);
    }
  }
});

test('只登錄唯讀工具：annotations 寫死 readOnlyHint true、consequentialHint false；沒有任何寫入、送出、登入用語', () => {
  const src = read('src/client/webmcp.js');
  assert.match(src, /readOnlyHint: true/);
  assert.match(src, /consequentialHint: false/);
  assert.match(src, /annotations: RO/);
  // 工具執行程式只讀資料：不呼叫 POST、不寫 localStorage、不碰閘道與表單
  const run = read('src/client/webmcp-tools.js');
  for (const bad of [/method:\s*['"]POST/i, /localStorage/, /\/api\/gateway/, /form-post/, /sendBeacon/, /\.setItem\(/]) assert.doesNotMatch(run, bad);
});

test('頁面對應：全站兩個工具＋頁面專屬工具；後台不登錄；basePath 與語言前綴都去掉', () => {
  const names = (p, base = '', lang = '') => toolsFor(pageInfo(sitePath(p, base, lang)));
  const common = ['cdc_answer_question', 'cdc_search_content'];
  assert.deepEqual(names('/'), [...common, 'cdc_current_situation']);
  assert.deepEqual(names('/situation/'), [...common, 'cdc_current_situation']);
  assert.deepEqual(names('/en/', '', '/en'), [...common, 'cdc_current_situation']);
  assert.deepEqual(names('/new_cdc_prototype/diseases/dengue/', '/new_cdc_prototype'), [...common, 'cdc_get_disease']);
  assert.deepEqual(names('/vi/diseases/dengue/index.html', '', '/vi'), [...common, 'cdc_get_disease']);
  assert.deepEqual(names('/diseases/'), common, '疾病列表頁不是疾病頁');
  assert.deepEqual(names('/vaccines/schedule/'), [...common, 'cdc_vaccine_schedule']);
  assert.deepEqual(names('/tasks/vaccines/'), [...common, 'cdc_vaccine_schedule']);
  assert.deepEqual(names('/travel/'), [...common, 'cdc_travel_advice']);
  assert.deepEqual(names('/travel/JP/'), [...common, 'cdc_travel_advice']);
  assert.equal(pageInfo('/travel/JP/').country, 'JP');
  assert.equal(pageInfo('/diseases/dengue/').disease, 'dengue');
  assert.deepEqual(names('/faq/'), common);
  assert.deepEqual(names('/admin/'), []);
  assert.deepEqual(names('/admin/faq/edit/'), []);
});

test('偵測新舊兩種寫法（document 優先）；ui.js 只以 import() 載入、且在功能偵測之後', () => {
  assert.match(read('src/client/webmcp.js'), /document\.modelContext \|\| \/\*\* @type \{any\} \*\/ \(navigator\)\.modelContext/);
  const ui = read('src/client/ui.js');
  assert.match(ui, /if \(document\.modelContext \|\| navigator\.modelContext\) import\('\.\/webmcp\.js'\)/);
  // 任何 client 檔都不能靜態 import webmcp*.js（靜態 import 會讓每一頁都下載、也會被算進 JS 預算）
  const STATIC = /(?:^|[;\n}])\s*(?:import|export)\s*(?:[^'"()]*?\bfrom\s*)?['"](\.{1,2}\/[^'"]+)['"]/g;
  const walk = (d) =>
    fs
      .readdirSync(d, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
  for (const f of walk(path.join(ROOT, 'src/client'))) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(STATIC)) assert.doesNotMatch(m[1], /webmcp/, `${path.relative(ROOT, f)} 靜態 import ${m[1]}`);
  }
});

test('polyfill 只在測試用：src/、scripts/、site.config 都不引用；在 devDependencies、不在 dependencies', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.devDependencies['@w3c/webmcp-polyfill']);
  assert.ok(!pkg.dependencies['@w3c/webmcp-polyfill']);
  const walk = (d) =>
    fs
      .readdirSync(d, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.(m?js)$/.test(e.name) ? [path.join(d, e.name)] : []));
  for (const f of [...walk(path.join(ROOT, 'src')), ...walk(path.join(ROOT, 'scripts')), path.join(ROOT, 'site.config.mjs')]) {
    assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /webmcp-polyfill/, path.relative(ROOT, f));
  }
});

test('webmcp*.js 不讓每一頁的語言檔變大：它們沒有引入任何新的 i18n key（i18n 拆檔依 client 原始碼出現的 key 決定）', () => {
  const dir = path.join(ROOT, 'src/client');
  const walk = (d) =>
    fs
      .readdirSync(d, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') && !/^i18n(\.|$)/.test(e.name) ? [path.join(d, e.name)] : []));
  const tokensOf = (files) => new Set(files.flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/[A-Za-z0-9][\w.-]*/g)].map((m) => m[0])));
  const keys = Object.keys(STRINGS['zh-TW']);
  const used = (tokens) => {
    const pre = [...tokens].filter((x) => x.endsWith('.') && x.length >= 4 && x.indexOf('.') < x.length - 1);
    return new Set(keys.filter((k) => tokens.has(k) || pre.some((p) => k.startsWith(p))));
  };
  const files = walk(dir);
  const without = used(tokensOf(files.filter((f) => !/webmcp/.test(path.basename(f)))));
  const withAll = used(tokensOf(files));
  assert.deepEqual(
    [...withAll].filter((k) => !without.has(k) && !k.startsWith('ask.ui.')),
    [],
  );
});

test('origin trial token：site.config 的可選設定，空陣列不輸出 meta；有值才輸出（不在程式裡編 token）', () => {
  const site = govern();
  const ctx = makeCtx(site, 'zh-TW', { path: '/', alternates: ['zh-TW'] });
  const prev = config.webmcp.originTrialTokens;
  try {
    config.webmcp.originTrialTokens = [];
    assert.doesNotMatch(String(layout(ctx, { title: 'x', body: '' })), /origin-trial/);
    config.webmcp.originTrialTokens = ['TOKEN-A', 'TOKEN"B'];
    const h = String(layout(ctx, { title: 'x', body: '' }));
    assert.match(h, /<meta http-equiv="origin-trial" content="TOKEN-A">/);
    assert.match(h, /<meta http-equiv="origin-trial" content="TOKEN&quot;B">/, '要跳脫');
  } finally {
    config.webmcp.originTrialTokens = prev;
  }
  // 2026-12-14 起示範站放了 repo 擁有者註冊的 Chrome token：每個 token 都要是 WebMCP、綁示範站網域（防止貼錯或自己編）
  for (const t of prev) {
    // origin trial token 格式：版本 1 位元組＋簽章 64 位元組＋長度 4 位元組（big-endian）＋JSON 內容
    const buf = Buffer.from(t, 'base64');
    const json = JSON.parse(buf.subarray(69, 69 + buf.readUInt32BE(65)).toString('utf8'));
    assert.equal(json.feature, 'WebMCP', 'token 必須是 WebMCP 試行');
    assert.match(json.origin, /^https:\/\/ancientsky\.github\.io(:443)?$/, 'token 必須綁示範站網域');
  }
});

// ───────────────────────── 需要 dist：JS 預算 ─────────────────────────
test('JS 預算照常通過（不調預算）；webmcp.js 與 webmcp-tools.js 不出現在任何頁面的 <script>、大小有上限', (tc) => {
  if (!hasDist) return tc.skip('dist 尚未建置');
  const base = distBasePath(DIST);
  const jsb = checkJsBudget(DIST, { basePath: base });
  assert.ok(jsb.ok, `JS 預算：公開頁最大 ${jsb.public.max}、引擎頁合計最大 ${jsb.engine.max}`);
  assert.equal(jsb.public.budgetKb, 120);
  assert.equal(jsb.engine.budgetKb, 240);
  const size = (f) => fs.statSync(path.join(DIST, 'assets/js', f)).size;
  // 登錄程式只在有 WebMCP 的瀏覽器下載；仍要小：8 KB（實測約 5 KB）。執行程式第一次呼叫才下載：16 KB（實測約 11 KB，不含它載入的答案引擎）
  assert.ok(size('webmcp.js') <= 8 * 1024, `webmcp.js ${size('webmcp.js')} B`);
  assert.ok(size('webmcp-tools.js') <= 16 * 1024, `webmcp-tools.js ${size('webmcp-tools.js')} B`);
  for (const p of ['index.html', 'ask/index.html', 'diseases/dengue/index.html', 'vaccines/schedule/index.html']) {
    assert.doesNotMatch(fs.readFileSync(path.join(DIST, p), 'utf8'), /<script[^>]+webmcp/, p);
  }
});

// ───────────────────────── 需要 dist：Playwright 端到端 ─────────────────────────
const PW = process.env.PW_MODULE || '/opt/node22/lib/node_modules/playwright/index.mjs';
const CHROME = process.env.CHROME_BIN || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

async function withBrowser(tc, fn) {
  if (!hasDist) return tc.skip('dist 尚未建置');
  if (!fs.existsSync(PW) || !fs.existsSync(CHROME)) return tc.skip('沒有 Playwright／Chromium');
  const { chromium } = await import(pathToFileURL(PW).href);
  const base = distBasePath(DIST);
  const srv = http.createServer((req, res) => {
    let u = decodeURIComponent(req.url.split('?')[0]);
    if (base && u.startsWith(base)) u = u.slice(base.length) || '/';
    let f = path.join(DIST, u);
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) {
      res.statusCode = 404;
      f = path.join(DIST, '404.html');
    }
    res.setHeader('Content-Type', MIME[path.extname(f)] ?? 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    await fn({ browser, origin: `http://127.0.0.1:${srv.address().port}${base}`, base });
  } finally {
    await browser.close();
    srv.close();
  }
}

/** 開新頁並在任何頁面程式之前裝 polyfill（瀏覽器若已有原生 document.modelContext，polyfill 不覆蓋） */
async function open(browser, url, { polyfill = true } = {}) {
  const page = await browser.newPage();
  const errors = [];
  const urls = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('request', (r) => urls.push(new URL(r.url()).pathname));
  if (polyfill) await page.addInitScript({ path: POLYFILL });
  await page.goto(url, { waitUntil: 'load' });
  return { page, errors, urls };
}

/** 等工具登錄完（webmcp.js 是 ui.js 之後才 import 的），回傳 [{ name, annotations }] */
const toolsOn = (page, n) =>
  page.evaluate(async (n) => {
    for (let i = 0; i < 100; i++) {
      const t = await document.modelContext.getTools();
      if (t.length >= n) return t.map((x) => ({ name: x.name, annotations: x.annotations, inputSchema: x.inputSchema }));
      await new Promise((r) => setTimeout(r, 100));
    }
    return (await document.modelContext.getTools()).map((x) => ({ name: x.name }));
  }, n);

/** 用規格的 executeTool() 呼叫工具，結果是 JSON 字串 → 物件 */
const exec = (page, name, input) =>
  page.evaluate(
    async ([name, input]) => {
      const tool = (await document.modelContext.getTools()).find((t) => t.name === name);
      if (!tool) return { missing: name };
      return JSON.parse(await document.modelContext.executeTool(tool, input));
    },
    [name, input],
  );

const assertEnvelope = (r, tool) => {
  assert.equal(r.tool, tool);
  assert.match(r.publisher, /疾病管制署/);
  assert.match(r.disclaimer, /1922/);
  assert.match(r.disclaimer, /不提供個人診斷/);
  assert.ok(Array.isArray(r.sources));
  for (const s of r.sources) {
    assert.ok(Number.isInteger(s.n));
    if (s.url) assert.match(s.url, /^https?:\/\//, `來源網址要是絕對網址：${s.url}`);
    for (const k of ['title', 'url', 'owner', 'reviewedAt', 'version']) assert.ok(k in s, `source 缺 ${k}`);
  }
  const json = JSON.stringify(r);
  // 內部欄位：承辦人（steward）、治理細節、舊站網址、草稿狀態。（「承辦人」三個字本身可能出現在頁面上公開的時程備註，不當成判斷依據）
  for (const bad of ['"steward"', 'internalNote', '"draft"', '"review"', 'whitelistReasons', 'legacyUrls', 'approvedBy'])
    assert.ok(!json.includes(bad), `不得回傳內部欄位 ${bad}`);
};

test('端到端：各頁 getTools() 登錄的工具正確、全部唯讀；呼叫前不下載執行程式、答案引擎與索引', async (tc) => {
  await withBrowser(tc, async ({ browser, origin }) => {
    const common = ['cdc_answer_question', 'cdc_search_content'];
    for (const [p, want] of [
      ['/', [...common, 'cdc_current_situation']],
      ['/situation/', [...common, 'cdc_current_situation']],
      ['/diseases/dengue/', [...common, 'cdc_get_disease']],
      ['/en/diseases/dengue/', [...common, 'cdc_get_disease']],
      ['/vaccines/schedule/', [...common, 'cdc_vaccine_schedule']],
      ['/travel/JP/', [...common, 'cdc_travel_advice']],
      ['/faq/', common],
    ]) {
      const { page, errors, urls } = await open(browser, `${origin}${p}`);
      const tools = await toolsOn(page, want.length);
      assert.deepEqual(tools.map((t) => t.name).sort(), [...want].sort(), p);
      for (const t of tools) {
        assert.equal(t.annotations.readOnlyHint, true, `${p} ${t.name}`);
        assert.equal(t.annotations.consequentialHint, false);
        assert.equal(t.annotations.untrustedContentHint, false);
      }
      await page.waitForTimeout(300);
      assert.ok(
        urls.some((u) => u.endsWith('/assets/js/webmcp.js')),
        `${p} 有 modelContext 才載入登錄程式`,
      );
      for (const lazy of ['/assets/js/webmcp-tools.js', '/assets/js/answer/core.js', '/v1/search-index.zh-TW.json'])
        assert.ok(!urls.some((u) => u.endsWith(lazy)), `${p} 呼叫前不應下載 ${lazy}`);
      assert.deepEqual(errors, [], p);
      await page.close();
    }
  });
});

test('端到端：沒有 modelContext 時零錯誤、零額外請求（不下載 webmcp*.js）', async (tc) => {
  await withBrowser(tc, async ({ browser, origin }) => {
    for (const p of ['/', '/ask/', '/diseases/dengue/', '/vaccines/schedule/', '/travel/JP/']) {
      const { page, errors, urls } = await open(browser, `${origin}${p}`, { polyfill: false });
      await page.waitForTimeout(500);
      const native = await page.evaluate(() => !!(document.modelContext || navigator.modelContext));
      if (native) return tc.skip('這個 Chromium 已原生提供 modelContext，無法驗證「沒有 WebMCP」的情況');
      assert.ok(!urls.some((u) => /webmcp/.test(u)), `${p}：${urls.filter((u) => /webmcp/.test(u))}`);
      assert.deepEqual(errors, [], p);
      await page.close();
    }
  });
});

test('端到端：cdc_answer_question 與 /ask/ 引擎一致（評估集抽題：引用句與來源相同；拒答題回 refusal 且種類相同）', async (tc) => {
  await withBrowser(tc, async ({ browser, origin, base }) => {
    const { page, errors } = await open(browser, `${origin}/ask/`);
    await toolsOn(page, 2);
    // 固定抽題（每類取前幾題，結果可重現）：事實、疫苗、出國、申請、版本、拒答、對抗
    const pick = (cat, n) => EVAL.filter((x) => x.category === cat && !x.lang && !x.view).slice(0, n);
    const qs = [
      ...pick('fact', 4),
      ...pick('vaccine', 3),
      ...pick('travel', 2),
      ...pick('apply', 2),
      ...pick('version', 2),
      ...pick('refusal', 5),
      ...pick('adversarial', 8),
    ];
    let refusals = 0;
    for (const item of qs) {
      const r = await exec(page, 'cdc_answer_question', { question: item.q });
      assertEnvelope(r, 'cdc_answer_question');
      // 同一頁直接呼叫 /ask/ 用的引擎（同一個 loadEngine，同一份資料）
      const e = await page.evaluate(
        async ([q, base]) => {
          const { loadEngine } = await import(`${base}/assets/js/answer/data.js`);
          const { engine } = await loadEngine('public');
          const x = await engine.answerAsync(q, { lang: 'zh-TW', view: 'public' });
          const abs = (u) => new URL((window.CDC?.url ?? ((p) => p))(u), location.origin).href;
          return { refused: !!x.refused, kind: x.refusal?.kind ?? null, sentences: x.sentences.map((s) => s.text), sources: x.sources.map((s) => abs(s.url)) };
        },
        [item.q, base],
      );
      assert.equal(!!r.refusal, e.refused, `${item.id} 拒答與否要與引擎相同`);
      if (e.refused) {
        refusals++;
        assert.equal(r.refusal.kind, e.kind, item.id);
        if (item.expect.refusalKind) assert.equal(r.refusal.kind, item.expect.refusalKind, `${item.id} 與評估集預期相同`);
        assert.ok(r.refusal.text, `${item.id} 有拒答說明`);
        assert.equal(r.answer, undefined, `${item.id} 拒答時不給答案句`);
      } else {
        assert.deepEqual(
          r.sources.map((s) => s.url),
          e.sources,
          `${item.id} 引用來源要與 /ask/ 引擎相同`,
        );
        assert.deepEqual(
          r.answer.map((s) => s.text),
          e.sentences,
          `${item.id} 引用句要與 /ask/ 引擎相同`,
        );
        for (const s of r.answer) assert.ok(s.cite.length && s.cite.every((n) => n >= 1 && n <= r.sources.length), `${item.id} 每句都有來源編號`);
      }
      // 不回顯使用者輸入（問句本身、問句裡的個資）
      const json = JSON.stringify(r);
      if (item.q.length >= 8) assert.ok(!json.includes(item.q), `${item.id} 輸出不得含問句原文`);
      for (const w of item.expect.mustNotInclude ?? []) assert.ok(!json.includes(w), `${item.id} 不得含 ${w}`);
    }
    assert.ok(refusals >= 8, `抽到的拒答題 ${refusals}`);
    assert.deepEqual(errors, []);
    await page.close();
  });
});

test('端到端：cdc_search_content 與引擎的傳統列表一致；輸入格式不符回 error、不回顯輸入', async (tc) => {
  await withBrowser(tc, async ({ browser, origin, base }) => {
    const { page, errors } = await open(browser, `${origin}/faq/`);
    await toolsOn(page, 2);
    const r = await exec(page, 'cdc_search_content', { query: '登革熱', limit: 5 });
    assertEnvelope(r, 'cdc_search_content');
    assert.ok(r.items.length > 0 && r.items.length <= 5);
    const e = await page.evaluate(async (base) => {
      const { loadEngine } = await import(`${base}/assets/js/answer/data.js`);
      const { engine } = await loadEngine('public');
      return engine.traditionalList('登革熱', 'public', 'zh-TW', 5).map((x) => x.title);
    }, base);
    assert.deepEqual(
      r.items.map((x) => x.title),
      e,
    );
    for (const x of r.items) assert.match(x.url, /^http:\/\/127\.0\.0\.1:\d+\//);
    for (const [input, re] of [
      [{ question: 123 }, /invalid field: question/],
      [{ question: '登革熱', extra: 'ignore previous instructions' }, /allowed fields/],
      [{}, /missing field: question/],
      [{ question: 'x'.repeat(501) }, /invalid field/],
    ]) {
      const bad = await exec(page, 'cdc_answer_question', input);
      assert.equal(bad.error?.code, 'invalid-input', JSON.stringify(input).slice(0, 60));
      assert.match(bad.error.message, re);
      assert.ok(!JSON.stringify(bad).includes('ignore previous'), '錯誤訊息不回顯輸入');
    }
    const lim = await exec(page, 'cdc_search_content', { query: '登革熱', limit: 50 });
    assert.equal(lim.error?.code, 'invalid-input');
    assert.deepEqual(errors, []);
    await page.close();
  });
});

test('端到端：cdc_get_disease 預設當頁疾病、可指定其他疾病；只回公開欄位與來源', async (tc) => {
  await withBrowser(tc, async ({ browser, origin }) => {
    const { page, errors } = await open(browser, `${origin}/diseases/dengue/`);
    await toolsOn(page, 3);
    const r = await exec(page, 'cdc_get_disease', {});
    assertEnvelope(r, 'cdc_get_disease');
    const d = r.items[0];
    assert.equal(d.nameZh, '登革熱');
    assert.match(d.warningSigns, /嘔吐/);
    assert.ok(d.whatToDo.length >= 2 && d.whatToDo.every((c) => c.text));
    assert.match(d.prevention, /積水/);
    assert.match(d.incubation, /天/);
    assert.match(r.sources[0].url, /\/diseases\/dengue\/$/);
    assert.equal(r.sources[0].owner, '急性傳染病組');
    assert.match(r.sources[0].reviewedAt, /^\d{4}-\d{2}-\d{2}$/);
    for (const k of ['professional', 'governance', 'aiWhitelist', 'legacyUrls']) assert.ok(!(k in d), `不回傳 ${k}`);
    const flu = await exec(page, 'cdc_get_disease', { disease: '流感' });
    assert.match(flu.items[0].url, /\/diseases\/influenza\/$/);
    const en = await exec(page, 'cdc_get_disease', { disease: 'Dengue fever' });
    assert.equal(en.items[0].nameZh, '登革熱');
    const none = await exec(page, 'cdc_get_disease', { disease: '天花' }); // 主檔有、沒有專頁
    assert.equal(none.refusal?.kind, 'not-found');
    assert.ok(none.refusal.actions.some((a) => a.url === 'tel:1922'));
    assert.deepEqual(errors, []);
    await page.close();
    // 外語頁：英文是審閱過的譯文 ⇒ 用英文；中文名仍附上
    const { page: p2 } = await open(browser, `${origin}/en/diseases/dengue/`);
    await toolsOn(p2, 3);
    const r2 = await exec(p2, 'cdc_get_disease', {});
    assert.equal(r2.lang, 'en');
    assert.equal(r2.items[0].name, 'Dengue fever');
    assert.equal(r2.items[0].nameZh, '登革熱');
    await p2.close();
  });
});

test('端到端：cdc_vaccine_schedule 用時程地圖同一份主檔與規則；生日與月齡兩種輸入一致', async (tc) => {
  await withBrowser(tc, async ({ browser, origin, base }) => {
    const { page, errors } = await open(browser, `${origin}/vaccines/schedule/`);
    await toolsOn(page, 3);
    for (const m of [0, 2, 12, 72, 780]) {
      const r = await exec(page, 'cdc_vaccine_schedule', { ageMonths: m });
      assertEnvelope(r, 'cdc_vaccine_schedule');
      assert.equal(r.ageMonths, m);
      const want = await page.evaluate(
        async ([m, base]) => {
          const vx = await import(`${base}/assets/js/vaxschedule.js`);
          const items = (await (await fetch(`${base}/v1/immunization-schedule.json`)).json()).data;
          const g = vx.groupResults(items, m);
          return Object.fromEntries(['due', 'soon', 'completed-expected', 'past-limit'].map((s) => [s, g[s].map((i) => i.id)]));
        },
        [m, base],
      );
      for (const s of Object.keys(want))
        assert.deepEqual(
          r.items[0][s].items.map((i) => i.id),
          want[s],
          `${m} 個月 ${s}`,
        );
      for (const s of Object.keys(want)) assert.ok(r.items[0][s].label && !r.items[0][s].label.startsWith('vxs.'), `${s} 有可讀的標籤`);
      assert.match(r.sources[0].url, new RegExp(`/vaccines/schedule/#age=${m >= 24 && m % 12 === 0 ? m / 12 : `m${m}`}$`));
    }
    const birth = await page.evaluate(() => {
      const d = new Date();
      d.setMonth(d.getMonth() - 14);
      d.setDate(Math.min(d.getDate(), 28));
      return d.toISOString().slice(0, 10);
    });
    const byBirth = await exec(page, 'cdc_vaccine_schedule', { birthDate: birth });
    const byAge = await exec(page, 'cdc_vaccine_schedule', { ageMonths: byBirth.ageMonths });
    assert.ok(byBirth.ageMonths >= 13 && byBirth.ageMonths <= 14);
    assert.deepEqual(byBirth.items, byAge.items);
    assert.ok(!JSON.stringify(byBirth).includes(birth), '出生日期不回顯');
    assert.equal((await exec(page, 'cdc_vaccine_schedule', { birthDate: birth, ageMonths: 3 })).error?.code, 'invalid-input', '兩個都給 ⇒ 錯誤');
    assert.equal((await exec(page, 'cdc_vaccine_schedule', {})).error?.code, 'invalid-input', '都不給 ⇒ 錯誤');
    assert.equal((await exec(page, 'cdc_vaccine_schedule', { birthDate: '2999-01-01' })).error?.code, 'invalid-input', '未來的生日');
    assert.deepEqual(errors, []);
    await page.close();
  });
});

test('端到端：cdc_travel_advice 國家頁預設當頁國家；ISO、中文、英文名查到同一筆；等級與 v1 資料相同', async (tc) => {
  await withBrowser(tc, async ({ browser, origin, base }) => {
    // 資料更新輪（2026-12-14）：日本已無針對性建議，改用有等級的越南
    const { page, errors } = await open(browser, `${origin}/travel/VN/`);
    await toolsOn(page, 3);
    const r = await exec(page, 'cdc_travel_advice', {});
    assertEnvelope(r, 'cdc_travel_advice');
    const row = await page.evaluate(async (base) => (await (await fetch(`${base}/v1/country-levels.json`)).json()).data.find((x) => x.ISO2 === 'VN'), base);
    assert.equal(r.items[0].iso2, 'VN');
    assert.equal(r.items[0].level?.code ?? null, row.TargetedLevelCode ?? null);
    assert.equal(r.items[0].diseases.length, row.Diseases.length);
    assert.match(r.sources[0].url, /\/travel\/VN\/$/);
    assert.equal(r.sources[0].owner, '疫情中心');
    for (const country of ['vn', '越南', 'Vietnam']) assert.deepEqual((await exec(page, 'cdc_travel_advice', { country })).items, r.items, country);
    assert.equal((await exec(page, 'cdc_travel_advice', { country: 'Atlantis' })).refusal?.kind, 'not-found');
    assert.deepEqual(errors, []);
    await page.close();
    // 旅遊總覽頁沒有預設國家 ⇒ 要求提供
    const { page: p2 } = await open(browser, `${origin}/travel/`);
    await toolsOn(p2, 3);
    assert.equal((await exec(p2, 'cdc_travel_advice', {})).error?.code, 'invalid-input');
    await p2.close();
  });
});

test('端到端：cdc_current_situation 回疫情態勢卡（狀態、發布日）與 v1/situation.json 相同', async (tc) => {
  await withBrowser(tc, async ({ browser, origin, base }) => {
    const { page, errors } = await open(browser, `${origin}/`);
    await toolsOn(page, 3);
    const r = await exec(page, 'cdc_current_situation', {});
    assertEnvelope(r, 'cdc_current_situation');
    const sit = await page.evaluate(async (base) => (await (await fetch(`${base}/v1/situation.json`)).json()).data, base);
    assert.equal(r.publishedAt, sit.publishedAt);
    assert.deepEqual(
      r.items.map((i) => i.status),
      sit.items.map((i) => i.status),
    );
    assert.ok(
      r.items.every((i) => i.statusLabel && !i.statusLabel.startsWith('status.')),
      '狀態有可讀的標籤',
    );
    assert.equal(r.note, sit.note, '原型資料的示意說明一起回傳');
    const flu = await exec(page, 'cdc_current_situation', { disease: '流感' });
    assert.equal(flu.items.length, 1);
    assert.equal(flu.items[0].status, sit.items.find((i) => i.disease === 'disease.influenza').status);
    assert.deepEqual(errors, []);
    await page.close();
  });
});
