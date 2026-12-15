// 第九十二輪：後台治理（規格 SEC-20、BE-02、BE-04、BE-05）。
// ODS 匯出、稽核查詢（規則＋閘道 GET /audit）、首次登入同意（規則＋閘道 POST /consent＋登入頁對話框）、
// 批次封存的送審附註、每日待辦彙整、審閱到期的批次列、上架頁三種裝置預覽。
import { govern } from './helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { odsBytes, odsContentXml, ODS_MIME } from '../src/client/admin/ods.js';
import { normalizeEntry, filterAudit, auditTable, canQueryAudit, ACTION_LABEL } from '../src/client/admin/audit-rules.js';
import { hasConsent, CONSENT_VERSION, CONSENT_TERMS, AUDIT_EVENTS, auditEntry, PAGE_RULES, adGroupsOf, DEMO_ACCOUNTS } from '../src/client/admin/auth-rules.js';
import http from 'node:http';
import { principalFrom, normAccount, createHeaderAuth } from '../scripts/lib/gateway/auth.mjs';
import { createValidator } from '../scripts/lib/gateway/validate-item.mjs';
import { createLocalGit } from '../scripts/lib/gateway/git-local.mjs';
import { createGatewayApi } from '../scripts/lib/gateway/index.mjs';
import { unitDigests, digestMessage, pendingReviewByUnit } from '../scripts/lib/admin-digest.mjs';
import { parseArgs as digestArgs, webhooksFrom } from '../scripts/admin-digest.mjs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import { NAV } from '../src/templates/admin/_partials.mjs';
import * as auditPage from '../src/templates/admin/audit.mjs';
import * as loginPage from '../src/templates/admin/login.mjs';
import * as duePage from '../src/templates/admin/due.mjs';
import * as publishPage from '../src/templates/admin/publish.mjs';
import * as catalogPage from '../src/templates/admin/catalog.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmpDir = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const acct = (sub) => DEMO_ACCOUNTS.find((a) => a.sub === sub);
const P = (sub) => principalFrom({ account: normAccount(sub), name: acct(sub).name, email: `${sub}@cdc-prototype.invalid`, groups: adGroupsOf(acct(sub)) }, 'dev');

/** 最小 ZIP 讀取：回傳 [{ name, method, data }]（依 local header 順序） */
function readZip(buf) {
  const out = [];
  let p = 0;
  while (buf.readUInt32LE(p) === 0x04034b50) {
    const method = buf.readUInt16LE(p + 8), size = buf.readUInt32LE(p + 18), nlen = buf.readUInt16LE(p + 26), elen = buf.readUInt16LE(p + 28);
    const name = buf.subarray(p + 30, p + 30 + nlen).toString('utf8');
    out.push({ name, method, data: buf.subarray(p + 30 + nlen + elen, p + 30 + nlen + elen + size).toString('utf8') });
    p += 30 + nlen + elen + size;
  }
  return out;
}

test('ODS：mimetype 是第一個檔且不壓縮；中文、換行、數字（float）、XML 跳脫；工作表名稱去掉不合法字元', () => {
  const files = readZip(Buffer.from(odsBytes([{ name: '稽核/紀錄*', rows: [['欄 A', '數量'], ['a<b & "c"', 3], ['第一行\n第二行', null]] }])));
  assert.deepEqual(files.map((f) => f.name), ['mimetype', 'content.xml', 'META-INF/manifest.xml']);
  assert.equal(files[0].method, 0);
  assert.equal(files[0].data, ODS_MIME);
  const xml = files[1].data;
  assert.match(xml, /table:name="稽核 紀錄"/);
  assert.match(xml, /a&lt;b &amp; &quot;c&quot;/);
  assert.match(xml, /office:value-type="float" office:value="3"/);
  assert.match(xml, /<text:p>第一行<\/text:p><text:p>第二行<\/text:p>/);
  assert.match(odsContentXml([{ name: '', rows: [['x']] }]), /table:name="Sheet1"/);
  assert.match(files[2].data, /manifest:full-path="content.xml"/);
});

test('稽核規則：閘道紀錄與本機登入紀錄同一形狀；依台北日期、事件、結果、帳號、細節篩選，新到舊；匯出表格', () => {
  const g = normalizeEntry({ seq: 7, at: '2026-12-14T17:30:00.000Z', action: 'publish', result: 'ok', actor: { account: 'demo-002', name: '林○慧', unit: 'unit.acute-infectious' }, contentId: 'faq.x', prev: 'a', hash: 'b' });
  assert.deepEqual([g.seq, g.action, g.account, g.unit, g.source], [7, 'publish', 'demo-002', 'unit.acute-infectious', 'gateway']);
  assert.match(g.detail, /contentId=faq\.x/);
  assert.doesNotMatch(g.detail, /hash|prev/);
  const b = normalizeEntry(auditEntry('denied', { sub: 'demo-001', name: '王○安', unit: 'unit.pr', roles: ['editor'] }, '頁面 audit', Date.parse('2026-12-10T01:00:00Z')));
  assert.deepEqual([b.action, b.result, b.account, b.source], ['denied', 'denied', 'demo-001', 'browser']);
  const all = [g, b];
  assert.deepEqual(filterAudit(all, { from: '2026-12-15' }).map((e) => e.action), ['publish'], '17:30Z 是台北 12/15');
  assert.deepEqual(filterAudit(all, { to: '2026-12-14' }).map((e) => e.action), ['denied']);
  assert.deepEqual(filterAudit(all, {}).map((e) => e.action), ['publish', 'denied']);
  assert.equal(filterAudit(all, { actor: '林' }).length, 1);
  assert.equal(filterAudit(all, { result: 'denied' }).length, 1);
  assert.equal(filterAudit(all, { q: 'faq.x' }).length, 1);
  const t = auditTable(all, (u) => (u === 'unit.pr' ? '公關室' : u));
  assert.deepEqual(t[0].slice(0, 4), ['序號', '時間（台北）', '事件', '結果']);
  assert.deepEqual(t[1].slice(1, 4), ['2026-12-15 01:30:00', '上線', '成功']);
  assert.equal(t[2][6], '公關室');
  assert.equal(canQueryAudit(['editor', 'chief-editor']), false);
  assert.equal(canQueryAudit(['governance']), true);
  assert.deepEqual(PAGE_RULES.audit, ['platform', 'governance']);
  for (const k of AUDIT_EVENTS) assert.ok(ACTION_LABEL[k], `${k} 要有中文名稱`);
});

test('使用規範：版本比對；五點規範；登入頁有原生 dialog（標題、說明、勾選、同意／不同意）', () => {
  assert.equal(hasConsent({ 'demo-001': { version: CONSENT_VERSION } }, 'demo-001'), true);
  assert.equal(hasConsent({ 'demo-001': { version: '2020-01' } }, 'demo-001'), false, '規範改版要重新同意');
  assert.equal(hasConsent({}, null), false);
  assert.equal(CONSENT_TERMS.length, 5);
  const site = govern();
  const body = String(loginPage.render(makeCtx(site, 'zh-TW', { path: '/admin/login/', view: 'admin' }), {}));
  assert.match(body, /<dialog id="lg-consent"[^>]*aria-labelledby="lg-consent-h"[^>]*aria-describedby="lg-consent-d"/);
  assert.match(body, /<input type="checkbox" id="lg-consent-ok"/);
  assert.match(body, /value="agree"[^>]*>同意並開始使用/);
  assert.match(body, /value="decline" formnovalidate>不同意，登出/);
  const js = fs.readFileSync(path.join(ROOT, 'src/client/admin/login.js'), 'utf8');
  assert.match(js, /showModal\(\)/);
  assert.match(js, /logout\('未同意後台使用規範'\)/);
  assert.match(js, /post\('\/consent'/);
});

function makeApi() {
  const d = tmpDir('r92-');
  const seed = path.join(d, 'seed');
  fs.mkdirSync(path.join(seed, 'faq'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'content/faq/tb-cough-two-weeks.json'), path.join(seed, 'faq', 'tb-cough-two-weeks.json'));
  const api = createGatewayApi({ stateFile: path.join(d, 'state.json'), auditFile: path.join(d, 'audit.jsonl'), outboxDir: path.join(d, 'outbox'), gitProvider: createLocalGit({ dir: path.join(d, 'repo'), seedDir: seed }), validator: createValidator(), authAdapter: createHeaderAuth({ trustedProxies: ['127.0.0.1'] }), allowHostOrigin: true, csrfSecret: 'test-secret' });
  return { api, auditFile: path.join(d, 'audit.jsonl') };
}
async function serve(handler) {
  const srv = http.createServer(async (rq, rs) => { const u = new URL(rq.url, 'http://x'); if (!(await handler(rq, rs, u.pathname, u.searchParams))) { rs.statusCode = 404; rs.end(); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}
const WHO = {
  editor: { 'X-Remote-User': 'CDC\\demo-001', 'X-Remote-Groups': 'CDC-WEB-acute-infectious-editor' },
  gov: { 'X-Remote-User': 'CDC\\demo-005', 'X-Remote-Groups': 'CDC-WEB-oasis-governance' },
};
const readAudit = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));

test('閘道 GET /audit：編輯 403（且記一筆被拒）；治理幕僚可查、伺服器端篩選與分頁、雜湊鏈完整、查詢本身也記一筆', async () => {
  const { api, auditFile } = makeApi();
  api.audit.write('login', { actor: P('demo-001') });
  api.audit.write('publish', { actor: P('demo-002'), detail: { contentId: 'faq.x' } });
  api.audit.write('login', { actor: P('demo-002'), result: 'denied' });
  const { srv, base } = await serve(api.handle);
  const get = async (who, q = '') => { const r = await fetch(`${base}/api/gateway/audit${q}`, { headers: who }); return { status: r.status, data: await r.json() }; };
  try {
    assert.equal((await get(WHO.editor)).status, 403);
    const r2 = await get(WHO.gov, '?limit=2');
    assert.equal(r2.status, 200, JSON.stringify(r2.data));
    assert.equal(r2.data.chain.ok, true);
    assert.equal(r2.data.entries.length, 2);
    assert.ok(r2.data.total >= 4, '含剛才被拒的那筆 audit-query');
    assert.equal(r2.data.retentionDays, 400);
    const r3 = await get(WHO.gov, '?action=publish');
    assert.deepEqual(r3.data.entries.map((e) => [e.action, e.account]), [['publish', 'demo-002']]);
    assert.equal((await get(WHO.gov, '?result=denied&action=login')).data.total, 1);
    const lines = readAudit(auditFile);
    assert.ok(lines.some((l) => l.action === 'audit-query' && l.result === 'denied'));
    assert.ok(lines.some((l) => l.action === 'audit-query' && l.result === 'ok' && l.filter?.action === 'publish'));
  } finally { srv.close(); }
});

test('閘道 POST /consent：要帶版本並同意；AI 代理人不能代為同意；成功記一筆 consent', async () => {
  const { api, auditFile } = makeApi();
  const { srv, base } = await serve(api.handle);
  const host = new URL(base).host;
  const post = async (who, body) => {
    const csrf = (await (await fetch(`${base}/api/gateway/session`, { headers: who })).json()).csrfToken;
    const r = await fetch(`${base}/api/gateway/consent`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://${host}`, 'x-csrf-token': csrf, ...who }, body: JSON.stringify(body) });
    return r.status;
  };
  try {
    assert.equal(await post(WHO.editor, { version: CONSENT_VERSION }), 400);
    assert.equal(await post(WHO.editor, { version: '<x>', agree: true }), 400);
    assert.equal(await post({ ...WHO.editor, 'X-CDC-Agent': 'mcp:cdc-site' }, { version: CONSENT_VERSION, agree: true }), 403);
    assert.equal(await post(WHO.editor, { version: CONSENT_VERSION, agree: true }), 200);
    const last = readAudit(auditFile).filter((l) => l.action === 'consent').at(-1);
    assert.deepEqual([last.actor.account, last.version], ['demo-001', CONSENT_VERSION]);
  } finally { srv.close(); }
});

test('送審附註（批次封存原因）：寫進意見串，審核人看得到', async () => {
  const { api } = makeApi();
  const W = api.workflow;
  const cur = await W.current(P('demo-009'), { contentId: 'faq.tb-cough-two-weeks', type: 'faq' });
  assert.ok(cur.item, '慢性組承辦人看得到自己單位的內容');
  const item = { ...cur.item }; delete item.sourceHash;
  const out = await W.submit(P('demo-009'), { item: { ...item, status: 'archived' }, baseHash: cur.contentHash, note: '封存原因：已由新版取代\n（測試）' });
  assert.equal(out.status, 'in_review');
  assert.deepEqual(out.comments.map((c) => [c.kind, c.text]), [['note', '封存原因：已由新版取代 （測試）']]);
});

test('每日待辦彙整：依單位算逾期、7 日內到期、連動待辦、等待審核；沒有待辦不發；訊息有按鈕；webhook 設定檢查', () => {
  const site = govern('2026-12-15');
  const list = unitDigests(site, { pendingReview: { 'unit.pr': 2 } });
  assert.ok(list.length > 5);
  const pr = list.find((d) => d.unit === 'unit.pr');
  assert.equal(pr.pendingReview, 2);
  for (const d of list) {
    const m = digestMessage(d, { adminBase: 'https://cms.example' });
    if (d.empty) { assert.equal(m, null); continue; }
    assert.match(m.body.text, new RegExp(`【今日待辦】${d.name}`));
    const btns = m.body.cardsV2[0].card.sections.at(-1).widgets[0].buttonList.buttons;
    assert.equal(btns[0].onClick.openLink.url, 'https://cms.example/admin/due/');
  }
  assert.equal(digestMessage({ ...pr, overdue: [], dueSoon: [], todos: [], pendingReview: 0, empty: true }, { adminBase: 'x' }), null);
  assert.deepEqual(pendingReviewByUnit({ submissions: { a: { status: 'in_review', owner: 'unit.pr' }, b: { status: 'draft', owner: 'unit.pr' } } }), { 'unit.pr': 1 });
  assert.throws(() => webhooksFrom({ GOOGLE_CHAT_DIGEST_WEBHOOKS: '{"unit.pr":"https://evil.example/x"}' }), /chat\.googleapis\.com/);
  assert.throws(() => webhooksFrom({ GOOGLE_CHAT_DIGEST_WEBHOOKS: '{"pr":"https://chat.googleapis.com/v1/spaces/A/messages?key=k&token=t"}' }), /單位 ID/);
  const ok = webhooksFrom({ GOOGLE_CHAT_DIGEST_WEBHOOKS: '{"unit.pr":"https://chat.googleapis.com/v1/spaces/A/messages?key=k&token=t"}' });
  assert.equal(ok.byUnit['unit.pr'].hostname, 'chat.googleapis.com');
  assert.equal(ok.fallback, null);
  assert.equal(digestArgs(['--today', '2026-12-15', '--send']).send, true);
  assert.throws(() => digestArgs(['--admin-base', 'javascript:alert(1)']));
});

test('後台頁：稽核查詢頁欄位都有 label；審閱到期有勾選與批次列；上架頁有三種預覽寬度；資料目錄有 ODS；導覽有稽核紀錄', () => {
  const site = govern();
  const ctx = (p) => makeCtx(site, 'zh-TW', { path: p, view: 'admin' });
  const au = String(auditPage.render(ctx('/admin/audit/'), {}));
  for (const id of ['au-from', 'au-to', 'au-action', 'au-result', 'au-actor', 'au-q']) assert.match(au, new RegExp(`<label for="${id}">`));
  assert.match(au, /<caption class="sr-only">/);
  const due = String(duePage.render(ctx('/admin/due/'), {}));
  assert.match(due, /class="adm-sel" id="sel-([^"]+)" value="\1"><label class="sr-only" for="sel-\1">選取「/);
  assert.match(due, /id="d-batch" role="region" aria-label="批次操作" hidden/);
  assert.match(due, /<label for="d-batch-why" class="sr-only">封存原因<\/label>/);
  const pub = String(publishPage.render(ctx('/admin/publish/'), {}));
  assert.equal((pub.match(/name="pv-device"/g) ?? []).length, 3);
  assert.match(pub, /<legend>預覽寬度<\/legend>/);
  assert.match(String(catalogPage.render(ctx('/admin/catalog/'), {})), /id="c-ods">匯出 ODS/);
  assert.ok(NAV.some((n) => n.key === 'audit' && n.href === '/admin/audit/'));
});
