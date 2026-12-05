// 第七十七輪：疫情報導上架 MCP 工具（scripts/mcp/tools-bulletin.mjs）。
// 用 SDK 的記憶體傳輸接上真的 McpServer 與 Client（順便證明工具有正確列出），閘道用假物件記錄 POST 內容，不需要真的閘道。
// 樣本：content/assets/article.teb-42-19-1/teb-42-19-1.pdf（第 42 卷第 19 期第 1 篇，真實文章）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, copyFileSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { registerBulletinTools } from '../scripts/mcp/tools-bulletin.mjs';
import { GatewayCallError } from '../scripts/mcp/gateway-client.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'content/assets');
const SAMPLE = path.join(ASSETS, 'article.teb-42-19-1/teb-42-19-1.pdf');
const SAMPLE_BYTES = readFileSync(SAMPLE);

const pub = (vol, no, date) => ({
  id: `publication.bulletin-${vol}-${no}`,
  type: 'publication',
  title: `疫情報導 第 ${vol} 卷第 ${no} 期`,
  pubType: 'bulletin',
  volume: vol,
  issue: no,
  publishedAt: date,
  articles: [],
});

/** 假閘道：公開 API 回固定清單；POST 記錄下來 */
function fakeGw({ issues = [pub(42, 18, '2026-09-22')], post } = {}) {
  const posts = [];
  let n = 0;
  return {
    posts,
    siteUrl: 'http://127.0.0.1:4179/new_cdc_prototype',
    async publicJson(p) {
      if (p === '/v1/publications.json') return { meta: {}, data: issues };
      if (p === '/v1/articles.json') return { meta: {}, data: [] };
      if (p === '/v1/bulletin-categories.json') throw new GatewayCallError(404, 'public_api', 'not found');
      throw new Error(p);
    },
    async get(p) {
      if (p.startsWith('/current')) return { exists: false };
      throw new Error(p);
    },
    async post(p, body) {
      posts.push({ path: p, body });
      if (post) return post(p, body);
      n += 1;
      return {
        status: 200,
        body: {
          id: body.submissionId ?? 'gw-20261205-abc123',
          statusLabel: p === '/submit' ? '待審核' : '草稿',
          laneLabel: '一般',
          laneNotes: ['AI 協助的送審件走一般車道'],
          aiAssisted: true,
          contentHash: `hash${n}`,
          requiredApprovals: 1,
        },
      };
    },
  };
}

async function connect(gw, opts = {}) {
  const server = new McpServer({ name: 'test', version: '0.0.0' });
  registerBulletinTools(server, /** @type {any} */ (gw), { pdfRoots: [ASSETS], today: '2026-12-05', ...opts });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 't', version: '0.0.0' });
  await Promise.all([server.connect(st), client.connect(ct)]);
  const call = async (name, args) => {
    const r = await client.callTool({ name, arguments: args });
    const text = /** @type {any} */ (r.content)[0].text;
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = { text };
    }
    return { isError: !!r.isError, data };
  };
  return { client, call };
}

test('三個工具都有列出，讀 PDF 標成唯讀，送審說明寫明不會上線', async () => {
  const { client } = await connect(fakeGw());
  const { tools } = await client.listTools();
  const by = Object.fromEntries(tools.map((t) => [t.name, t]));
  for (const n of ['bulletin_read_pdf', 'bulletin_save_draft', 'bulletin_submit']) assert.ok(by[n], n);
  assert.equal(by.bulletin_read_pdf.annotations?.readOnlyHint, true);
  assert.notEqual(by.bulletin_save_draft.annotations?.readOnlyHint, true);
  assert.match(by.bulletin_submit.description, /確/);
  assert.match(by.bulletin_submit.description, /不會讓文章上線/);
  assert.deepEqual(Object.keys(/** @type {any} */ (by.bulletin_read_pdf.inputSchema).properties), ['path']);
});

test('bulletin_read_pdf：真實 42(19) 文章抽出篇名、作者、卷期、頁碼、DOI、分類、段落、圖與參考文獻', async () => {
  const { call } = await connect(fakeGw());
  const { isError, data } = await call('bulletin_read_pdf', { path: SAMPLE });
  assert.equal(isError, false, JSON.stringify(data));
  assert.match(data.draftKey, /^bul-[0-9a-f]{12}$/);
  assert.match(data.title, /嬰兒型肉毒桿菌中毒/);
  assert.match(data.titleEn, /Infant Botulism/);
  assert.equal(data.authors.length, 7);
  assert.equal(data.authors.filter((a) => a.corresponding).length, 1);
  assert.equal(data.affiliations.length, 2);
  assert.deepEqual(data.issue, { id: 'publication.bulletin-42-19', volume: 42, number: 19, date: '2026-10-06', existing: false });
  assert.equal(data.suggestedArticleNo, 1);
  assert.equal(data.articleId, 'article.teb-42-19-1');
  assert.equal(data.pages, '182-188');
  assert.equal(data.doi, '10.6524/EB.202610_42(19).0001');
  assert.equal(data.category?.key, 'investigation');
  assert.ok(data.abstractChars > 100);
  assert.ok(data.sections.includes('討論及建議'));
  assert.equal(data.referencesCount, 11);
  const fig = data.figures.find((f) => f.kind === '圖' && f.no === 1);
  assert.equal(fig?.image, 'fig-1.png', '圖一配到 PDF 第 2 頁的內嵌圖');
  assert.ok(
    data.warnings.some((w) => /兩個不同的 DOI/.test(w)),
    '稿件裡 DOI 不一致要提醒',
  );
  assert.ok(data.warnings.some((w) => /替代文字/.test(w)));
  assert.ok(Array.isArray(data.report) && data.report.length > 5);
  assert.match(data.extraction, /1 張圖已配到圖說/);
  assert.equal(data.pdf.file, 'teb-42-19-1.pdf');
});

test('bulletin_read_pdf：允許資料夾以外、symlink 指到外面、不是 PDF 都拒絕', async () => {
  const outside = mkdtempSync(path.join(os.tmpdir(), 'r77-out-'));
  const allowed = mkdtempSync(path.join(os.tmpdir(), 'r77-in-'));
  copyFileSync(SAMPLE, path.join(outside, 'a.pdf'));
  symlinkSync(path.join(outside, 'a.pdf'), path.join(allowed, 'link.pdf'));
  writeFileSync(path.join(allowed, 'fake.pdf'), 'hello');
  const { call } = await connect(fakeGw(), { pdfRoots: [allowed] });
  let r = await call('bulletin_read_pdf', { path: path.join(outside, 'a.pdf') });
  assert.equal(r.isError, true);
  assert.equal(r.data.error, 'path_not_allowed');
  r = await call('bulletin_read_pdf', { path: path.join(allowed, 'link.pdf') });
  assert.equal(r.isError, true);
  assert.equal(r.data.error, 'path_not_allowed', 'symlink 以實際位置判斷');
  r = await call('bulletin_read_pdf', { path: path.join(allowed, 'fake.pdf') });
  assert.equal(r.isError, true);
  assert.equal(r.data.error, 'not_pdf');
  r = await call('bulletin_read_pdf', { path: '/etc/passwd' });
  assert.equal(r.isError, true);
  assert.equal(r.data.error, 'not_pdf');
  r = await call('bulletin_read_pdf', { path: path.join(allowed, '..', path.basename(outside), 'a.pdf') });
  assert.equal(r.isError, true);
  assert.equal(r.data.error, 'path_not_allowed', '.. 也擋得住');
});

test('bulletin_save_draft：酬載與後台相同（article＋新卷期 companion＋PDF 與圖檔 files[]），第二次存接續同一件', async () => {
  const gw = fakeGw();
  const { call } = await connect(gw);
  const { data: read } = await call('bulletin_read_pdf', { path: SAMPLE });
  const r = await call('bulletin_save_draft', {
    draftKey: read.draftKey,
    articleNo: 1,
    overrides: { figureAlts: { 1: '時序圖：個案從發病、就醫到檢驗確診與公衛處置的經過' }, keywords: ['肉毒桿菌', '嬰兒'] },
  });
  assert.equal(r.isError, false, JSON.stringify(r.data));
  assert.equal(r.data.submissionId, 'gw-20261205-abc123');
  assert.equal(r.data.lane, '一般');
  assert.equal(r.data.aiAssisted, true);
  assert.equal(r.data.newIssue, 'publication.bulletin-42-19');
  assert.equal(gw.posts.length, 1);
  const { path: p, body } = gw.posts[0];
  assert.equal(p, '/drafts');
  assert.equal(body.baseHash, 'new');
  assert.equal(body.submissionId, undefined);
  assert.equal(body.item.type, 'article');
  assert.equal(body.item.id, 'article.teb-42-19-1');
  assert.equal(body.item.issueId, 'publication.bulletin-42-19');
  assert.equal(body.item.articleNo, 1);
  assert.deepEqual(body.item.keywords, ['肉毒桿菌', '嬰兒']);
  assert.equal(body.item.pdfUrl, '/files/article.teb-42-19-1/teb-42-19-1.pdf');
  assert.equal(body.companions.length, 1);
  assert.equal(body.companions[0].type, 'publication');
  assert.equal(body.companions[0].id, 'publication.bulletin-42-19');
  assert.equal('_new' in body.companions[0], false);
  const pdf = body.files.find((f) => f.name === 'teb-42-19-1.pdf');
  assert.ok(Buffer.from(pdf.base64, 'base64').equals(SAMPLE_BYTES), 'PDF 原檔以 base64 附上');
  const img = body.files.find((f) => f.name === 'fig-1.png');
  assert.ok(img, '圖一的 PNG 也附上');
  const png = Buffer.from(img.base64, 'base64');
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const fig = body.item.figures.find((f) => f.kind === 'figure' && f.no === 1);
  assert.equal(fig.file, 'fig-1.png');
  assert.match(fig.alt, /時序圖/);
  const assets = Object.fromEntries(body.item.assets.map((a) => [a.file, a]));
  assert.equal(assets['teb-42-19-1.pdf'].kind, 'attachment');
  assert.equal(assets['teb-42-19-1.pdf'].bytes, SAMPLE_BYTES.length);
  assert.equal(assets['fig-1.png'].kind, 'image');
  assert.equal(assets['fig-1.png'].bytes, png.length);
  assert.ok(assets['fig-1.png'].width > 0 && assets['fig-1.png'].height > 0);

  // 第二次存：同一件、帶上次的版本碼
  const r2 = await call('bulletin_save_draft', { draftKey: read.draftKey, articleNo: 1, overrides: { pages: '182-189' } });
  assert.equal(r2.isError, false);
  assert.equal(gw.posts[1].body.submissionId, 'gw-20261205-abc123');
  assert.equal(gw.posts[1].body.baseHash, 'hash1');
  assert.equal(gw.posts[1].body.item.pages, '182-189');
  assert.match(gw.posts[1].body.item.figures[0].alt, /時序圖/, '上次的替代文字保留');
});

test('bulletin_save_draft：卷期已在網站上就不帶 companion；沒給替代文字會暫用圖說並提醒', async () => {
  const gw = fakeGw({ issues: [pub(42, 19, '2026-10-06'), pub(42, 18, '2026-09-22')] });
  const { call } = await connect(gw);
  const { data: read } = await call('bulletin_read_pdf', { path: SAMPLE });
  assert.equal(read.issue.existing, true);
  const r = await call('bulletin_save_draft', { draftKey: read.draftKey, articleNo: 2 });
  assert.equal(r.isError, false);
  const { body } = gw.posts[0];
  assert.equal(body.companions, undefined);
  assert.equal(body.item.id, 'article.teb-42-19-2');
  assert.ok(r.data.warnings.some((w) => /暫用圖說/.test(w)));
  assert.match(body.item.figures[0].alt, /^圖1：/);
});

test('bulletin_save_draft：閘道 422 的欄位錯誤轉成白話清單；draftKey 過期要重讀', async () => {
  let t = Date.parse('2026-12-05T02:00:00Z');
  const gw = fakeGw({
    post: () => {
      throw new GatewayCallError(422, 'invalid', '內容沒有通過檢核', { fields: [{ field: 'doi', label: 'DOI', message: '格式不對' }] });
    },
  });
  const { call } = await connect(gw, { now: () => t });
  const { data: read } = await call('bulletin_read_pdf', { path: SAMPLE });
  const r = await call('bulletin_save_draft', { draftKey: read.draftKey, articleNo: 1 });
  assert.equal(r.isError, true);
  assert.equal(r.data.saved, false);
  assert.deepEqual(r.data.errors, ['DOI：格式不對']);
  t += 31 * 60 * 1000;
  const r2 = await call('bulletin_save_draft', { draftKey: read.draftKey, articleNo: 1 });
  assert.equal(r2.isError, true);
  assert.equal(r2.data.error, 'draft_expired');
});

test('bulletin_submit：只 POST /submit 帶 submissionId', async () => {
  const gw = fakeGw();
  const { call } = await connect(gw);
  const r = await call('bulletin_submit', { submissionId: 'gw-20261205-abc123' });
  assert.equal(r.isError, false);
  assert.deepEqual(gw.posts, [{ path: '/submit', body: { submissionId: 'gw-20261205-abc123' } }]);
  assert.equal(r.data.status, '待審核');
  const bad = await call('bulletin_submit', { submissionId: '../approve' });
  assert.equal(bad.isError, true, '送審件編號格式不對由輸入檢核擋下');
  assert.equal(gw.posts.length, 1);
});
