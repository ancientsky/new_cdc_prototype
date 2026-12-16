// 第八十六輪：閘道通知改 Google Chat（規格 INT-03）＋致醫界通函推播短版與 /v1/letters-push.json（INT-05）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNotifier, parseChatWebhook, buildChatMessage, chatRequest } from '../scripts/lib/gateway/notify.mjs';
import { letterPush, clip, stripLetterPrefix, PUSH_TITLE_MAX, PUSH_BODY_MAX } from '../scripts/lib/letter-push.mjs';
import { emitApi } from '../scripts/lib/emit-api.mjs';
import { ENDPOINTS } from '../scripts/lib/openapi.mjs';
import { govern, memWriter } from './helpers.mjs';

const WEBHOOK = 'https://chat.googleapis.com/v1/spaces/AAAA1234/messages?key=k-123&token=t-456';
const to = [{ account: 'demo-002', name: '林○慧', email: 'demo-002@cdc-prototype.invalid' }, { account: 'demo-004', name: '張○玲', email: null }];

test('webhook 網址只接受 chat.googleapis.com 的 spaces/…/messages，且要有 key 與 token', () => {
  assert.equal(parseChatWebhook(''), null);
  assert.equal(parseChatWebhook(WEBHOOK)?.hostname, 'chat.googleapis.com');
  for (const bad of ['http://chat.googleapis.com/v1/spaces/A/messages?key=a&token=b', 'https://evil.example/v1/spaces/A/messages?key=a&token=b', 'https://chat.googleapis.com/v1/spaces/A/messages?key=a', 'https://chat.googleapis.com.evil.example/v1/spaces/A/messages?key=a&token=b', 'not a url']) {
    assert.throws(() => parseChatWebhook(bad), /GOOGLE_CHAT_WEBHOOK/, bad);
  }
});

test('Chat 訊息：cardsV2、標題、收件人姓名、按鈕連結；同一件送審 threadKey 相同；內容會跳脫', () => {
  const ctx = { to, title: '登革熱 <b>Q&A</b>', unitName: '急性傳染病組', comment: '請補充', link: 'https://cms.example/admin/review/?item=gw-20261215-abc123' };
  const m = buildChatMessage({ kind: 'submitted', subject: '【請審核】登革熱', lead: '王○安 送審了一筆內容，請您審核。', ctx, action: '開啟審核畫面' });
  assert.equal(m.threadKey, 'gw-20261215-abc123');
  assert.match(m.body.text, /【請審核】登革熱（林○慧、張○玲）/);
  const card = m.body.cardsV2[0].card;
  assert.equal(card.header.title, '【請審核】登革熱');
  const widgets = card.sections[0].widgets;
  assert.equal(widgets.at(-1).buttonList.buttons[0].onClick.openLink.url, ctx.link);
  assert.ok(widgets.some((w) => w.textParagraph?.text === '權責單位：急性傳染病組'));
  const m2 = buildChatMessage({ kind: 'approved', subject: 's', lead: 'l', ctx: { ...ctx, link: 'https://cms.example/admin/publish/?gw=gw-20261215-abc123' }, action: 'a' });
  assert.equal(m2.threadKey, m.threadKey, '送審、退回、核准串在同一個討論串');
  const evil = buildChatMessage({ kind: 'returned', subject: 's', lead: '<script>', ctx: { ...ctx, comment: '<a href=x>' }, action: 'a' });
  assert.doesNotMatch(JSON.stringify(evil.body.cardsV2), /<script>|<a href/);
});

test('沒設 webhook：只寫 .local/outbox/gchat/，不連網；不再產生 Teams 卡片', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r86-'));
  let called = 0;
  const n = createNotifier({ outboxDir: dir, fetchImpl: /** @type {any} */ (async () => { called++; return { ok: true }; }) });
  const r = n.send('submitted', { to, title: 'T', editorName: '王○安', link: 'http://localhost/admin/review/?item=gw-1' });
  assert.equal(r.chat.length, 1);
  assert.equal(r.emails.length, 1, '只有有 email 的人收信');
  assert.equal(called, 0);
  assert.ok(!fs.existsSync(path.join(dir, 'teams')));
  const saved = JSON.parse(fs.readFileSync(path.join(dir, r.chat[0]), 'utf8'));
  assert.equal(saved.threadKey, 'gw-1');
  assert.ok(saved.message.cardsV2);
});

test('有設 webhook：POST 到同一網址加 messageReplyOption，threadKey 放訊息本體 thread.threadKey（Google Chat 文件作法，不放網址）；失敗交給 onError（記稽核），不丟例外', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r86-'));
  const calls = [];
  const errors = [];
  const n = createNotifier({ outboxDir: dir, chatWebhook: WEBHOOK, onError: (e) => errors.push(e), fetchImpl: /** @type {any} */ (async (url, init) => { calls.push({ url, init }); return { ok: false, status: 403 }; }) });
  n.send('returned', { to, title: 'T', actorName: '林○慧', comment: 'x', link: 'http://localhost/admin/publish/?gw=gw-9' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(calls.length, 1);
  const u = new URL(calls[0].url);
  assert.equal(u.searchParams.get('threadKey'), null, 'threadKey 不放網址');
  assert.deepEqual(JSON.parse(calls[0].init.body).thread, { threadKey: 'gw-9' });
  assert.equal(u.searchParams.get('messageReplyOption'), 'REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD');
  assert.equal(u.searchParams.get('token'), 't-456');
  assert.equal(calls[0].init.method, 'POST');
  assert.ok(JSON.parse(calls[0].init.body).cardsV2);
  assert.deepEqual(errors, [{ channel: 'google-chat', status: 403 }]);
  assert.doesNotMatch(JSON.stringify(errors), /t-456|k-123/, '稽核不記 webhook 祕密');
});

test('推播短版：承辦人填的優先；沒填時去掉「致醫界通函第 N 號：」再截短，標 auto', () => {
  assert.equal(stripLetterPrefix('致醫界通函第 622 號：國際麻疹疫情持續'), '國際麻疹疫情持續');
  assert.equal(clip('一二三四五', 5), '一二三四五');
  assert.equal(clip('一二三四五六', 5), '一二三四…');
  const long = { title: `致醫界通函第 600 號：${'很長的標題'.repeat(20)}`, summary: '摘'.repeat(500), letterNo: 600 };
  const a = letterPush(long);
  assert.equal(a.pushSource, 'auto');
  assert.ok([...a.title].length <= PUSH_TITLE_MAX && a.title.startsWith('通函 600：很長'));
  assert.ok([...a.body].length <= PUSH_BODY_MAX);
  const e = letterPush({ ...long, push: { title: '自訂標題', body: '自訂內容自訂內容自訂內容' } });
  assert.deepEqual(e, { title: '自訂標題', body: '自訂內容自訂內容自訂內容', sendAt: null, pushSource: 'editor' });
});

test('/v1/letters-push.json：只有通函、新到舊、每則都有 push；621／622 是承辦人寫的；OpenAPI 有描述', () => {
  const site = govern('2026-12-15');
  site.searchIndex = { public: [], pro: [] };
  const { files, write } = memWriter();
  emitApi(site, write);
  const out = JSON.parse(files.get('v1/letters-push.json')).data;
  assert.ok(out.length >= 5);
  assert.ok(out.every((x) => x.id.startsWith('news.') && x.push.title && x.push.body));
  assert.ok(out.every((x) => [...x.push.title].length <= PUSH_TITLE_MAX && [...x.push.body].length <= PUSH_BODY_MAX));
  for (let i = 1; i < out.length; i++) assert.ok(out[i - 1].publishedAt >= out[i].publishedAt);
  const l622 = out.find((x) => x.letterNo === 622);
  assert.equal(l622.push.pushSource, 'editor');
  assert.ok(ENDPOINTS.some((e) => e[0] === '/v1/letters-push.json'));
});

test('chatRequest：同一案件同一個 thread.threadKey、不同案件不同；webhook 網址原本帶的 threadKey 會被拿掉，key、token 保留', () => {
  const a1 = chatRequest(WEBHOOK, { threadKey: 'gw-1', body: { text: '送審' } });
  const a2 = chatRequest(WEBHOOK, { threadKey: 'gw-1', body: { text: '核准' } });
  const b = chatRequest(`${WEBHOOK}&threadKey=old`, { threadKey: 'gw-2', body: { text: '送審' } });
  assert.equal(JSON.parse(a1.body).thread.threadKey, JSON.parse(a2.body).thread.threadKey);
  assert.notEqual(JSON.parse(b.body).thread.threadKey, JSON.parse(a1.body).thread.threadKey);
  const u = new URL(b.url);
  assert.equal(u.searchParams.get('threadKey'), null);
  assert.equal(u.searchParams.get('token'), 't-456');
  assert.equal(JSON.parse(a1.body).text, '送審');
});
