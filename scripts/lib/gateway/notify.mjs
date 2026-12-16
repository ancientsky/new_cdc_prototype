// @ts-check
// 寫入閘道的通知（第三十輪）：送審 → 通知審核人；退回／核准上線 → 通知承辦人。
// 跟第二十八輪電子報一樣「不真的寄」：Email 寫成 .eml 到 .local/outbox/，Google Chat 訊息寫成 JSON 到 .local/outbox/gchat/。
// 第八十六輪：署內沒有 Teams，即時通知改走 Google Chat（規格 INT-03）。設了 GOOGLE_CHAT_WEBHOOK 就同時真的送到聊天室；
// 沒設（原型、測試）只寫檔。Email 正式環境換成 SMTP（機關郵件主機），內容格式不變。
// 通知內文只用同事的語言（送審、退回、核准上線），不出現任何 Git 用語。
import fs from 'node:fs';
import path from 'node:path';
import { buildEml, writeEml } from '../mail-outbox.mjs';
/** HTML 跳脫（不引入 render.mjs，閘道模組自成一體） */
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const KIND_TEXT = {
  // 第五十輪：重新審閱（到期內容由權責單位確認仍正確）另外標明，審核人才知道要看的是「內容是否仍正確」而不是修改處
  submitted: { subject: (s) => `【請審核${s.reReview ? '・重新審閱' : ''}】${s.title}`, lead: (s) => (s.reReview ? `${s.editorName} 確認這筆到期內容仍正確，送出重新審閱，請您審核；核准後最後審閱日更新為今天。` : `${s.editorName} 送審了一筆內容，請您審核。`), action: '開啟審核畫面' },
  returned: { subject: (s) => `【已退回】${s.title}`, lead: (s) => `${s.actorName} 退回了您送審的內容，請依意見修改後再送審。`, action: '開啟並修改' },
  approved: { subject: (s) => (s.reReview ? `【已重新審閱】${s.title}` : `【已核准上線】${s.title}`), lead: (s) => (s.reReview ? `${s.actorName} 核准了您送出的重新審閱，最後審閱日已更新為 ${s.reviewedAt}；網站下次更新後離開逾期清單、回到 AI 引用範圍。` : `${s.actorName} 核准了您送審的內容${s.scheduled ? `，將於 ${s.scheduled} 上線` : '，網站將在下次更新時上線'}。`), action: '查看內容' },
  partial: { subject: (s) => `【已核准 ${s.approvals}/${s.required}】${s.title}`, lead: (s) => `${s.actorName} 已核准，還需要 ${s.required - s.approvals} 位審核。`, action: '查看內容' },
  'post-publish': { subject: (s) => `【上線後複核】${s.title}`, lead: (s) => `${s.editorName} 的內容已依快速上線規則上線，請於 ${s.hours} 小時內複核。`, action: '開啟審核畫面' },
};

/**
 * Google Chat Incoming Webhook 網址檢查：只接受 https://chat.googleapis.com/v1/spaces/{space}/messages?key=…&token=…
 * 為什麼要檢查：webhook 網址來自環境變數，打錯（或被改成別的主機）時閘道會把審核通知（含內容標題與後台連結）送到別處。
 * 網址本身含 key 與 token，等同密碼：只放環境變數／祕密管理，不寫進設定檔、不印到 log。
 * @param {string|undefined|null} url @returns {URL|null}
 */
export function parseChatWebhook(url) {
  if (!url) return null;
  let u;
  try { u = new URL(url); } catch { throw new Error('GOOGLE_CHAT_WEBHOOK 不是合法網址'); }
  if (u.protocol !== 'https:' || u.hostname !== 'chat.googleapis.com' || !/^\/v1\/spaces\/[^/]+\/messages$/.test(u.pathname) || !u.searchParams.get('key') || !u.searchParams.get('token')) {
    throw new Error('GOOGLE_CHAT_WEBHOOK 必須是 https://chat.googleapis.com/v1/spaces/…/messages?key=…&token=… 形式（Google Chat 聊天室「應用程式與整合 → Webhook」產生的網址）');
  }
  return u;
}

/** 從後台連結取出送審編號（?item= 或 ?gw=），當 Google Chat 的 threadKey；取不到就用內容標題 */
function threadKeyOf(ctx) {
  const m = /[?&](?:item|gw)=([^&#]+)/.exec(ctx.link ?? '');
  const raw = ctx.threadKey ?? (m ? decodeURIComponent(m[1]) : ctx.title);
  return String(raw).replace(/[^\w.-]/g, '_').slice(0, 120) || 'cdc-web';
}

/**
 * Google Chat 訊息本體（cardsV2）。text 是通知中心與手機推播看到的那一行；卡片給聊天室裡點開看。
 * 收件人只列姓名：Incoming Webhook 只能用 Chat 的使用者 ID（users/123…）標註，不能用 Email；
 * 正式環境若要真的 @ 到人，需由 Workspace 管理員提供 AD 帳號 → Chat 使用者 ID 對照（docs/deploy.md §36）。
 */
export function buildChatMessage({ kind, subject, lead, ctx, action }) {
  const names = ctx.to.map((w) => w.name).join('、');
  const facts = [ctx.unitName ? `權責單位：${ctx.unitName}` : '', ctx.comment ? `意見：${ctx.comment}` : ''].filter(Boolean);
  return {
    threadKey: threadKeyOf(ctx),
    body: {
      text: `${subject}（${names}）`,
      cardsV2: [{
        cardId: `cdc-web-${kind}`,
        card: {
          header: { title: subject, subtitle: `收件人：${names}` },
          sections: [{
            widgets: [
              { textParagraph: { text: esc(lead) } },
              ...facts.map((f) => ({ textParagraph: { text: esc(f) } })),
              { buttonList: { buttons: [{ text: action, onClick: { openLink: { url: ctx.link } } }] } },
            ],
          }],
        },
      }],
    },
  };
}

/**
 * Webhook 請求：threadKey 放在訊息本體的 thread.threadKey（Google Chat 文件的作法；網址上的 threadKey 參數已被標為舊式），
 * 網址只加 messageReplyOption，讓同一個 threadKey 回到同一串、第一次則開新串。
 * @returns {{ url: string, body: string }}
 */
export function chatRequest(webhookHref, msg) {
  const u = new URL(webhookHref);
  u.searchParams.delete('threadKey');
  u.searchParams.set('messageReplyOption', 'REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD');
  return { url: u.href, body: JSON.stringify({ ...msg.body, thread: { threadKey: msg.threadKey } }) };
}

/** 真的送出（有設定 webhook 才會走到）。不等回應、不讓通知失敗擋住送審；失敗交給 onError（閘道記稽核）。 */
function postChat(webhook, msg, fetchImpl, onError) {
  const req = chatRequest(webhook.href, msg);
  Promise.resolve()
    .then(() => fetchImpl(req.url, { method: 'POST', headers: { 'content-type': 'application/json; charset=UTF-8' }, body: req.body, signal: AbortSignal.timeout(10_000) }))
    .then((r) => { if (!r.ok) onError?.({ channel: 'google-chat', status: r.status }); })
    .catch((e) => onError?.({ channel: 'google-chat', error: String(e?.name ?? 'error') }));
}

/**
 * @param {{ outboxDir: string, now?: () => number, chatWebhook?: string, fetchImpl?: typeof fetch, onError?: (e: any) => void }} opts
 */
export function createNotifier({ outboxDir, now = () => Date.now(), chatWebhook = '', fetchImpl = globalThis.fetch, onError }) {
  const chatDir = path.join(outboxDir, 'gchat');
  const webhook = parseChatWebhook(chatWebhook);
  /**
   * @param {keyof typeof KIND_TEXT} kind
   * @param {{ to: {account:string,name:string,email?:string|null}[], title: string, link: string, comment?: string, onFailed?: (e: any) => void, [k: string]: any }} ctx
   * @returns {{ emails: string[], chat: string[], state: 'none'|'outbox'|'queued' }}
   */
  function send(kind, ctx) {
    const k = KIND_TEXT[kind];
    if (!k || !ctx.to?.length) return { emails: [], chat: [], state: 'none' };
    const subject = k.subject(ctx);
    const lead = k.lead(ctx);
    const lines = [lead, '', `內容：${ctx.title}`, ctx.unitName ? `權責單位：${ctx.unitName}` : '', ctx.comment ? `意見：${ctx.comment}` : '', '', `${k.action}：${ctx.link}`, '', '（本信由疾管署網站內容管理系統自動發出；原型環境只寫入本機資料夾，不會真的寄出。）'].filter((x, i, arr) => x !== '' || arr[i - 1] !== '');
    const text = lines.join('\n');
    const html = `<p>${esc(lead)}</p><p>內容：<strong>${esc(ctx.title)}</strong>${ctx.unitName ? `<br>權責單位：${esc(ctx.unitName)}` : ''}</p>${ctx.comment ? `<blockquote>${esc(ctx.comment)}</blockquote>` : ''}<p><a href="${esc(ctx.link)}">${esc(k.action)}</a></p><p style="color:#666">本信由疾管署網站內容管理系統自動發出。</p>`;
    const emails = [];
    const chat = [];
    const date = new Date(now());
    for (const who of ctx.to) {
      if (who.email) {
        const eml = buildEml({ fromName: '疾管署網站內容管理系統', to: who.email, subject, text, html, date, headers: { 'X-CDC-Prototype': 'simulated message; written to the local outbox, never sent', 'Auto-Submitted': 'auto-generated', 'X-CDC-Gateway-Event': kind } });
        emails.push(writeEml(outboxDir, `gateway-${kind}`, eml, date));
      }
    }
        // Google Chat（第八十六輪，規格 INT-03）：署內不用 Teams，改發到單位聊天室的 Incoming Webhook。
    // 一則訊息列出所有收件人；同一件送審（submission）的通知用 threadKey 串在同一個討論串，審核人一眼看完來龍去脈。
    const msg = buildChatMessage({ kind, subject, lead, ctx, action: k.action });
    fs.mkdirSync(chatDir, { recursive: true });
    const stamp = date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const n = fs.readdirSync(chatDir).filter((f) => f.endsWith('.json')).length + 1;
    const name = `${stamp}-${String(n).padStart(4, '0')}-${kind.replace(/[^a-z-]/g, '')}.json`;
    fs.writeFileSync(path.join(chatDir, name), `${JSON.stringify({ threadKey: msg.threadKey, message: msg.body }, null, 2)}\n`);
    chat.push(`gchat/${name}`);
    // 第一百輪（#234）：回傳「可證」的狀態給閘道顯示——webhook 是非同步的，只能說「已排入傳送」；之後失敗再由 ctx.onFailed 改成 failed。
    // 沒有 webhook ⇒ 只寫入送件匣（原型）。任何情況都不代表對方已讀。
    if (webhook) postChat(webhook, msg, fetchImpl, (e) => { onError?.(e); ctx.onFailed?.(e); });
    return { emails, chat, state: webhook ? 'queued' : 'outbox' };
  }
  return { send, outboxDir };
}
