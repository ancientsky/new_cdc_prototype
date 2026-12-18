// 第九十八輪（#196）：預防接種受害救濟進度查詢的契約——不可推算的案號、查詢密碼、失敗鎖定、來源速率限制、稽核告警、結果只顯示階段。
// 說明：docs/online-apply.md §7；ARCHITECTURE.md 99.1。
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  VICP, CROCKFORD, VICP_CASE_RE, STATUS_LIMITS, DEMO_CASES, normalizeCaseNo, vicpCheckChar, isValidCaseNo, newVicpCaseNo, secretProblem,
  checkStatusQuery, createStatusLookup, demoLookup, validateStep, payloadOf, summaryRows, checkField, fieldOf,
} from '../src/client/online-apply-rules.js';
import { createVicpStatusService, hashSecret, verifySecret } from '../scripts/lib/vicp-status.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const rnd = (n) => crypto.randomBytes(n);

// 第一百一十四輪（ARCHITECTURE §114）：下一條測試用亂數案號，偶爾抽到 0、Z 相鄰而失敗（Luhn mod 32 抓不到 0↔Z 對調）。
// 這裡用固定案號窮舉所有字對，確定盲點「只有」0↔Z，不靠亂數運氣。
test('#196 案號檢查碼：相鄰對調只有 0↔Z 抓不到（Luhn mod N 已知盲點），其他 32×31 種字對全部抓到', () => {
  const missed = new Set();
  for (const pre of ['1150000', '115ABCD', '115Z9X']) {
    for (const a of CROCKFORD) {
      for (const b of CROCKFORD) {
        if (a === b) continue;
        if (vicpCheckChar(`${pre}${a}${b}K`) === vicpCheckChar(`${pre}${b}${a}K`)) missed.add([a, b].sort().join(''));
      }
    }
  }
  assert.deepEqual([...missed], ['0Z']);
  assert.match(read('docs/online-apply.md'), /`0` 與 `Z` 對調/);
});

test('#196 案號：亂數 8 碼＋檢查碼；不可依序推算；打錯一碼或相鄰對調都被檢查碼抓到', () => {
  const seen = new Set();
  for (let i = 0; i < 500; i++) {
    const no = newVicpCaseNo(115, rnd);
    assert.match(no, VICP_CASE_RE);
    assert.ok(isValidCaseNo(no), no);
    seen.add(no);
  }
  assert.equal(seen.size, 500, '不重複');
  const no = newVicpCaseNo(115, rnd);
  const body = no.slice(5, -2).replace(/-/g, '');
  // 任一字元換成別的字母 ⇒ 檢查碼不符
  for (let i = 3; i < body.length; i++) {
    for (const ch of CROCKFORD) {
      if (ch === body[i]) continue;
      const b = body.slice(0, i) + ch + body.slice(i + 1);
      assert.notEqual(vicpCheckChar(b), no.slice(-1), `第 ${i} 碼 ${body[i]}→${ch} 應被抓到`);
    }
  }
  // 相鄰兩字對調（不同字時）⇒ 檢查碼不符。唯一例外是 0 與 Z 對調：Luhn mod N 的已知盲點（同十進位 Luhn 的 09↔90），
  // 亂數案號約 1.4% 會碰到，#271 合併後的 main 建置曾因此失敗；下面另有一條測試把盲點釘住並窮舉其他所有字對。
  for (let i = 3; i < body.length - 1; i++) {
    if (body[i] === body[i + 1]) continue;
    if (body[i] + body[i + 1] === '0Z' || body[i] + body[i + 1] === 'Z0') continue;
    const b = body.slice(0, i) + body[i + 1] + body[i] + body.slice(i + 2);
    assert.notEqual(vicpCheckChar(b), no.slice(-1), `第 ${i}、${i + 1} 碼對調`);
  }
  // 寬鬆讀法：小寫、空白、O→0、I／L→1
  assert.equal(normalizeCaseNo(' vicp-115-7k3m-9qx2-o '), 'VICP-115-7K3M-9QX2-0');
  assert.ok(isValidCaseNo('vicp-115-7k3m-9qx2-o'));
  // 舊格式（流水號）不再接受
  assert.equal(isValidCaseNo('VICP-115-00012'), false);
  assert.deepEqual(checkStatusQuery({ caseNo: 'VICP-115-00012', secret: 'x' }), { caseNo: 'caseNo' });
  assert.deepEqual(checkStatusQuery({ caseNo: 'VICP-115-7K3M-9QX3-0', secret: 'x' }), { caseNo: 'caseNoCheck' }, '格式對但檢查碼不符：瀏覽器就擋，不送出、不算失敗次數');
  for (const k of Object.keys(DEMO_CASES)) assert.ok(isValidCaseNo(k), `示範案號 ${k} 要符合新格式與檢查碼`);
});

test('#196 申請表單：查詢密碼取代電話末 4 碼；強度、確認、與電話相同都擋；確認畫面不顯示、確認欄不送', () => {
  const names = VICP.steps.flatMap((s) => s.fields).map((f) => f.name);
  assert.ok(names.includes('secret') && names.includes('secretConfirm'));
  assert.ok(!JSON.stringify(VICP).includes('末 4 碼'), '不再提電話末 4 碼');
  assert.equal(fieldOf(VICP, 'secret').type, 'password');
  assert.equal(fieldOf(VICP, 'secret').autocomplete, 'new-password');
  assert.equal(secretProblem('short'), 'secretShort');
  assert.equal(secretProblem('aaaaaaaa'), 'secretWeak');
  assert.equal(secretProblem('12345678'), 'secretWeak');
  assert.equal(secretProblem('87654321'), 'secretWeak');
  assert.equal(secretProblem('0912345678', { tel: '0912-345-678' }), 'secretWeak');
  assert.equal(secretProblem('媽媽的花園2026'), null);
  assert.equal(checkField(fieldOf(VICP, 'secret'), 'abc'), 'secretShort');
  const i = VICP.steps.findIndex((s) => s.key === 'applicant');
  const base = { relation: 'self', name: '王小明', tel: '0912-345-678', secret: 'garden-rose-77', secretConfirm: 'garden-rose-77' };
  assert.deepEqual(validateStep(VICP, i, base), {});
  assert.deepEqual(validateStep(VICP, i, { ...base, secretConfirm: 'garden-rose-78' }), { secretConfirm: 'secretMismatch' });
  assert.deepEqual(validateStep(VICP, i, { ...base, secret: '0912345678', secretConfirm: '0912345678' }), { secret: 'secretWeak' });
  const p = payloadOf(VICP, base);
  assert.equal(p.secret, 'garden-rose-77', '密碼送給收件系統（HTTPS；收件端只存雜湊）');
  assert.ok(!('secretConfirm' in p), '確認欄不送');
  assert.ok(!summaryRows(VICP, base).some((r) => r.value.includes('garden-rose')), '確認畫面不顯示密碼');
});

test('#196 查詢核心：同一案號連續 5 次失敗鎖 15 分鐘；鎖定中密碼正確也不給；時間到可再查；成功後歸零', async () => {
  let t = Date.parse('2026-12-16T00:00:00Z');
  const events = [];
  const no = Object.keys(DEMO_CASES)[0];
  const look = createStatusLookup({ find: (k) => DEMO_CASES[k], verify: (c, s) => c?.secret === s, now: () => t, onEvent: (e) => events.push(e.type) });
  for (let k = 1; k <= 4; k++) assert.deepEqual(await look({ caseNo: no, secret: `bad-${k}` }), { ok: false });
  const locked = await look({ caseNo: no, secret: 'bad-5' });
  assert.equal(locked.error, 'locked');
  assert.equal(locked.retryAfter, 15 * 60);
  assert.equal((await look({ caseNo: no, secret: DEMO_CASES[no].secret })).error, 'locked', '鎖定中密碼正確也不給查');
  t += 15 * 60_000;
  const ok = await look({ caseNo: no, secret: DEMO_CASES[no].secret });
  assert.equal(ok.ok, true);
  assert.deepEqual(Object.keys(ok).sort(), ['bureau', 'caseNo', 'dates', 'ok', 'stage'], '結果只有階段，沒有備註');
  assert.deepEqual(events, ['fail', 'fail', 'fail', 'fail', 'lock', 'locked-attempt', 'success']);
});

test('#196 查詢核心：24 小時內累計 10 次失敗 ⇒ 鎖到滿 24 小時（lock-day，要通知申請人）', async () => {
  let t = 0;
  const events = [];
  const no = Object.keys(DEMO_CASES)[1];
  const look = createStatusLookup({ find: (k) => DEMO_CASES[k], verify: (c, s) => c?.secret === s, now: () => t, onEvent: (e) => events.push(e) });
  for (let round = 0; round < 2; round++) {
    for (let k = 0; k < 5; k++) await look({ caseNo: no, secret: 'nope-nope' });
    t += STATUS_LIMITS.caseLockMs;
  }
  const last = events.at(-1);
  assert.equal(last.type, 'lock-day');
  assert.equal(last.exists, true);
  const r = await look({ caseNo: no, secret: DEMO_CASES[no].secret });
  assert.equal(r.error, 'locked');
  assert.ok(r.retryAfter > 20 * 3600, `剩約 24 小時：${r.retryAfter}`);
});

test('#196 不透露案號是否存在：不存在的案號同樣計數、同樣鎖、同樣回應', async () => {
  const ghost = newVicpCaseNo(115, rnd);
  assert.ok(!DEMO_CASES[ghost]);
  const real = Object.keys(DEMO_CASES)[2];
  const a = [];
  const b = [];
  const look = createStatusLookup({ find: (k) => DEMO_CASES[k], verify: (c, s) => c?.secret === s });
  for (let k = 0; k < 6; k++) {
    a.push(await look({ caseNo: ghost, secret: 'wrong-guess' }));
    b.push(await look({ caseNo: real, secret: 'wrong-guess' }));
  }
  assert.deepEqual(a, b);
  // 瀏覽器示範用的就是同一個核心
  assert.deepEqual(await demoLookup({ caseNo: newVicpCaseNo(114, rnd), secret: 'whatever1' }), { ok: false });
});

test('#196 伺服器參考實作：scrypt 雜湊、來源速率限制 429、稽核不記密碼與完整案號、鎖定與列舉告警', async () => {
  const stored = hashSecret('garden-rose-77');
  assert.match(stored, /^scrypt\$16384\$8\$1\$/);
  assert.ok(!stored.includes('garden'));
  assert.equal(verifySecret(stored, 'garden-rose-77'), true);
  assert.equal(verifySecret(stored, 'garden-rose-78'), false);
  assert.equal(verifySecret('garbage', 'x'), false);

  const no = newVicpCaseNo(115, rnd);
  const cases = new Map([[no, { secretHash: stored, stage: 2, dates: ['2026-10-01', '2026-10-20', null, null, null], bureau: '新北市政府衛生局', note: '缺診斷證明' }]]);
  let t = Date.parse('2026-12-16T00:00:00Z');
  const audit = [];
  const svc = createVicpStatusService({ cases, now: () => t, audit: (e) => audit.push(e), auditSalt: 'test' });
  const ok = await svc.handle({ body: { caseNo: no.toLowerCase(), secret: 'garden-rose-77' }, ip: '203.0.113.9' });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { ok: true, caseNo: no, stage: 2, dates: cases.get(no).dates, bureau: '新北市政府衛生局' }, '不回 note');
  assert.equal(ok.headers['Cache-Control'], 'no-store');

  // 同一來源每分鐘 10 次：第 11 次 429＋Retry-After，且只告警一次
  const ip = '198.51.100.7';
  const res = [];
  for (let k = 0; k < 12; k++) res.push(await svc.handle({ body: { caseNo: newVicpCaseNo(115, rnd), secret: `guess-${k}-xx` }, ip }));
  assert.deepEqual(res.slice(0, 10).map((r) => r.status), Array(10).fill(200));
  assert.equal(res[10].status, 429);
  assert.ok(Number(res[10].headers['Retry-After']) > 0);
  assert.equal(audit.filter((e) => e.type === 'source-limited').length, 1);
  assert.ok(audit.some((e) => e.type === 'enumeration' && e.alert), '同一來源試很多不同案號 ⇒ 列舉告警');
  // IPv6 同一個 /64 視為同一來源（換位址繞不過）
  t += 60_000;
  for (let k = 0; k < 10; k++) await svc.handle({ body: { caseNo: no, secret: 'x' }, ip: `2001:db8:1:2::${k + 1}` });
  assert.equal((await svc.handle({ body: { caseNo: no, secret: 'x' }, ip: '2001:db8:1:2::ffff' })).status, 429);
  // 該案號已被連錯鎖住：告警事件有 alert，案號只留雜湊
  assert.ok(audit.some((e) => e.type === 'lock' && e.alert && e.exists === true));
  const dump = JSON.stringify(audit);
  assert.ok(!dump.includes(no) && !dump.includes('garden') && !dump.includes('guess-'), '稽核不記完整案號與密碼');
  assert.ok(!dump.includes('198.51.100.7'), '稽核不記原始 IP（只記雜湊）');
});

test('#196 查詢頁與前端：不顯示備註、欄位是查詢密碼、示範橫幅列新案號；契約文件寫明鎖定、限流、告警', () => {
  const js = read('src/client/online-apply.js');
  assert.ok(!/res-note|r\.note/.test(js), '前端不畫 note');
  assert.match(js, /error === 'locked'/);
  assert.match(js, /res\.status === 429/);
  const tpl = read('src/templates/public/online-apply.mjs');
  assert.match(tpl, /name="secret" type="password"/);
  assert.ok(!/電話末 4 碼|name="check"|data-oa-res-note/.test(tpl));
  assert.ok(!JSON.stringify(DEMO_CASES).includes('note'), '示範資料不再有醫療備註');
  const doc = read('docs/online-apply.md');
  for (const s of ['## 7.', '查詢密碼', '連續失敗 5 次', '15 分鐘', '429', '告警', '只顯示階段', 'Argon2id', 'scripts/lib/vicp-status.mjs']) assert.ok(doc.includes(s), `docs/online-apply.md 缺「${s}」`);
});
