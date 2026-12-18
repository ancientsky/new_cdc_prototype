// 稽核紀錄查詢的規則（第九十二輪，規格 SEC-20）：閘道 GET /api/gateway/audit 與後台 /admin/audit/ 共用。
// 為什麼放 src/client：同一套篩選在伺服器（正式環境查集中式稽核檔）與瀏覽器（示範站查本機登入紀錄）都要用，
// 兩邊的結果才一致；匯出 CSV／ODS 的欄位也只有一份。
// 稽核紀錄只能查、不能改：這裡沒有任何寫入或刪除函式；雜湊鏈驗證在 scripts/lib/gateway/store.mjs 的 verifyAudit。

/** 事件中文名稱（閘道寫的 action ＋ 瀏覽器示範登入的 kind） */
export const ACTION_LABEL = {
  login: '登入', logout: '登出', denied: '拒絕存取', 'unit-switch': '切換單位視角', expired: '工作階段失效', consent: '同意使用規範',
  auth: '身分驗證', 'csrf-origin': '來源檢查失敗', 'csrf-token': 'CSRF 權杖錯誤', rate_limited: '超過速率限制',
  'save-draft': '儲存草稿', submit: '送審', return: '退回', approve: '核准', publish: '上線', rereview: '重新審閱', handover: '接手', 'owner-change': '變更權責單位',
  'agent-denied': 'AI 代理人被拒', 'intl-epidemic-import': '國際疫情匯入', 'intl-epidemic-agent': '國際疫情（AI 代理人）',
  'travel-level-change': '旅遊等級調整', 'travel-level-schedule': '旅遊等級預約', 'notify-failed': '通知送出失敗', 'audit-query': '查詢稽核紀錄', 'batch-action': '批次操作',
  'newsletter-view': '查看電子報名單', 'newsletter-lookup': '查詢訂閱信箱', 'newsletter-suppress': '電子報停寄', 'newsletter-export': '匯出電子報名單',
  'volunteer-publish': '核可志工譯文', 'volunteer-return': '退回志工譯文', 'volunteer-resolve': '代為裁決志工譯文', 'volunteer-appoint': '指派語言召集人', 'volunteer-suspend': '志工停權', 'volunteer-export': '匯出志工貢獻紀錄',
};
export const RESULT_LABEL = { ok: '成功', denied: '拒絕', error: '錯誤', scheduled: '已預約', cancelled: '已取消', rejected: '退回' };
/** 正式環境稽核紀錄至少保存一年（契約與資安規範）；保留天數寫在回應裡，查詢頁顯示給管理者看 */
export const AUDIT_RETENTION_DAYS = 400;
export const AUDIT_PAGE_MAX = 200;

/** 閘道的紀錄與瀏覽器的示範登入紀錄 → 同一個形狀 */
export function normalizeEntry(e) {
  if (e && e.kind && !e.action) {
    return { seq: null, at: e.at, action: e.kind, result: e.kind === 'denied' ? 'denied' : 'ok', account: e.sub ?? null, name: e.name ?? null, unit: e.unit ?? null, detail: e.detail ?? '', source: 'browser' };
  }
  const { seq, at, action, result, actor, prev, hash, ...rest } = e ?? {};
  const detail = Object.entries(rest).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join('；');
  return { seq: seq ?? null, at, action, result: result ?? 'ok', account: actor?.account ?? null, name: actor?.name ?? null, unit: actor?.unit ?? null, detail, source: 'gateway' };
}

/**
 * 篩選（新到舊）。日期以台北時間比對：from／to 為 YYYY-MM-DD，含頭含尾。
 * @param {any[]} entries 已 normalize 的紀錄
 * @param {{ from?: string, to?: string, action?: string, result?: string, actor?: string, q?: string }} f
 */
export function filterAudit(entries, f = {}) {
  const day = (iso) => new Date(Date.parse(iso) + 8 * 3600e3).toISOString().slice(0, 10);
  const actor = String(f.actor ?? '').trim().toLowerCase();
  const q = String(f.q ?? '').trim().toLowerCase();
  return entries
    .filter((e) => e?.at && (!f.from || day(e.at) >= f.from) && (!f.to || day(e.at) <= f.to) && (!f.action || e.action === f.action) && (!f.result || e.result === f.result)
      && (!actor || `${e.account ?? ''} ${e.name ?? ''}`.toLowerCase().includes(actor)) && (!q || `${e.detail} ${ACTION_LABEL[e.action] ?? e.action}`.toLowerCase().includes(q)))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)) || (b.seq ?? 0) - (a.seq ?? 0));
}

/** 台北時間 YYYY-MM-DD HH:mm:ss */
export const taipeiTime = (iso) => { try { return new Date(Date.parse(iso) + 8 * 3600e3).toISOString().replace('T', ' ').slice(0, 19); } catch { return String(iso ?? ''); } };

/** 匯出用的表格（CSV／ODS 共用）：第一列是欄名 */
export function auditTable(entries, unitName = (u) => u ?? '') {
  return [
    ['序號', '時間（台北）', '事件', '結果', '帳號', '姓名', '單位', '細節', '來源'],
    ...entries.map((e) => [e.seq ?? '', taipeiTime(e.at), ACTION_LABEL[e.action] ?? e.action, RESULT_LABEL[e.result] ?? e.result, e.account ?? '', e.name ?? '', unitName(e.unit), e.detail ?? '', e.source === 'browser' ? '本機示範' : '閘道']),
  ];
}

/** 誰能查：平台管理或治理幕僚（跨單位角色裡只有這兩種；總編輯管內容，不管帳號與存取紀錄） */
export const AUDIT_ROLES = ['platform', 'governance'];
export const canQueryAudit = (roles = []) => roles.some((r) => AUDIT_ROLES.includes(r));
