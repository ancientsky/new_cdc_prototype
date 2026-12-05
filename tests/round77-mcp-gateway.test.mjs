// 第七十七輪：AI 助理（MCP）經寫入閘道操作時的限制（docs/mcp.md）。
//   X-CDC-Agent 標頭 ⇒ 一律一般車道、標記「AI 協助起草」；不能核准／退回／交接／複核；
//   國際疫情匯入必須先試算（dry）拿確認碼，確認碼綁定同一份內容、同一個帳號。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { createGatewayApi } from '../scripts/lib/gateway/index.mjs';
import { createHeaderAuth } from '../scripts/lib/gateway/auth.mjs';
import { createLocalGit } from '../scripts/lib/gateway/git-local.mjs';
import { createValidator } from '../scripts/lib/gateway/validate-item.mjs';
import { loadLanes } from '../scripts/lib/lanes.mjs';

const TODAY = '2026-10-13';
const tmpDir = (p = 'mcp-gw-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
const validator = createValidator();

function faq(id = `faq.mcp-test-${crypto.randomBytes(3).toString('hex')}`, over = {}) {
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
    answerMarkdown: '出現發燒、頭痛、後眼窩痛時，請儘速就醫。就醫時告知醫師旅遊史與活動地點。',
    ...over,
  };
}
const intlItem = (id) => ({
  id,
  status: 'published',
  publishedAt: '2026-10-10T08:00:00+08:00',
  disease: '登革熱',
  headline: `越南-登革熱 ${id}`,
  body: `越南南部登革熱病例上升（測試 ${id}）。`,
  areas: [{ country: '越南', iso2: 'VN' }],
});
const feedOf = (items) => ({ version: '1', producer: '測試', mode: 'delta', items });

function makeGateway(over = {}) {
  const d = tmpDir();
  const seed = path.join(d, 'seed');
  fs.mkdirSync(path.join(seed, 'faq'), { recursive: true });
  fs.writeFileSync(path.join(seed, 'faq', 'old.json'), `${JSON.stringify(faq('faq.old'), null, 2)}\n`);
  const api = createGatewayApi({
    stateFile: path.join(d, 'state.json'),
    auditFile: path.join(d, 'audit.jsonl'),
    outboxDir: path.join(d, 'outbox'),
    gitProvider: createLocalGit({ dir: path.join(d, 'repo'), seedDir: seed }),
    validator,
    authAdapter: createHeaderAuth({ trustedProxies: ['127.0.0.1'] }),
    allowHostOrigin: true,
    csrfSecret: 'test-secret',
    intl: { snapshotsDir: path.join(d, 'snap'), today: TODAY },
    ...over,
  });
  return { api, dir: d };
}
async function serve(api) {
  const srv = http.createServer(async (rq, rs) => {
    const u = new URL(rq.url, 'http://x');
    if (!(await api.handle(rq, rs, u.pathname, u.searchParams))) {
      rs.statusCode = 404;
      rs.end();
    }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const host = new URL(base).host;
  const call = async (who, method, p, body, extra = {}) => {
    const csrf = (await (await fetch(`${base}/api/gateway/session`, { headers: who })).json()).csrfToken;
    const r = await fetch(`${base}/api/gateway${p}`, {
      method,
      headers: { 'content-type': 'application/json', origin: `http://${host}`, 'x-csrf-token': csrf, ...who, ...extra },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return { srv, base, call };
}
const WHO = {
  editor: { 'X-Remote-User': 'CDC\\demo-001', 'X-Remote-Groups': 'CDC-WEB-acute-infectious-editor', 'X-Remote-Name': encodeURIComponent('王○安') },
  reviewer: { 'X-Remote-User': 'CDC\\demo-002', 'X-Remote-Groups': 'CDC-WEB-acute-infectious-editor;CDC-WEB-acute-infectious-reviewer' },
  pr: { 'X-Remote-User': 'CDC\\demo-004', 'X-Remote-Groups': 'CDC-WEB-pr-chief-editor;CDC-WEB-pr-editor;CDC-WEB-pr-reviewer' },
  epi: { 'X-Remote-User': 'CDC\\demo-003', 'X-Remote-Groups': 'CDC-WEB-epidemic-intelligence-editor;CDC-WEB-epidemic-intelligence-situation-publisher' },
};
const AGENT = { 'x-cdc-agent': 'mcp:test' };

test('AI 助理：起草與送審都走一般車道並標「AI 協助起草」；核准等審核動作一律 403；標頭格式錯 400', async () => {
  const { api } = makeGateway();
  const { srv, call } = await serve(api);
  try {
    assert.equal((await call(WHO.editor, 'POST', '/drafts', { item: faq() }, { 'x-cdc-agent': 'bad agent!' })).status, 400);
    const d = await call(WHO.editor, 'POST', '/drafts', { item: faq() }, AGENT);
    assert.equal(d.status, 200, JSON.stringify(d.body));
    assert.equal(d.body.aiAssisted.agent, 'mcp:test');
    assert.equal(d.body.aiAssisted.label, 'AI 協助起草');
    const s = await call(WHO.editor, 'POST', '/submit', { submissionId: d.body.id }, AGENT);
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.equal(s.body.status, 'in_review', '不會因 AI 起草而自動上線');
    assert.ok(s.body.requiredApprovals >= 1);
    assert.ok(JSON.stringify(s.body).includes('AI 協助起草'), '車道說明寫出原因');
    // 審核人用自己的 AI 助理也不能核准、退回
    for (const [p, body] of [
      [`/items/${d.body.id}/approve`, {}],
      [`/items/${d.body.id}/return`, { comment: '請補充' }],
      [`/items/${d.body.id}/handover`, { to: 'demo-002' }],
      ['/rereview', { id: 'faq.old' }],
    ]) {
      const r = await call(WHO.pr, 'POST', p, body, AGENT);
      assert.equal(r.status, 403, `${p} ${JSON.stringify(r.body)}`);
      assert.equal(r.body.error, 'agent_forbidden');
    }
    assert.ok(api.audit.read().some((e) => e.action === 'agent-denied'));
    // 同一人回到後台（沒有 agent 標頭）照常核准；AI 標記不會因此消失
    const ok = await call(WHO.pr, 'POST', `/items/${d.body.id}/approve`, { comment: '可' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.status, 'published');
    assert.equal(ok.body.aiAssisted.agent, 'mcp:test');
  } finally {
    srv.close();
  }
});

test('AI 助理：快車道授權名單內的人，透過 AI 起草也降為一般車道', () => {
  const cfg = structuredClone(loadLanes());
  cfg.lanes.fast.allowedAuthors = ['team:CDC-WEB-pr-chief-editor'];
  const { api } = makeGateway({ lanesCfg: cfg });
  const news = { ...faq('news.2026-10-10-mcp-fast'), type: 'news', newsType: 'press', bodyMarkdown: '說明。', reviewPeriodMonths: 0, owner: 'unit.pr' };
  const prP = { account: 'demo-004', name: '張○玲', groups: ['CDC-WEB-pr-chief-editor'], roles: ['編輯', '審核'], units: ['unit.pr'], primaryUnit: 'unit.pr' };
  const human = api.workflow.laneFor(news, prP);
  const viaAi = api.workflow.laneFor(news, prP, { agent: 'mcp:test' });
  if (human.id === 'fast') {
    assert.equal(viaAi.id, 'standard');
    assert.ok(viaAi.requiredApprovals >= 1);
  }
  assert.match(viaAi.reasons.join('\n'), /AI 協助起草（mcp:test）/);
});

test('AI 助理：國際疫情匯入要先試算拿確認碼；確認碼只對同一份內容有效', async () => {
  const { api } = makeGateway();
  const { srv, call } = await serve(api);
  try {
    const feed = feedOf([intlItem('m1')]);
    const direct = await call(WHO.epi, 'POST', '/intl-epidemic/import', { feed }, AGENT);
    assert.equal(direct.status, 428, JSON.stringify(direct.body));
    assert.equal(direct.body.error, 'confirm_required');
    const dry = await call(WHO.epi, 'POST', '/intl-epidemic/import', { feed, dry: true }, AGENT);
    assert.equal(dry.status, 200, JSON.stringify(dry.body));
    assert.match(dry.body.confirmToken, /^\d+\.[\w-]+$/);
    // 換了內容（模型自己改了一筆）⇒ 確認碼不適用
    const other = feedOf([{ ...intlItem('m1'), body: '偷偷改過的內容。' }]);
    assert.equal((await call(WHO.epi, 'POST', '/intl-epidemic/import', { feed: other, confirmToken: dry.body.confirmToken }, AGENT)).status, 428);
    // 換人也不行（公關室總編輯也能匯入，但確認碼是發給陳○宏的）
    assert.equal((await call(WHO.pr, 'POST', '/intl-epidemic/import', { feed, confirmToken: dry.body.confirmToken }, AGENT)).status, 428);
    const ok = await call(WHO.epi, 'POST', '/intl-epidemic/import', { feed, confirmToken: dry.body.confirmToken }, AGENT);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.saved, true);
    const log = await api.git.log('main', 1);
    assert.match(log[0].message, /AI 協助：mcp:test/);
    assert.ok(api.audit.read().some((e) => e.action === 'intl-epidemic-agent'));
    // 沒有 agent 標頭的後台匯入照舊（不需確認碼）
    assert.equal((await call(WHO.epi, 'POST', '/intl-epidemic/import', { feed: feedOf([intlItem('m2')]) })).status, 200);
  } finally {
    srv.close();
  }
});
