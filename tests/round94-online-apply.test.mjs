// 第九十四輪：線上申請（檔案應用、救濟申請與進度查詢、署長信箱滿意度問卷）＋ GA4 同意模式（INT-17）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SPECS, ARCHIVES, VICP, SURVEY, checkField, validateStep, validateAll, valuesFrom, payloadOf, summaryRows, bureauOf, checkStatusQuery, demoLookup, stageView, messageOf, PERSONAL_RE } from '../src/client/online-apply-rules.js';
import { storedChoice, consentParams } from '../src/client/consent.js';
import { analyticsSetting, analyticsErrors, analyticsOrigins } from '../scripts/lib/analytics.mjs';
import { securityHeaders } from '../scripts/lib/emit-headers.mjs';
import { FORM_KEYS, formErrors } from '../scripts/lib/forms.mjs';
import { config } from '../site.config.mjs';
import { ROUTES } from '../src/templates/public/online-apply.mjs';
import { govern } from './helpers.mjs';

const site = govern('2026-12-15');
const today = '2026-12-15';

test('四張表單都登記在表單端點設定，預設原型模擬、設定沒有矛盾', () => {
  for (const k of ['archivesApply', 'vicpApply', 'vicpStatus', 'mailboxSurvey']) {
    assert.ok(FORM_KEYS.includes(k), k);
    assert.ok(config.forms[k].receiver, `${k} 要有收件單位`);
  }
  assert.deepEqual(formErrors(config), []);
});

test('欄位檢查：必填、格式、日期不能晚於今天、自由欄位擋身分證號', () => {
  const f = (name) => SPECS.vicp.steps.flatMap((s) => s.fields).find((x) => x.name === name);
  assert.equal(checkField(f('vaccinatedAt'), '2030-01-01', { today }), 'future');
  assert.equal(checkField(f('vaccinatedAt'), '2026-11-02', { today }), null);
  assert.equal(checkField(f('tel'), '02-23959825'), null);
  assert.equal(checkField(f('tel'), '0912-345-678'), null);
  assert.equal(checkField(f('tel'), '123'), 'tel');
  assert.equal(checkField(f('email'), ''), null, '救濟申請的電子郵件選填');
  assert.equal(checkField(f('symptoms'), '發燒，身分證 A123456789'), 'personal');
  assert.equal(checkField(f('relation'), ''), 'choose');
  assert.ok(PERSONAL_RE.test('健保卡 000012345678'));
  assert.match(messageOf(VICP, 'vaccinatedAt', 'future'), /接種日期不能晚於今天/);
});

test('檔案列：表單欄位 items_title_N 組成陣列、略過空列；至少一筆；選「其他」目的要說明', () => {
  const v = valuesFrom([['items_title_1', 'SARS 會議紀錄'], ['items_ref_1', ''], ['items_title_2', ''], ['items_ref_2', ''], ['items_title_3', '流感計畫'], ['items_ref_3', 'A-1'], ['method', 'copy'], ['purpose', 'other']]);
  assert.deepEqual(v.items, [{ title: 'SARS 會議紀錄', ref: '' }, { title: '流感計畫', ref: 'A-1' }]);
  assert.deepEqual(validateStep(ARCHIVES, 0, v), { purposeNote: 'required' });
  assert.deepEqual(validateStep(ARCHIVES, 0, { ...v, items: [] , purposeNote: 'x' }), { items: 'rows' });
  assert.deepEqual(validateStep(ARCHIVES, 0, { ...v, items: [{ title: '', ref: 'A-2' }], purposeNote: 'x' }), { items: 'rows' }, '只填檔號沒填名稱不行');
});

test('送出內容只含規格欄位；確認清單顯示選項文字；全表檢查回傳第一個有錯的步驟', () => {
  const v = { items: [{ title: 'SARS 會議紀錄', ref: '' }], method: 'read', purpose: 'research', name: '王小明', role: 'self', email: 'a@b.tw', tel: '02-23959825', agree: 'yes', evil: '<script>' };
  assert.equal(validateAll(ARCHIVES, v, { today }).step, -1);
  const p = payloadOf(ARCHIVES, v);
  assert.equal(p.evil, undefined);
  assert.equal(p.agree, true);
  assert.deepEqual(p.items, [{ title: 'SARS 會議紀錄', ref: '' }]);
  const rows = summaryRows(ARCHIVES, v);
  assert.ok(rows.some((r) => r.label === '應用方式' && r.value === '閱覽、抄錄'));
  assert.equal(validateAll(ARCHIVES, { ...v, email: 'x' }, { today }).step, 1);
  assert.equal(validateAll(ARCHIVES, { ...v, agree: '' }, { today }).step, 2);
});

test('滿意度問卷不收個資：沒有姓名、電話、電子郵件欄位', () => {
  const names = SURVEY.steps.flatMap((s) => s.fields).map((f) => f.name);
  for (const n of ['name', 'tel', 'email']) assert.ok(!names.includes(n));
  assert.deepEqual(Object.keys(validateStep(SURVEY, 0, {})).sort(), ['attitude', 'clarity', 'solved', 'speed']);
});

test('救濟：縣市 → 收件衛生局；進度查詢檢查與示範案件（查不到與密碼不符回同一句）', async () => {
  assert.equal(bureauOf('花蓮縣'), '花蓮縣政府衛生局');
  assert.equal(bureauOf('連江縣'), '連江縣衛生福利局');
  // 第九十八輪（#196）：案號改成亂數＋檢查碼、第二道驗證改成查詢密碼（細節：tests/round98-sec-apply.test.mjs）
  assert.deepEqual(checkStatusQuery({ caseNo: 'vicp-115-7k3m-9qx2-0', secret: 'demo-taipei-1120' }), {});
  assert.deepEqual(Object.keys(checkStatusQuery({ caseNo: '115-12', secret: '' })), ['caseNo', 'secret']);
  assert.deepEqual(await demoLookup({ caseNo: 'VICP-115-H4TB-2WZE-M', secret: 'wrong-password' }), { ok: false });
  assert.deepEqual(await demoLookup({ caseNo: 'VICP-115-0000-0000-0', secret: 'demo-taipei-1120' }), { ok: false });
  const r = await demoLookup({ caseNo: 'vicp-115-h4tb-2wze-m', secret: 'demo-kaohsiung-0803' });
  assert.deepEqual(stageView(r).map((s) => s.state), ['done', 'done', 'done', 'current', 'todo']);
  assert.deepEqual(stageView(await demoLookup({ caseNo: 'VICP-114-R8NC-5JPA-C', secret: 'demo-taichung-1002' })).map((s) => s.state), ['done', 'done', 'done', 'done', 'done']);
});

test('頁面：四個路由只出中文版；服務頁的線上申請按鈕與表單連結指向這些路由', () => {
  assert.equal(Object.keys(ROUTES).length, 4);
  const vicp = site.byId.get('service.vaccine-injury-compensation');
  assert.equal(vicp.applyUrl, '/apply/vaccine-injury-compensation/online/');
  assert.ok(vicp.forms.some((f) => f.href === '/apply/vaccine-injury-compensation/status/'));
  const arch = site.byId.get('service.archives-application');
  assert.equal(arch.status, 'published');
  assert.equal(arch.verification.status, 'pending');
  for (const r of Object.values(ROUTES)) if (r.service) assert.ok(site.byId.get(r.service), r.service);
});

test('GA4：預設關閉（不加任何 CSP 來源）；設了編號才開 googletagmanager；編號格式錯建置報錯', () => {
  assert.equal(analyticsSetting({}).active, 'off');
  assert.equal(analyticsSetting({ analytics: { consentDemo: 'on' } }).active, 'demo');
  assert.deepEqual(analyticsSetting({ analytics: { ga4Id: 'G-ABC1234' } }), { active: 'ga4', id: 'G-ABC1234' });
  assert.equal(analyticsErrors({ analytics: { ga4Id: 'UA-123' } }).length, 1);
  const off = securityHeaders({ analytics: analyticsOrigins({}) })['Content-Security-Policy'];
  assert.ok(!/googletagmanager/.test(off));
  const on = securityHeaders({ analytics: analyticsOrigins({ analytics: { ga4Id: 'G-ABC1234' } }) })['Content-Security-Policy'];
  assert.match(on, /script-src 'self' 'wasm-unsafe-eval' https:\/\/www\.googletagmanager\.com/);
  assert.match(on, /connect-src [^;]*https:\/\/\*\.google-analytics\.com/);
});

test('同意模式：廣告一律拒絕；版本變了要重新詢問；consent.js 很小', () => {
  assert.deepEqual(consentParams('granted'), { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  assert.equal(consentParams('denied').analytics_storage, 'denied');
  const mem = (v) => ({ getItem: () => v });
  assert.equal(storedChoice(mem(JSON.stringify({ choice: 'granted', version: '2026-12' })), '2026-12'), 'granted');
  assert.equal(storedChoice(mem(JSON.stringify({ choice: 'granted', version: '2026-01' })), '2026-12'), null);
  assert.equal(storedChoice(mem('not json'), '2026-12'), null);
  assert.ok(fs.statSync('src/client/consent.js').size < 4096 * 2, '原始碼含註解，壓縮後約 1.8 KB');
  const layout = fs.readFileSync('src/templates/layout.mjs', 'utf8');
  assert.match(layout, /consentOn \? raw\(`<script type="module">import\(/, '只有統計開啟時才輸出載入程式');
});
