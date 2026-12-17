// 第一百零七輪：電子報名單管理（/admin/newsletter/、閘道 /api/gateway/newsletter/*）。
// 規則（遮罩、停寄、匯出）、閘道的角色與稽核、與訂閱模擬後端共用同一份資料、頁面不含任何訂閱者資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {
  newsletterSummary, adminRow, findByEmail, suppressSubscriber, exportTable, textProblem, filterSubscribers, cleanFilter,
  canViewNewsletter, canExportNewsletter, NEWSLETTER_ROLES,
} from '../src/client/newsletter-admin-rules.js';
import { PAGE_RULES, AUDIT_EVENTS } from '../src/client/admin/auth-rules.js';
import { ACTION_LABEL } from '../src/client/admin/audit-rules.js';
import { NAV } from '../src/templates/admin/_partials.mjs';
import { SUBSCRIBE_STORE_KEY } from '../src/client/subscribe-rules.js';
import { createHeaderAuth } from '../scripts/lib/gateway/auth.mjs';
import { createValidator } from '../scripts/lib/gateway/validate-item.mjs';
import { createLocalGit } from '../scripts/lib/gateway/git-local.mjs';
import { createGatewayApi } from '../scripts/lib/gateway/index.mjs';
import { createSubscriptionApi, readSubscriptions } from '../scripts/lib/subscribe-mock.mjs';

const NOW = Date.parse('2026-12-17T08:00:00Z');
const iso = (daysAgo) => new Date(NOW - daysAgo * 864e5).toISOString();
const sample = () => ({
  version: 1,
  subscriptions: [
    { id: 's1', email: 'alice@example.com', status: 'confirmed', topics: ['news', 'situation'], frequency: 'instant', lang: 'zh-TW', createdAt: iso(40), confirmedAt: iso(40), updatedAt: iso(40), manageToken: '11111111-1111-4111-8111-111111111111', confirmToken: null },
    { id: 's2', email: 'bob@example.org', status: 'confirmed', topics: ['news'], frequency: 'weekly', lang: 'en', createdAt: iso(3), confirmedAt: iso(3), updatedAt: iso(3), manageToken: '22222222-2222-4222-8222-222222222222', confirmToken: null },
    { id: 's3', email: 'carol@example.net', status: 'pending', topics: ['careers'], frequency: 'weekly', lang: 'zh-TW', createdAt: iso(1), updatedAt: iso(1), manageToken: '33333333-3333-4333-8333-333333333333', confirmToken: '44444444-4444-4444-8444-444444444444' },
    { id: 's4', email: 'dave@example.com', status: 'unsubscribed', topics: [], createdAt: iso(90), unsubscribedAt: iso(10), updatedAt: iso(10), manageToken: '55555555-5555-4555-8555-555555555555', confirmToken: null },
  ],
});

test('規則：統計只算數字、主題／頻率／語言只算已確認；近 30 天新增與退訂', () => {
  const s = newsletterSummary(sample().subscriptions, NOW);
  assert.deepEqual(s.byStatus, { confirmed: 2, pending: 1, unsubscribed: 1 });
  assert.equal(s.byTopic.news, 2);
  assert.equal(s.byTopic.careers, 0, '待確認的不算');
  assert.deepEqual(s.byFrequency, { instant: 1, weekly: 1 });
  assert.deepEqual(s.byLang, { 'zh-TW': 1, en: 1 });
  assert.deepEqual(s.last30, { confirmed: 1, unsubscribed: 1 });
  assert.doesNotMatch(JSON.stringify(s), /@/);
});

test('規則：後台的一列只有遮罩信箱，沒有任何 token；篩選與排序', () => {
  const r = adminRow(sample().subscriptions[0]);
  assert.equal(r.email, 'a***@example.com');
  const j = JSON.stringify(r);
  assert.doesNotMatch(j, /alice@|1111-4111|Token/);
  const list = filterSubscribers(sample().subscriptions, { topic: 'news' });
  assert.deepEqual(list.map((x) => x.id), ['s2', 's1'], '最近異動的在前');
  assert.deepEqual(cleanFilter({ status: 'x', topic: 'news' }), { status: '', topic: 'news' });
});

test('規則：依信箱查詢不分大小寫；格式不對回 invalid', () => {
  assert.equal(findByEmail(sample().subscriptions, '  Alice@Example.COM ').sub.id, 's1');
  assert.equal(findByEmail(sample().subscriptions, 'nobody@example.com').sub, null);
  assert.equal(findByEmail(sample().subscriptions, 'not-an-email').error, 'invalid');
});

test('規則：停寄要有效原因；「其他」要附註；附註不能有信箱或電話；冪等；清掉主題與確認 token', () => {
  const d = sample();
  assert.equal(suppressSubscriber(d, { id: 'nope', reason: 'bounce' }).error, 'notfound');
  assert.deepEqual(suppressSubscriber(d, { id: 's1', reason: 'x' }).fields, { reason: 'invalid' });
  assert.equal(suppressSubscriber(d, { id: 's1', reason: 'other' }).fields.note, 'required');
  assert.equal(suppressSubscriber(d, { id: 's1', reason: 'owner-request', note: '請寄到 a@b.com' }).fields.note, 'pii');
  assert.equal(suppressSubscriber(d, { id: 's1', reason: 'owner-request', note: '來電 0912-345-678' }).fields.note, 'pii');
  const r = suppressSubscriber(d, { id: 's1', reason: 'owner-request', note: '12/17 來信要求', by: 'demo-004', at: iso(0) });
  assert.equal(r.ok, true);
  const s1 = d.subscriptions[0];
  assert.deepEqual([s1.status, s1.topics.length, s1.suppressReason, s1.suppressedBy], ['unsubscribed', 0, 'owner-request', 'demo-004']);
  assert.equal(r.row.suppress.reason, 'owner-request');
  assert.equal(suppressSubscriber(d, { id: 's1', reason: 'bounce' }).already, true);
  assert.equal(s1.suppressReason, 'owner-request', '冪等：第二次不覆寫');
  assert.equal(textProblem('a'.repeat(201)), 'too_long');
});

test('規則：匯出只有已確認的人、可依主題；角色', () => {
  const t = exportTable(sample().subscriptions);
  assert.deepEqual(t[0], ['信箱', '主題', '頻率', '信件語言', '確認時間']);
  assert.deepEqual(t.slice(1).map((r) => r[0]).sort(), ['alice@example.com', 'bob@example.org']);
  assert.equal(exportTable(sample().subscriptions, { topic: 'situation' }).length, 2);
  assert.equal(canViewNewsletter(['editor', 'reviewer']), false);
  assert.equal(canViewNewsletter(['chief-editor']), true);
  assert.equal(canExportNewsletter(['chief-editor']), false);
  assert.equal(canExportNewsletter(['platform']), true);
});

test('後台頁：在選單、頁面規則與閘道同一組角色；稽核事件有中文名稱', () => {
  assert.ok(NAV.some((n) => n.key === 'newsletter' && n.href === '/admin/newsletter/'));
  assert.deepEqual(PAGE_RULES.newsletter, NEWSLETTER_ROLES);
  for (const k of ['newsletter-view', 'newsletter-lookup', 'newsletter-suppress', 'newsletter-export']) {
    assert.ok(AUDIT_EVENTS.includes(k), k);
    assert.ok(ACTION_LABEL[k], k);
  }
  assert.equal(SUBSCRIBE_STORE_KEY, 'cdc.subscribe.mock.v1', '改鍵名＝示範站上所有人的模擬訂閱消失，要同步改 storage-keys.json');
});

/* ───────── 閘道 ───────── */
const WHO = {
  editor: { 'X-Remote-User': 'CDC\\demo-001', 'X-Remote-Groups': 'CDC-WEB-acute-infectious-editor' },
  chief: { 'X-Remote-User': 'CDC\\demo-004', 'X-Remote-Groups': 'CDC-WEB-pr-chief-editor' },
  platform: { 'X-Remote-User': 'CDC\\demo-006', 'X-Remote-Groups': 'CDC-WEB-it-platform' },
};
function makeApi() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-gw-'));
  const file = path.join(d, 'subscriptions.json');
  fs.writeFileSync(file, JSON.stringify(sample()));
  const seed = path.join(d, 'seed');
  fs.mkdirSync(seed, { recursive: true });
  const api = createGatewayApi({ stateFile: path.join(d, 'state.json'), auditFile: path.join(d, 'audit.jsonl'), outboxDir: path.join(d, 'outbox'), gitProvider: createLocalGit({ dir: path.join(d, 'repo'), seedDir: seed }), validator: createValidator(), authAdapter: createHeaderAuth({ trustedProxies: ['127.0.0.1'] }), allowHostOrigin: true, csrfSecret: 'test-secret', subscriptionsFile: file, rateLimit: null, now: () => NOW });
  return { api, file, dir: d, auditFile: path.join(d, 'audit.jsonl') };
}
async function serve(...handlers) {
  const srv = http.createServer(async (rq, rs) => { const u = new URL(rq.url, 'http://x'); for (const h of handlers) if (await h(rq, rs, u.pathname, u.searchParams)) return; rs.statusCode = 404; rs.end(); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, base: `http://127.0.0.1:${srv.address().port}`, host: `127.0.0.1:${srv.address().port}` };
}
const readAudit = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));

test('閘道：編輯 403；總編輯看統計與遮罩名單、查詢、停寄，但不能匯出；平台管理匯出要寫原因；AI 代理人一律拒絕；稽核不寫完整信箱', async () => {
  const { api, file, auditFile } = makeApi();
  const { srv, base, host } = await serve(api.handle);
  const get = async (who, p, extra = {}) => { const r = await fetch(`${base}/api/gateway/newsletter${p}`, { headers: { ...who, ...extra } }); return { status: r.status, data: await r.json() }; };
  const post = async (who, p, body, extra = {}) => {
    const csrf = (await (await fetch(`${base}/api/gateway/session`, { headers: who })).json()).csrfToken;
    const r = await fetch(`${base}/api/gateway/newsletter${p}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://${host}`, 'x-csrf-token': csrf, ...who, ...extra }, body: JSON.stringify(body) });
    return { status: r.status, data: await r.json() };
  };
  try {
    assert.equal((await get(WHO.editor, '/summary')).status, 403);
    const s = await get(WHO.chief, '/summary');
    assert.equal(s.status, 200, JSON.stringify(s.data));
    assert.deepEqual([s.data.byStatus.confirmed, s.data.canExport], [2, false]);

    const l = await get(WHO.chief, '/list?status=confirmed&limit=1');
    assert.deepEqual([l.data.total, l.data.rows.length, l.data.rows[0].email], [2, 1, 'b***@example.org']);
    assert.doesNotMatch(JSON.stringify(l.data), /bob@|alice@|Token/);

    const q = await post(WHO.chief, '/lookup', { email: 'ALICE@example.com' });
    assert.deepEqual([q.status, q.data.found, q.data.row.status], [200, true, 'confirmed']);
    assert.equal((await post(WHO.chief, '/lookup', { email: 'x' })).status, 400);

    const bad = await post(WHO.chief, '/suppress', { id: 's1', reason: 'other' });
    assert.deepEqual([bad.status, bad.data.fields.note], [400, 'required']);
    const sup = await post(WHO.chief, '/suppress', { id: 's1', reason: 'owner-request', note: '來信要求停寄' });
    assert.equal(sup.status, 200, JSON.stringify(sup.data));
    const saved = readSubscriptions(file).subscriptions.find((x) => x.id === 's1');
    assert.deepEqual([saved.status, saved.suppressedBy, saved.suppressReason], ['unsubscribed', 'demo-004', 'owner-request']);

    assert.equal((await post(WHO.chief, '/export', { reason: '搬遷到新寄信服務' })).status, 403);
    assert.equal((await post(WHO.platform, '/export', { reason: '搬遷' })).status, 400, '原因太短');
    assert.equal((await post(WHO.platform, '/export', { reason: '寄給 x@y.com 備份用' })).data.fields.reason, 'pii');
    const ex = await post(WHO.platform, '/export', { reason: '搬遷到新寄信服務' });
    assert.equal(ex.status, 200);
    assert.deepEqual(ex.data.rows.slice(1).map((r) => r[0]), ['bob@example.org'], 'alice 已停寄，只剩 bob');

    assert.equal((await get(WHO.platform, '/summary', { 'X-CDC-Agent': 'mcp:cdc-site' })).status, 403);
    assert.equal((await post(WHO.platform, '/export', { reason: '搬遷到新寄信服務' }, { 'X-CDC-Agent': 'mcp:cdc-site' })).status, 403);

    const log = readAudit(auditFile);
    const acts = log.map((e) => `${e.action}:${e.result ?? 'ok'}`);
    for (const a of ['newsletter-view:denied', 'newsletter-view:ok', 'newsletter-lookup:ok', 'newsletter-suppress:ok', 'newsletter-export:denied', 'newsletter-export:ok', 'agent-denied:denied']) assert.ok(acts.includes(a), `${a} in ${acts}`);
    const text = fs.readFileSync(auditFile, 'utf8');
    assert.doesNotMatch(text, /alice@example|bob@example/, '稽核檔不寫完整信箱');
    assert.match(text, /a\*\*\*@example\.com/);
  } finally { srv.close(); }
});

test('與訂閱模擬後端共用同一份資料：後台停寄的信箱再申請，要重新雙重確認', async () => {
  const { api, file, dir } = makeApi();
  const sub = createSubscriptionApi({ dataFile: file, outboxDir: path.join(dir, 'outbox-sub'), httpRate: null });
  const { srv, base, host } = await serve(api.handle, sub.handle);
  try {
    const csrf = (await (await fetch(`${base}/api/gateway/session`, { headers: WHO.chief })).json()).csrfToken;
    const r = await fetch(`${base}/api/gateway/newsletter/suppress`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://${host}`, 'x-csrf-token': csrf, ...WHO.chief }, body: JSON.stringify({ id: 's2', reason: 'bounce' }) });
    assert.equal(r.status, 200);
    const again = await fetch(`${base}/api/subscriptions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'bob@example.org', topics: ['news'], frequency: 'weekly', lang: 'en', consent: true }) });
    assert.equal(again.status, 202);
    assert.equal(readSubscriptions(file).subscriptions.find((x) => x.id === 's2').status, 'pending');
  } finally { srv.close(); }
});
