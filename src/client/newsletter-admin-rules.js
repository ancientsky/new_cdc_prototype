// 電子報名單管理（第一百零七輪）：後台 /admin/newsletter/ 與寫入閘道 /api/gateway/newsletter/* 共用的純函式。
//
// 為什麼放 src/client、與閘道共用：同一套「誰能看、看得到什麼、停寄要寫什麼、匯出哪些欄位」在伺服器（正式環境查機關資料庫）
// 與瀏覽器（GitHub Pages 示範站查這台瀏覽器的模擬訂閱）都要用。只寫一份，兩邊才不會一邊遮罩、一邊不遮罩。
//
// 設計原則（理由見 docs/architecture-decisions.md §19.1、docs/deploy.md §11.6）：
//   1. 預設只給「看得到人數與遮罩信箱」：名單是個資，公關室日常只需要知道有多少人訂、訂了什麼，不需要看完整信箱。
//   2. 查單一信箱要「先知道信箱」：民眾來電說「我沒收到」或「幫我退訂」時，承辦人輸入對方給的信箱查狀態；回應仍是遮罩。
//   3. 完整信箱只出現在「匯出」，而且只有平台管理（資訊室）能匯出、一定要寫原因、每次都留稽核紀錄。
//   4. 停寄（後台代為退訂）不寄任何信、只留抑制紀錄；之後同一信箱再申請，照樣要雙重確認。
//   5. 這裡沒有「新增訂閱者」與「匯入名單」：訂閱只能由信箱主人自己完成雙重確認（舊站名單搬遷另見 docs/migration-handover.md MIG-12）。
import { maskEmail, normalizeEmail, emailProblem, TOPIC_IDS, FREQUENCIES, MAIL_LANGS, topicName } from './subscribe-rules.js';

/** 可以進名單管理頁的後台角色：內容總編輯（公關室，電子報業務）與平台管理（資訊室，系統維運） */
export const NEWSLETTER_ROLES = ['chief-editor', 'platform'];
/** 可以匯出完整信箱的角色：只有平台管理。公關室要寄信不需要名單檔——寄送由系統排程直接讀名單 */
export const NEWSLETTER_EXPORT_ROLES = ['platform'];
export const canViewNewsletter = (roles = []) => roles.some((r) => NEWSLETTER_ROLES.includes(r));
export const canExportNewsletter = (roles = []) => roles.some((r) => NEWSLETTER_EXPORT_ROLES.includes(r));

export const STATUS_IDS = ['confirmed', 'pending', 'unsubscribed'];
export const STATUS_LABEL = { confirmed: '已確認', pending: '待確認', unsubscribed: '已退訂／停寄' };
export const FREQUENCY_LABEL = { instant: '即時', weekly: '每週摘要' };
export const LANG_LABEL = { 'zh-TW': '中文', en: 'English' };

/** 後台停寄的原因（代碼進稽核與資料；附註只在「其他」時必填） */
export const SUPPRESS_REASONS = {
  'owner-request': '信箱主人來電或來信要求停寄',
  bounce: '信箱不存在（寄信服務回報硬退信）',
  complaint: '收件人檢舉為垃圾信',
  other: '其他（請寫附註）',
};
export const NOTE_MAX = 200;
export const EXPORT_REASON_MIN = 6;
export const EXPORT_REASON_MAX = 200;
export const LIST_PAGE_MAX = 200;
const DAY = 864e5;

/** 附註與匯出原因不能夾帶個資：看起來像信箱或電話就退回（稽核紀錄要能給資安人員看，不能變成另一份名單） */
export function textProblem(s, { min = 0, max = NOTE_MAX } = {}) {
  const v = String(s ?? '').trim();
  if (v.length < min) return min ? 'required' : null;
  if (v.length > max) return 'too_long';
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(v) || /(?:\+?886|0)9\d{2}[-\s]?\d{3}[-\s]?\d{3}|\d{2,4}-\d{6,8}/.test(v)) return 'pii';
  return null;
}
export const TEXT_PROBLEM_LABEL = { required: '請填寫', too_long: `太長（最多 ${NOTE_MAX} 字）`, pii: '請不要寫信箱或電話等個人資料，稽核紀錄會保存一年以上' };

/** 給後台看的一列：只有遮罩信箱，沒有 token、沒有完整信箱 */
export function adminRow(s) {
  return {
    id: s.id,
    email: maskEmail(s.email),
    status: s.status,
    topics: [...(s.topics ?? [])],
    frequency: s.frequency ?? null,
    lang: s.lang ?? null,
    createdAt: s.createdAt ?? null,
    confirmedAt: s.confirmedAt ?? null,
    unsubscribedAt: s.status === 'unsubscribed' ? s.unsubscribedAt ?? null : null,
    suppress: s.status === 'unsubscribed' && s.suppressReason ? { reason: s.suppressReason, by: s.suppressedBy ?? null, note: s.suppressNote ?? '' } : null,
  };
}

/** 統計：只算數字，不含任何信箱。byTopic／byFrequency／byLang 只算「已確認」的人（真的會收到信的人） */
export function newsletterSummary(subs = [], now = Date.now()) {
  const byStatus = Object.fromEntries(STATUS_IDS.map((k) => [k, 0]));
  const byTopic = Object.fromEntries(TOPIC_IDS.map((k) => [k, 0]));
  const byFrequency = Object.fromEntries(FREQUENCIES.map((k) => [k, 0]));
  const byLang = Object.fromEntries(MAIL_LANGS.map((k) => [k, 0]));
  const last30 = { confirmed: 0, unsubscribed: 0 };
  let suppressedByStaff = 0;
  const recent = (iso) => iso && now - Date.parse(iso) <= 30 * DAY;
  for (const s of subs) {
    if (byStatus[s.status] != null) byStatus[s.status] += 1;
    if (s.status === 'confirmed') {
      for (const t of s.topics ?? []) if (byTopic[t] != null) byTopic[t] += 1;
      if (byFrequency[s.frequency] != null) byFrequency[s.frequency] += 1;
      if (byLang[s.lang] != null) byLang[s.lang] += 1;
      if (recent(s.confirmedAt)) last30.confirmed += 1;
    }
    if (s.status === 'unsubscribed') {
      if (recent(s.unsubscribedAt)) last30.unsubscribed += 1;
      if (s.suppressReason) suppressedByStaff += 1;
    }
  }
  return { total: subs.length, byStatus, byTopic, byFrequency, byLang, last30, suppressedByStaff };
}

/** 名單篩選（狀態、主題），最近有異動的在前；回傳原始物件，呼叫端再轉 adminRow */
export function filterSubscribers(subs = [], { status = '', topic = '' } = {}) {
  return subs
    .filter((s) => (!status || s.status === status) && (!topic || (s.topics ?? []).includes(topic)))
    .sort((a, b) => String(b.updatedAt ?? b.createdAt ?? '').localeCompare(String(a.updatedAt ?? a.createdAt ?? '')));
}

export function cleanFilter(f = {}) {
  return { status: STATUS_IDS.includes(f.status) ? f.status : '', topic: TOPIC_IDS.includes(f.topic) ? f.topic : '' };
}

/** 依信箱查一筆（大小寫、前後空白不計）。信箱格式不對回 { error:'invalid' } */
export function findByEmail(subs = [], email) {
  const e = normalizeEmail(email);
  if (emailProblem(e)) return { error: 'invalid' };
  return { sub: subs.find((s) => s.email === e) ?? null };
}

/**
 * 後台停寄：把一位訂閱者標成已退訂，留抑制紀錄（誰、為什麼）。冪等。不寄信。
 * @returns {{ ok: true, already?: boolean, row: object } | { ok: false, error: string, fields?: object }}
 */
export function suppressSubscriber(data, { id, reason, note = '', by, at = new Date().toISOString() }) {
  const s = (data?.subscriptions ?? []).find((x) => x.id === id);
  if (!s || typeof id !== 'string') return { ok: false, error: 'notfound' };
  const fields = {};
  if (!Object.hasOwn(SUPPRESS_REASONS, reason)) fields.reason = 'invalid';
  const np = textProblem(note, { min: reason === 'other' ? 2 : 0 });
  if (np) fields.note = np;
  if (Object.keys(fields).length) return { ok: false, error: 'invalid', fields };
  if (s.status === 'unsubscribed') return { ok: true, already: true, row: adminRow(s) };
  Object.assign(s, { status: 'unsubscribed', unsubscribedAt: at, updatedAt: at, topics: [], confirmToken: null, suppressReason: reason, suppressedBy: String(by ?? ''), suppressNote: String(note ?? '').trim() });
  return { ok: true, row: adminRow(s) };
}

/** 匯出表格（CSV／ODS 共用）：只有「已確認」的人；第一列是欄名 */
export function exportTable(subs = [], { topic = '' } = {}) {
  const list = filterSubscribers(subs, { status: 'confirmed', topic });
  return [
    ['信箱', '主題', '頻率', '信件語言', '確認時間'],
    ...list.map((s) => [s.email, (s.topics ?? []).map((t) => topicName(t, 'zh-TW')).join('、'), FREQUENCY_LABEL[s.frequency] ?? s.frequency, LANG_LABEL[s.lang] ?? s.lang, s.confirmedAt ?? '']),
  ];
}
