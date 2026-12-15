#!/usr/bin/env node
// 每日待辦彙整（第九十二輪；docs/admin-governance.md §5）：每個單位一則 Google Chat 訊息，列逾期審閱、7 日內到期、連動待辦、等待審核。
//
// 用法：npm run digest:daily -- [--today YYYY-MM-DD] [--send] [--admin-base https://cms.example] [--state .local/gateway-state.json]
//   預設只寫檔（.local/outbox/gchat/digest-日期-單位.json）並印摘要，不連網。
//   --send：真的送出。網址來自環境變數（等同密碼，不寫進設定檔）：
//     GOOGLE_CHAT_DIGEST_WEBHOOKS＝JSON 物件 {"unit.acute-infectious":"https://chat.googleapis.com/…", …}（每個單位自己的聊天室）
//     沒設的單位改送 GOOGLE_CHAT_WEBHOOK（全署共用聊天室）；兩個都沒有就只寫檔。
//   正式環境：資訊室排程器每個上班日早上 8:30 跑一次。沒有待辦的單位不發。
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../site.config.mjs';
import { loadSite, ROOT } from './lib/load.mjs';
import { applyGovernance } from './lib/governance.mjs';
import { resolveToday } from './lib/demo-clock.mjs';
import { unitDigests, digestMessage, pendingReviewByUnit } from './lib/admin-digest.mjs';
import { parseChatWebhook } from './lib/gateway/notify.mjs';

export function parseArgs(argv) {
  const out = { today: undefined, send: false, adminBase: 'http://localhost:4173', state: path.join(ROOT, '.local', 'gateway-state.json'), out: path.join(ROOT, '.local', 'outbox', 'gchat') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--send') out.send = true;
    else if (a === '--today') out.today = argv[++i];
    else if (a === '--admin-base') out.adminBase = String(argv[++i] ?? '').replace(/\/+$/, '');
    else if (a === '--state') out.state = argv[++i];
    else if (a === '--out') out.out = argv[++i];
    else throw new Error(`看不懂的參數：${a}`);
  }
  if (out.today != null && !/^\d{4}-\d{2}-\d{2}$/.test(out.today)) throw new Error('--today 要是 YYYY-MM-DD');
  if (!/^https?:\/\/[^\s/]+/.test(out.adminBase)) throw new Error('--admin-base 要是 http(s) 網址');
  return out;
}

/** 單位 → webhook（URL 物件）；設定錯誤直接丟錯，不要默默送錯地方 */
export function webhooksFrom(env = process.env) {
  const map = {};
  if (env.GOOGLE_CHAT_DIGEST_WEBHOOKS) {
    let j;
    try { j = JSON.parse(env.GOOGLE_CHAT_DIGEST_WEBHOOKS); } catch { throw new Error('GOOGLE_CHAT_DIGEST_WEBHOOKS 不是 JSON'); }
    for (const [u, url] of Object.entries(j ?? {})) { if (!/^unit\.[a-z0-9-]+$/.test(u)) throw new Error(`GOOGLE_CHAT_DIGEST_WEBHOOKS 的鍵要是單位 ID：${u}`); map[u] = parseChatWebhook(String(url)); }
  }
  return { byUnit: map, fallback: parseChatWebhook(env.GOOGLE_CHAT_WEBHOOK || '') };
}

async function main() {
  let a, hooks;
  try { a = parseArgs(process.argv.slice(2)); hooks = a.send ? webhooksFrom() : null; } catch (e) { console.error(`[digest] ${e.message}`); process.exit(1); }
  const site = loadSite(config);
  site.today = resolveToday(a.today);
  applyGovernance(site);
  let state = null;
  try { state = JSON.parse(fs.readFileSync(a.state, 'utf8')); } catch { /* 沒有閘道狀態檔：不列等待審核 */ }
  const list = unitDigests(site, { pendingReview: pendingReviewByUnit(state) });
  fs.mkdirSync(a.out, { recursive: true });
  let sent = 0, written = 0, failed = 0;
  for (const d of list) {
    const msg = digestMessage(d, { adminBase: a.adminBase });
    if (!msg) continue;
    const file = path.join(a.out, `digest-${site.today.replace(/-/g, '')}-${d.unit.replace(/^unit\./, '')}.json`);
    fs.writeFileSync(file, `${JSON.stringify({ threadKey: msg.threadKey, message: msg.body }, null, 2)}\n`);
    written++;
    console.log(`[digest] ${msg.body.text}`);
    const hook = hooks ? (hooks.byUnit[d.unit] ?? hooks.fallback) : null;
    if (!hook) continue;
    const u = new URL(hook.href);
    u.searchParams.set('threadKey', msg.threadKey);
    u.searchParams.set('messageReplyOption', 'REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD');
    try {
      const r = await fetch(u.href, { method: 'POST', headers: { 'content-type': 'application/json; charset=UTF-8' }, body: JSON.stringify(msg.body), signal: AbortSignal.timeout(10_000) });
      if (r.ok) sent++; else { failed++; console.error(`[digest] ${d.name} 送出失敗：HTTP ${r.status}`); }
    } catch (e) { failed++; console.error(`[digest] ${d.name} 送出失敗：${e?.name ?? 'error'}`); }
  }
  console.log(`[digest] ${site.today}：${list.length} 個單位，${written} 則有待辦（寫入 ${path.relative(ROOT, a.out)}/）${a.send ? `，送出 ${sent}、失敗 ${failed}` : '；加 --send 才會真的送出'}`);
  if (failed) process.exit(2);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
