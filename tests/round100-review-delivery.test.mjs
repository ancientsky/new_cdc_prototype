// 第一百輪（#234）：後台核准後分清「核准、併入網站版本、部署待確認／成功／失敗、通知只寫送件匣／已排入／失敗」。
// 同一版修訂模擬部署延遲、失敗、成功與只留送件匣；通知失敗不撤銷核准。說明：docs/admin-governance.md §8；ARCHITECTURE.md 101.2。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { adGroupsOf, DEMO_ACCOUNTS } from '../src/client/admin/auth-rules.js';
import { principalFrom, normAccount } from '../scripts/lib/gateway/auth.mjs';
import { createValidator } from '../scripts/lib/gateway/validate-item.mjs';
import { createLocalGit } from '../scripts/lib/gateway/git-local.mjs';
import { createGatewayApi } from '../scripts/lib/gateway/index.mjs';

const tmpDir = (p = 'gw100-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
const acct = (sub) => DEMO_ACCOUNTS.find((a) => a.sub === sub);
const P = (sub) =>
  principalFrom({ account: normAccount(sub), name: acct(sub).name, email: `${sub}@cdc-prototype.invalid`, groups: adGroupsOf(acct(sub)) }, 'dev');
const validator = createValidator();
const gitOut = (dir, args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
function faq(id = `faq.gw100-${crypto.randomBytes(3).toString('hex')}`) {
  return {
    id,
    type: 'faq',
    title: '登革熱發燒要多久就醫？',
    question: '登革熱發燒要多久就醫？',
    owner: 'unit.acute-infectious',
    steward: '急性傳染病組承辦人',
    publishedAt: '2026-10-10',
    reviewedAt: '2026-10-10',
    reviewPeriodMonths: 6,
    status: 'draft',
    audience: ['public'],
    tasks: ['symptoms'],
    sensitivity: 'public',
    license: 'OGDL-1.0',
    languages: { 'zh-TW': { status: 'source' } },
    summary: '出現發燒請儘速就醫。告知醫師旅遊史。',
    answerMarkdown: '出現發燒、頭痛、後眼窩痛時，請儘速就醫。',
  };
}
function makeApi(over = {}) {
  const d = tmpDir();
  const seed = tmpDir('gw100-seed-');
  fs.mkdirSync(path.join(seed, 'faq'), { recursive: true });
  fs.writeFileSync(path.join(seed, 'faq', 'old.json'), `${JSON.stringify(faq('faq.old'), null, 2)}\n`);
  const api = createGatewayApi({
    stateFile: path.join(d, 'state.json'),
    auditFile: path.join(d, 'audit.jsonl'),
    outboxDir: path.join(d, 'outbox'),
    gitProvider: createLocalGit({ dir: path.join(d, 'repo'), seedDir: seed }),
    validator,
    csrfSecret: 'test-secret',
    ...over,
  });
  return { api, repo: path.join(d, 'repo'), audit: path.join(d, 'audit.jsonl') };
}
const editor = P('demo-001'),
  pr = P('demo-004');
const viewOf = (api, id) => api.workflow.list(editor, { view: 'mine' }).find((x) => x.id === id);
async function approved(api) {
  const W = api.workflow;
  const s = await W.submit(editor, { item: faq() }, { origin: 'http://localhost:4173', basePath: '' });
  return W.approve(pr, { submissionId: s.id }, { origin: 'http://localhost:4173', basePath: '' });
}

test('#234 核准後：已併入網站版本、部署待確認；通知只說寫入送件匣；不說「已上線」「已收到」', async () => {
  const { api, repo } = makeApi();
  const v = await approved(api);
  assert.equal(v.status, 'published');
  assert.equal(v.statusLabel, '已核准，待部署');
  assert.equal(v.delivery.deploy.state, 'pending');
  assert.ok(v.delivery.inSiteVersion.at);
  assert.equal(v.delivery.notice.kind, 'approved');
  assert.equal(v.delivery.notice.state, 'outbox', '原型沒有郵件主機與 webhook：只寫入送件匣');
  assert.doesNotMatch(JSON.stringify(v.delivery), /已收到|已讀/);
  assert.match(v.history.at(-1).label, /待部署確認/);
  // 部署延遲：還沒有回報 ⇒ 一直是待確認
  assert.equal(viewOf(api, v.id).delivery.deploy.state, 'pending');
  // 部署成功（回報的版本就是合併提交）
  const main = gitOut(repo, ['rev-parse', 'main']);
  const r = await api.workflow.recordDeploy({ sha: main, state: 'success' });
  assert.deepEqual(r.updated, [v.id]);
  const after = viewOf(api, v.id);
  assert.equal(after.statusLabel, '已上線');
  assert.equal(after.delivery.deploy.state, 'success');
  assert.equal(after.history.at(-1).action, 'deploy');
});

test('#234 部署失敗 ⇒「部署失敗」，之後較新的版本部署成功（含這次合併）⇒ 已上線；無關的版本不影響', async () => {
  const { api, repo } = makeApi();
  const v1 = await approved(api);
  const m1 = gitOut(repo, ['rev-parse', 'main']);
  assert.deepEqual((await api.workflow.recordDeploy({ sha: 'abcdef1', state: 'success' })).updated, [], '不相干的版本');
  await api.workflow.recordDeploy({ sha: m1, state: 'failure' });
  assert.equal(api.store.get(v1.id).delivery.deploy.state, 'failure');
  assert.equal(viewOf(api, v1.id).statusLabel, '部署失敗');
  // 第二筆核准，部署回報較新的版本 ⇒ 兩筆都成功（第一筆的合併是它的祖先）
  const v2 = await approved(api);
  const m2 = gitOut(repo, ['rev-parse', 'main']);
  const r = await api.workflow.recordDeploy({ sha: m2, state: 'success' });
  assert.deepEqual(r.updated.sort(), [v1.id, v2.id].sort());
  await assert.rejects(api.workflow.recordDeploy({ sha: 'not-a-sha', state: 'success' }), (e) => e.status === 400);
  await assert.rejects(api.workflow.recordDeploy({ sha: m2, state: 'maybe' }), (e) => e.status === 400);
});

test('#234 通知失敗不撤銷核准：notifier 丟例外 ⇒ 核准、合併照樣成立，通知標「傳送失敗」並記稽核', async () => {
  const { api, repo, audit } = makeApi();
  api.notifier.send = () => {
    throw new Error('outbox disk full');
  };
  const v = await approved(api);
  assert.equal(v.status, 'published');
  assert.match(gitOut(repo, ['log', '-1', '--format=%s', 'main']), /^上線：/, '已合併');
  assert.equal(v.delivery.notice.state, 'failed');
  assert.match(v.delivery.notice.label, /核准不受影響/);
  assert.match(fs.readFileSync(audit, 'utf8'), /notify-failed/);
});

test('#234 Google Chat 非同步：先標「已排入傳送」，之後失敗改成「傳送失敗」', async () => {
  let fail;
  const done = new Promise((r) => {
    fail = r;
  });
  const fetchImpl = async () => {
    setTimeout(fail, 0);
    return { ok: false, status: 500 };
  };
  // createNotifier 預設用 globalThis.fetch；換成假的
  const orig = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const { api: api2 } = makeApi({ chatWebhook: 'https://chat.googleapis.com/v1/spaces/AAA/messages?key=k&token=t' });
    const v = await approved(api2);
    assert.equal(v.delivery.notice.state, 'queued');
    await done;
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(api2.store.get(v.id).notice.state, 'failed');
    assert.equal(viewOf(api2, v.id).delivery.notice.state, 'failed');
    assert.equal(api2.store.get(v.id).status, 'published', '核准照樣成立');
  } finally {
    globalThis.fetch = orig;
  }
});

test('#234 部署回報端點：沒設 token 就不存在；token 錯 401；對了才更新', async () => {
  const { api: off } = makeApi();
  const srv0 = http.createServer(async (rq, rs) => {
    const u = new URL(rq.url, 'http://x');
    if (!(await off.handle(rq, rs, u.pathname, u.searchParams))) {
      rs.statusCode = 404;
      rs.end();
    }
  });
  await new Promise((r) => srv0.listen(0, '127.0.0.1', r));
  const b0 = `http://127.0.0.1:${srv0.address().port}`;
  const r0 = await fetch(`${b0}/api/gateway/deploy-status`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer x' },
    body: '{}',
  });
  assert.notEqual(r0.status, 200);
  srv0.close();
  const { api, repo } = makeApi({ deployToken: 'deploy-secret-for-test' });
  const v = await approved(api);
  const srv = http.createServer(async (rq, rs) => {
    const u = new URL(rq.url, 'http://x');
    if (!(await api.handle(rq, rs, u.pathname, u.searchParams))) {
      rs.statusCode = 404;
      rs.end();
    }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const sha = gitOut(repo, ['rev-parse', 'main']);
    const post = (tok, body) =>
      fetch(`${base}/api/gateway/deploy-status`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tok}` },
        body: JSON.stringify(body),
      });
    assert.equal((await post('wrong-token-wrong-token', { sha, state: 'success' })).status, 401);
    const ok = await post('deploy-secret-for-test', { sha, state: 'success' });
    assert.equal(ok.status, 200);
    assert.deepEqual((await ok.json()).updated, [v.id]);
  } finally {
    srv.close();
  }
});

test('#234 審核畫面文字：不再寫死「已上線」「承辦人已收到通知」', () => {
  const src = fs.readFileSync('src/client/admin/review-gateway.js', 'utf8');
  assert.doesNotMatch(src, /承辦人已收到通知/);
  assert.doesNotMatch(src, /」已上線，/);
  assert.match(src, /current\.delivery/);
});
