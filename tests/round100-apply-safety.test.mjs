// 第一百輪：線上申請的兩個送出安全問題。
//   #216 「無法確認收件」後重送沿用同一個 submissionId（假收件端驗收：只留一筆、回同一收件編號；內容改了才是新的一筆）。
//   #233 沒有 JavaScript／JS 沒載入成功時，申請與進度查詢表單安全停用（不讓個資以 GET 進網址），並給替代路徑。
// 說明：docs/online-apply.md §9、§10；ARCHITECTURE.md 101.2。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sendToEndpoint, fingerprintOf, submissionFor, keepForRetry } from '../src/client/form-post.js';
import { unlock } from '../src/client/online-apply.js';

/** 假收件端：以 submissionId 去重；mode 控制這一次怎麼回 */
function fakeEndpoint() {
  const cases = new Map();
  let n = 0;
  const ep = { cases, mode: 'ok', calls: 0 };
  ep.fetch = async (_url, init) => {
    ep.calls++;
    const body = JSON.parse(init.body);
    const json = (status, j) => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => {
        if (j === undefined) throw new Error('empty');
        return j;
      },
    });
    if (ep.mode === '429') return json(429, { ok: false });
    if (ep.mode === 'reject') return json(422, { ok: false, message: '欄位不完整' });
    let c = cases.get(body.submissionId);
    if (!c) {
      c = { receiptNo: `R-${++n}`, fields: body.fields };
      cases.set(body.submissionId, c);
    }
    if (ep.mode === 'lost') return json(200, undefined); // 已建案，但回覆是空白（代理伺服器、逾時）
    return json(200, { ok: true, receiptNo: c.receiptNo });
  };
  return ep;
}

/** 模擬頁面：與 online-apply.js 送出流程同一套（submissionFor → sendToEndpoint → keepForRetry） */
function page(ep) {
  let pending = null;
  return async (fields) => {
    const sub = submissionFor(pending, fingerprintOf(fields));
    const r = await sendToEndpoint('https://intake.example.test/forms', fields, { form: 'vicp', submissionId: sub.id }, { fetchFn: ep.fetch });
    pending = keepForRetry(r) ? sub : null;
    return r;
  };
}
const F = { name: '測試申請人', county: '臺北市', vaccine: 'MMR', secret: 'synthetic-only' };

test('#216 第一次已建案但回覆空白 ⇒ 不說已收到；原資料重送只留一筆、回同一收件編號', async () => {
  const ep = fakeEndpoint();
  const send = page(ep);
  ep.mode = 'lost';
  const r1 = await send(F);
  assert.equal(r1.ok, false);
  assert.equal(r1.error, 'unconfirmed');
  ep.mode = 'ok';
  const r2 = await send({ ...F });
  assert.equal(r2.ok, true);
  assert.equal(r2.submissionId, r1.submissionId, '同一份內容沿用同一個識別碼');
  assert.equal(ep.cases.size, 1, '收件端只有一筆');
  assert.equal(r2.receiptNo, 'R-1');
  // 已確認收到後，再送一次（例如使用者回上一頁又按）是新的一輪
  const r3 = await send(F);
  assert.notEqual(r3.submissionId, r1.submissionId);
});

test('#216 內容有實質變更 ⇒ 新的識別碼；欄位順序不同不算變更', async () => {
  const ep = fakeEndpoint();
  const send = page(ep);
  ep.mode = 'lost';
  const r1 = await send(F);
  const r2 = await send({ ...F, vaccine: 'HepB' });
  assert.notEqual(r2.submissionId, r1.submissionId, '改了內容是另一份申請');
  assert.equal(fingerprintOf({ a: '1', b: '2' }), fingerprintOf({ b: '2', a: '1' }));
  assert.notEqual(
    fingerprintOf({ a: '1' }, [{ field: 'f', name: 'x.pdf', size: 1 }]),
    fingerprintOf({ a: '1' }, [{ field: 'f', name: 'x.pdf', size: 2 }]),
    '附件換了也算變更',
  );
});

test('#216 429 與網路中斷沿用；明確拒絕（4xx）結束這一輪', async () => {
  const ep = fakeEndpoint();
  const send = page(ep);
  ep.mode = '429';
  const a = await send(F);
  assert.equal(a.status, 429);
  ep.mode = 'ok';
  const b = await send(F);
  assert.equal(b.submissionId, a.submissionId, '429 時收件端還沒處理，沿用無妨');
  assert.equal(ep.cases.size, 1);
  const ep2 = fakeEndpoint();
  const send2 = page(ep2);
  ep2.mode = 'reject';
  const c = await send2(F);
  assert.equal(c.error, 'http');
  assert.equal(c.status, 422);
  ep2.mode = 'ok';
  const d = await send2(F);
  assert.notEqual(d.submissionId, c.submissionId, '明確拒絕後重送是新的一筆');
  assert.equal(keepForRetry({ ok: false, error: 'network' }), true);
  assert.equal(keepForRetry({ ok: false, error: 'http', status: 503 }), true);
  assert.equal(keepForRetry({ ok: false, error: 'http', status: 400 }), false);
  assert.equal(keepForRetry({ ok: true }), false);
});

test('#216 頁面：線上申請與署長信箱都把 submissionId 交給 sendToEndpoint；結果不明的訊息不說失敗', () => {
  const oa = fs.readFileSync('src/client/online-apply.js', 'utf8');
  assert.match(oa, /sendToEndpoint\(cfg\.endpoint, fields, \{ form: cfg\.form, submissionId: sub\.id \}\)/);
  assert.match(oa, /系統會認出是同一份申請/);
  const fp = fs.readFileSync('src/client/form-post.js', 'utf8');
  assert.match(fp, /\{ form: form\.dataset\.form, submissionId: sub\.id \}/);
});

/* ───────── #233 ───────── */
test('#233 模板：申請與查詢表單沒有 action（不會整頁送出），欄位與按鈕預設停用，替代路徑預設顯示', () => {
  const src = fs.readFileSync('src/templates/public/online-apply.mjs', 'utf8');
  assert.doesNotMatch(src, /formAttrs/, '不再輸出 action／method（沒有 JS 時不整頁送出）');
  assert.match(src, /data-oa-step="\$\{i\}" id="oa-step-\$\{s\.key\}" disabled data-oa-lock>/);
  assert.match(src, /data-oa-submit disabled data-oa-lock>/);
  assert.match(src, /<fieldset class="c-oa-status__row" disabled data-oa-lock>/);
  assert.match(src, /<button type="submit" class="c-btn" disabled data-oa-lock>查詢進度<\/button>/);
  assert.match(src, /data-oa-nojs/);
});

test('#233 前端：設定讀不到或 post 模式沒端點就維持停用；初始化完才解鎖；教學模擬不發收件請求', () => {
  const src = fs.readFileSync('src/client/online-apply.js', 'utf8');
  assert.match(src, /catch \{ continue; \}/, '設定讀不到 ⇒ 不解鎖');
  assert.match(src, /if \(cfg\.mode === 'post' && !cfg\.endpoint\) continue;/);
  const tail = src.slice(src.lastIndexOf("if (typeof document !== 'undefined')"));
  assert.ok(tail.indexOf('unlock(') > tail.indexOf('initWizard('), '解鎖在初始化之後');
  // 模擬模式在 import('./form-post.js') 之前就 return：不會呼叫任何收件端
  const wiz = src.slice(src.indexOf("if (cfg.mode !== 'post')"), src.indexOf("await import('./form-post.js')"));
  assert.match(wiz, /return;\s*\}\s*const \{ sendToEndpoint/);
  assert.doesNotMatch(wiz, /fetch\(/);
  // unlock：假的 root
  const els = [{ disabled: true }, { disabled: true }];
  const notes = [{ hidden: false }];
  unlock(/** @type {any} */ ({ querySelectorAll: (sel) => (sel === '[data-oa-lock]' ? els : notes) }));
  assert.ok(els.every((e) => e.disabled === false));
  assert.equal(notes[0].hidden, true);
});

test('#233 建置結果（有 dist 才驗）：四頁每個欄位都在停用的 fieldset 裡、表單不帶 action、替代路徑在', (t) => {
  const pages = ['apply/archives-application/online', 'apply/vaccine-injury-compensation/online', 'apply/vaccine-injury-compensation/status', 'contact/survey'];
  const file = (p) => path.join('dist', p, 'index.html');
  if (!pages.every((p) => fs.existsSync(file(p)))) {
    t.skip('沒有 dist（先 npm run build）');
    return;
  }
  for (const p of pages) {
    const html = fs.readFileSync(file(p), 'utf8');
    const form = html.slice(html.indexOf('<form class="c-apply__form'), html.indexOf('</form>', html.indexOf('<form class="c-apply__form')));
    assert.doesNotMatch(form.slice(0, form.indexOf('>')), /\saction=|\smethod=/, `${p} 表單不帶 action/method`);
    // 每個 input／select／textarea 都要在一個帶 disabled data-oa-lock 的 fieldset 裡（選項組是巢狀 fieldset，往外找）
    for (const m of form.matchAll(/<(input|select|textarea)\b/g)) {
      const before = form.slice(0, m.index);
      const locks = [...before.matchAll(/<fieldset[^>]*\sdisabled data-oa-lock[^>]*>/g)];
      assert.ok(locks.length, `${p}：欄位前面要有停用的 fieldset`);
      const after = before.slice(locks[locks.length - 1].index);
      assert.ok((after.match(/<fieldset\b/g) ?? []).length > (after.match(/<\/fieldset>/g) ?? []).length, `${p}：位置 ${m.index} 的欄位不在停用的 fieldset 內`);
    }
    assert.match(html, /data-oa-nojs/);
    assert.match(html, /線上填寫目前無法使用/);
  }
});
