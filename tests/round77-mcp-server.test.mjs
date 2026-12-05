// 第七十七輪：MCP server（scripts/mcp/）——工具清單沒有核准／上線；修改工具的純邏輯；
// 以 MCP 用戶端（記憶體傳輸）實際呼叫工具，經真的寫入閘道完成「讀取 → 修改 → 送審」與「國際疫情試算 → 確認上架」。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildServer } from '../scripts/mcp/server.mjs';
import { applyEdits, setPath } from '../scripts/mcp/tools-site.mjs';
import { createGatewayClient } from '../scripts/mcp/gateway-client.mjs';
import { createGatewayApi } from '../scripts/lib/gateway/index.mjs';
import { createDevAuth } from '../scripts/lib/gateway/auth.mjs';
import { createLocalGit } from '../scripts/lib/gateway/git-local.mjs';
import { createValidator } from '../scripts/lib/gateway/validate-item.mjs';

const tmpDir = (p = 'mcp-srv-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
const validator = createValidator();
const FAQ = {
  id: 'faq.old',
  type: 'faq',
  title: '登革熱發燒要多久就醫？',
  question: '登革熱發燒要多久就醫？',
  owner: 'unit.acute-infectious',
  steward: '急性傳染病組承辦人',
  publishedAt: '2026-10-10',
  reviewedAt: '2026-10-10',
  reviewPeriodMonths: 6,
  status: 'published',
  audience: ['public'],
  tasks: ['symptoms'],
  sensitivity: 'public',
  license: 'OGDL-1.0',
  languages: { 'zh-TW': { status: 'source' } },
  summary: '出現發燒請儘速就醫。告知醫師旅遊史。',
  answerMarkdown: '出現發燒、頭痛、後眼窩痛時，請儘速就醫。就醫時告知醫師旅遊史與活動地點。',
};

async function connect(server) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}
const parse = (r) => JSON.parse(r.content[0].text);

test('工具清單：有查詢、修改、送審、試算；沒有核准、退回、上線、刪除', async () => {
  const server = await buildServer({ env: { CDC_SITE_URL: 'http://127.0.0.1:1/x', CDC_MCP_TOOLS: 'site,intl,bulletin' }, validator });
  const client = await connect(server);
  const names = (await client.listTools()).tools.map((t) => t.name);
  for (const n of [
    'whoami',
    'search_content',
    'get_content',
    'edit_content',
    'submit_for_review',
    'intl_dry_run',
    'intl_publish',
    'travel_levels_dry_run',
    'travel_levels_apply',
  ])
    assert.ok(names.includes(n), n);
  for (const n of names) assert.doesNotMatch(n, /approve|reject|return|publish_now|merge|delete|handover/i, n);
  const only = await connect(await buildServer({ env: { CDC_SITE_URL: 'http://127.0.0.1:1/x', CDC_MCP_TOOLS: 'site' }, validator }));
  assert.ok(!(await only.listTools()).tools.some((t) => t.name.startsWith('intl_')), 'CDC_MCP_TOOLS 可只開一組');
});

test('applyEdits／setPath：只改指定欄位；不能改 id、type；replace 要剛好命中一次；擋原型鏈路徑', () => {
  const { item, changed } = applyEdits(FAQ, {
    set: { summary: '新摘要。' },
    replace: [{ field: 'answerMarkdown', find: '請儘速就醫', replace: '請立即就醫' }],
  });
  assert.equal(item.summary, '新摘要。');
  assert.match(item.answerMarkdown, /請立即就醫/);
  assert.equal(FAQ.summary, '出現發燒請儘速就醫。告知醫師旅遊史。', '不改原物件');
  assert.deepEqual(changed, ['summary', 'answerMarkdown']);
  assert.equal(
    applyEdits(FAQ, { replace: [{ field: 'summary', find: '旅遊史', replace: '$& 與接觸史' }] }).item.summary,
    '出現發燒請儘速就醫。告知醫師$& 與接觸史。',
    '取代文字照字面',
  );
  assert.throws(() => applyEdits(FAQ, { set: { id: 'faq.x' } }), /ID|型別/);
  assert.throws(() => applyEdits(FAQ, { set: { type: 'news' } }), /ID|型別/);
  assert.throws(() => applyEdits(FAQ, { replace: [{ field: 'answerMarkdown', find: '不存在的字', replace: 'x' }] }));
  assert.throws(() => applyEdits({ ...FAQ, answerMarkdown: '就醫就醫' }, { replace: [{ field: 'answerMarkdown', find: '就醫', replace: 'x' }] }));
  for (const bad of ['__proto__.x', 'a.constructor', 'prototype', 'a..b']) assert.throws(() => setPath({}, bad, 1), bad);
  const o = {};
  setPath(o, 'languages.en.status', 'draft');
  assert.deepEqual(o, { languages: { en: { status: 'draft' } } });
});

test('端到端（記憶體 MCP 用戶端 → 真的閘道）：讀取 → 修改 → 送審，進一般車道並標 AI 協助；國際疫情試算後才能上架', async () => {
  const d = tmpDir();
  const seed = path.join(d, 'seed');
  fs.mkdirSync(path.join(seed, 'faq'), { recursive: true });
  fs.writeFileSync(path.join(seed, 'faq', 'old.json'), `${JSON.stringify(FAQ, null, 2)}\n`);
  const api = createGatewayApi({
    stateFile: path.join(d, 'state.json'),
    auditFile: path.join(d, 'audit.jsonl'),
    outboxDir: path.join(d, 'outbox'),
    gitProvider: createLocalGit({ dir: path.join(d, 'repo'), seedDir: seed }),
    validator,
    authAdapter: createDevAuth(),
    csrfSecret: 'test-secret',
    intl: { snapshotsDir: path.join(d, 'snap'), today: '2026-10-13' },
  });
  const srv = http.createServer(async (rq, rs) => {
    const u = new URL(rq.url, 'http://x');
    if (!(await api.handle(rq, rs, u.pathname, u.searchParams))) {
      rs.statusCode = 404;
      rs.end();
    }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const siteUrl = `http://127.0.0.1:${srv.address().port}`;
  try {
    const mk = async (auth) =>
      connect(await buildServer({ env: { CDC_MCP_TOOLS: 'site,intl' }, gw: createGatewayClient({ siteUrl, auth, agent: 'mcp:test' }), validator }));
    const wang = await mk('dev:demo-001');
    const who = parse(await wang.callTool({ name: 'whoami', arguments: {} }));
    assert.equal(who.user?.name ?? who.name, '王○安');
    const cur = parse(await wang.callTool({ name: 'get_content', arguments: { contentId: 'faq.old', type: 'faq' } }));
    assert.ok(cur.contentHash);
    const ed = await wang.callTool({
      name: 'edit_content',
      arguments: {
        contentId: 'faq.old',
        type: 'faq',
        baseHash: cur.contentHash,
        replace: [{ field: 'answerMarkdown', find: '請儘速就醫', replace: '請立即就醫' }],
      },
    });
    assert.ok(!ed.isError, ed.content[0].text);
    const draft = parse(ed);
    assert.equal(draft.aiAssisted?.label, 'AI 協助起草');
    // 用舊版本碼再改一次 ⇒ 閘道擋下（避免蓋掉別人的新版）——此處同一份送審，續寫要帶 submissionId
    const sub = parse(await wang.callTool({ name: 'submit_for_review', arguments: { submissionId: draft.submissionId ?? draft.id } }));
    assert.equal(sub.status, '審核中');
    assert.ok(sub.requiredApprovals >= 1);
    assert.match(sub.laneNotes.join('\n'), /AI 協助起草/);
    const onMain = await api.git.readFile('main', 'content/faq/old.json');
    assert.match(onMain, /請儘速就醫/, '送審不等於上線：main 還是舊內容');

    const chen = await mk('dev:demo-003');
    const dry = await chen.callTool({
      name: 'intl_dry_run',
      arguments: {
        items: [
          {
            disease: '登革熱',
            headline: '越南-登革熱病例上升',
            body: '越南南部登革熱病例較去年同期上升。',
            areas: [{ country: '越南', iso2: 'VN' }],
            publishedAt: '2026-10-12T08:00:00+08:00',
          },
        ],
      },
    });
    assert.ok(!dry.isError, dry.content[0].text);
    const dj = parse(dry);
    assert.ok(dj.confirmToken, JSON.stringify(dj));
    const bad = await chen.callTool({ name: 'intl_publish', arguments: { confirmToken: 'nope' } });
    assert.equal(bad.isError, true);
    const pub = await chen.callTool({ name: 'intl_publish', arguments: { confirmToken: dj.confirmToken } });
    assert.ok(!pub.isError, pub.content[0].text);
    assert.equal(parse(pub).published, true);
    assert.equal((await chen.callTool({ name: 'intl_publish', arguments: { confirmToken: dj.confirmToken } })).isError, true, '確認碼用過就失效');
    // 王○安（急性組）沒有國際疫情權限：MCP 不會多給
    const deny = await wang.callTool({
      name: 'intl_dry_run',
      arguments: { items: [{ disease: '登革熱', headline: '越南-登革熱', body: '越南南部登革熱病例上升中。', areas: [{ country: '越南', iso2: 'VN' }] }] },
    });
    assert.equal(deny.isError, true);
    assert.match(deny.content[0].text, /疫情中心|403/);
  } finally {
    srv.close();
  }
});

test('search_content：讀公開 API 的 meta＋data 外殼，依標題與內文排序', async () => {
  const fake = {
    publicJson: async (p) =>
      p === '/v1/faq.json'
        ? {
            meta: {},
            data: [
              { id: 'faq.a', type: 'faq', title: '哪裡有抗蛇毒血清？', summary: '醫院' },
              { id: 'faq.b', type: 'faq', title: '登革熱發燒後幾天內要就醫？', summary: '24 小時內就醫', answerMarkdown: '出現發燒…' },
            ],
          }
        : { meta: {}, data: [] },
  };
  const client = await connect(await buildServer({ env: { CDC_MCP_TOOLS: 'site' }, gw: fake, validator }));
  const r = parse(await client.callTool({ name: 'search_content', arguments: { query: '登革熱 就醫' } }));
  assert.equal(r.results[0].contentId, 'faq.b');
  assert.ok(!r.results.some((x) => x.contentId === 'faq.a'));
});
