// 寫入閘道的電子報名單管理端點（第一百零七輪；docs/deploy.md §11.6、guide-staff §65）。
//
//   GET  /api/gateway/newsletter/summary                     → 統計（只有數字）＋ canExport
//   GET  /api/gateway/newsletter/list?status=&topic=&offset=&limit=  → 遮罩名單（一頁最多 200）
//   POST /api/gateway/newsletter/lookup   { email }          → { found, row? }（遮罩）
//   POST /api/gateway/newsletter/suppress { id, reason, note? } → { ok, already?, row }
//   POST /api/gateway/newsletter/export   { topic?, reason } → { rows }（完整信箱；只有平台管理）
//
// 為什麼放在閘道、不是訂閱模擬後端：名單管理是「同事」的動作，需要 SSO 身分、角色、CSRF 與集中稽核——這些閘道都有了；
// 訂閱模擬後端是給「民眾」的公開端點，不該多一個能列出名單的路徑。兩者讀寫同一份資料（模擬：.local/subscriptions.json；
// 正式：機關資料庫），正式版把 load／save 換成資料庫即可。
// AI 代理人（X-CDC-Agent）一律拒絕：名單是個資，不給代理人看，也不讓它代為停寄或匯出。
// 稽核紀錄只寫遮罩信箱、訂閱者 id、原因代碼與筆數，不寫完整信箱（稽核檔要能給資安人員看，不能變成另一份名單）。
import { maskEmail } from '../../../src/client/subscribe-rules.js';
import {
  canViewNewsletter, canExportNewsletter, newsletterSummary, filterSubscribers, cleanFilter, adminRow, findByEmail,
  suppressSubscriber, exportTable, textProblem, LIST_PAGE_MAX, EXPORT_REASON_MIN, EXPORT_REASON_MAX,
} from '../../../src/client/newsletter-admin-rules.js';

const DENIED = '電子報名單只有內容總編輯（公關室）與平台管理（資訊室）可以查看';

/**
 * @param {{ load: () => { subscriptions: object[] }, save: (d: object) => void, audit: { write: Function }, now?: () => number }} deps
 * @returns {{ route: (method: string, sub: string, q: URLSearchParams|null, body: any, p: any, agent?: string|null) => { status: number, body: any } | null }}
 */
export function createNewsletterAdmin({ load, save, audit, now = () => Date.now() }) {
  const no = (status, error, message, extra = {}) => ({ status, body: { error, message, ...extra } });

  function route(method, sub, q, body, p, agent = null) {
    if (!sub.startsWith('/newsletter/')) return null;
    const action = sub.slice('/newsletter/'.length);
    if (agent) { audit.write('agent-denied', { actor: p, result: 'denied', detail: { path: sub, agent } }); return no(403, 'agent_forbidden', '電子報名單是個資，AI 代理人不能查看或操作'); }
    if (!canViewNewsletter(p.adminRoles)) { audit.write('newsletter-view', { actor: p, result: 'denied', detail: { path: sub } }); return no(403, 'forbidden', DENIED); }
    const subs = () => load().subscriptions ?? [];

    if (method === 'GET' && action === 'summary') {
      return { status: 200, body: { ...newsletterSummary(subs(), now()), canExport: canExportNewsletter(p.adminRoles) } };
    }
    if (method === 'GET' && action === 'list') {
      const f = cleanFilter({ status: q?.get('status') ?? '', topic: q?.get('topic') ?? '' });
      const list = filterSubscribers(subs(), f);
      const limit = Math.min(LIST_PAGE_MAX, Math.max(1, Number(q?.get('limit')) || 50));
      const offset = Math.max(0, Math.floor(Number(q?.get('offset')) || 0));
      audit.write('newsletter-view', { actor: p, detail: { filter: Object.fromEntries(Object.entries(f).filter(([, v]) => v)), total: list.length, offset } });
      return { status: 200, body: { total: list.length, offset, limit, rows: list.slice(offset, offset + limit).map(adminRow) } };
    }
    if (method === 'POST' && action === 'lookup') {
      const r = findByEmail(subs(), body?.email);
      if (r.error) return no(400, 'invalid', '信箱格式不對', { fields: { email: 'invalid' } });
      audit.write('newsletter-lookup', { actor: p, detail: { email: maskEmail(String(body.email).trim().toLowerCase()), found: !!r.sub } });
      return { status: 200, body: r.sub ? { found: true, row: adminRow(r.sub) } : { found: false } };
    }
    if (method === 'POST' && action === 'suppress') {
      const data = load();
      const r = suppressSubscriber(data, { id: body?.id, reason: body?.reason, note: body?.note ?? '', by: p.account, at: new Date(now()).toISOString() });
      if (!r.ok) {
        if (r.error === 'notfound') return no(404, 'notfound', '找不到這位訂閱者，可能已被清除（未確認的申請 7 天後自動刪除）');
        return no(400, 'invalid', '停寄原因或附註不對', { fields: r.fields });
      }
      if (!r.already) save(data);
      audit.write('newsletter-suppress', { actor: p, detail: { subscriber: r.row.id, email: r.row.email, reason: body.reason, already: !!r.already } });
      return { status: 200, body: r };
    }
    if (method === 'POST' && action === 'export') {
      if (!canExportNewsletter(p.adminRoles)) { audit.write('newsletter-export', { actor: p, result: 'denied' }); return no(403, 'forbidden', '只有平台管理（資訊室）可以匯出完整名單'); }
      const reasonProblem = textProblem(body?.reason, { min: EXPORT_REASON_MIN, max: EXPORT_REASON_MAX });
      if (reasonProblem) return no(400, 'invalid', `請寫匯出原因（至少 ${EXPORT_REASON_MIN} 個字，不含個資）`, { fields: { reason: reasonProblem } });
      const f = cleanFilter({ topic: body?.topic ?? '' });
      const rows = exportTable(subs(), f);
      audit.write('newsletter-export', { actor: p, detail: { topic: f.topic || 'all', count: rows.length - 1, reason: String(body.reason).trim() } });
      return { status: 200, body: { rows } };
    }
    return no(404, 'notfound', '找不到');
  }
  return { route };
}
