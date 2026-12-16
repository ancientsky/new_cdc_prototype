// @ts-check
// 每日待辦彙整（第九十二輪，規格 BE-04／GOV「每日 digest」；docs/admin-governance.md §5）：
// 每天早上替每個單位整理一則「今天要處理什麼」，送到單位的 Google Chat 聊天室。
// 為什麼要彙整而不是每件事各發一則：到期、待辦、待審各自即時通知會淹沒聊天室，同事最後乾脆關掉通知；
// 一天一則、只列數字與最急的幾件、沒有待辦就不發，才會有人看。即時通知（送審、退回、核准）照舊走 notify.mjs。
// 純計算（unitDigests、digestMessage）與送出分開，測試只測前者。
import { todoList } from '../../src/templates/admin/_partials.mjs';

const TOP = 5;

/**
 * 每個單位的待辦數字與最急的幾件。
 * @param {any} site 已套治理引擎的 site
 * @param {{ pendingReview?: Record<string, number> }} [opt] pendingReview：閘道裡審核中的送審件數（依單位）
 */
export function unitDigests(site, opt = {}) {
  const today = site.today;
  const out = new Map();
  const row = (u) => {
    if (!out.has(u)) out.set(u, { unit: u, name: site.unitById.get(u)?.name ?? u, overdue: [], dueSoon: [], todos: [], todosOverdue: 0, pendingReview: opt.pendingReview?.[u] ?? 0 });
    return out.get(u);
  };
  for (const i of site.all) {
    if (i.status !== 'published' || i.gov?.superseded || i.gov?.daysToReview == null) continue;
    const d = i.gov.daysToReview;
    if (d < 0) row(i.owner).overdue.push({ id: i.id, title: i.title, days: d });
    else if (d <= 7) row(i.owner).dueSoon.push({ id: i.id, title: i.title, days: d });
  }
  for (const t of todoList(site)) {
    if (!t.owner) continue;
    const r = row(t.owner);
    r.todos.push({ id: t.itemId, title: t.itemTitle, kind: t.kind, overdue: !!t.overdue, dueAt: t.dueAt ?? null });
    if (t.overdue) r.todosOverdue++;
  }
  for (const [u, n] of Object.entries(opt.pendingReview ?? {})) if (n) row(u).pendingReview = n;
  for (const r of out.values()) {
    r.overdue.sort((a, b) => a.days - b.days);
    r.dueSoon.sort((a, b) => a.days - b.days);
    r.todos.sort((a, b) => Number(b.overdue) - Number(a.overdue) || String(a.dueAt ?? '9').localeCompare(String(b.dueAt ?? '9')));
    r.empty = !r.overdue.length && !r.dueSoon.length && !r.todos.length && !r.pendingReview;
  }
  return [...out.values()].filter((r) => site.unitById.has(r.unit)).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant')).map((r) => ({ ...r, today }));
}

/**
 * 一個單位的 Google Chat 訊息（cardsV2）。沒有待辦回 null（不發）。
 * @param {ReturnType<typeof unitDigests>[number]} d @param {{ adminBase: string }} o adminBase：後台網址（例 https://cms.cdc.gov.tw）
 */
export function digestMessage(d, o) {
  if (d.empty) return null;
  const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const facts = [
    d.overdue.length ? `已逾期審閱 ${d.overdue.length} 筆（已退出 AI 引用範圍）` : '',
    d.dueSoon.length ? `7 日內到期 ${d.dueSoon.length} 筆` : '',
    d.todos.length ? `連動待辦 ${d.todos.length} 件${d.todosOverdue ? `（逾期 ${d.todosOverdue}）` : ''}` : '',
    d.pendingReview ? `等待審核 ${d.pendingReview} 件` : '',
  ].filter(Boolean);
  const top = [...d.overdue.map((x) => `逾期 ${-x.days} 日｜${x.title}`), ...d.todos.filter((t) => t.overdue).map((t) => `待辦逾期｜${t.title}`), ...d.dueSoon.map((x) => `${x.days} 日後到期｜${x.title}`)].slice(0, TOP);
  const title = `【今日待辦】${d.name}`;
  return {
    threadKey: `digest-${d.unit.replace(/[^\w.-]/g, '_')}`,
    body: {
      text: `${title}：${facts.join('、')}`,
      cardsV2: [{
        cardId: `cdc-web-digest-${d.unit}`,
        card: {
          header: { title, subtitle: `${d.today}・疾管署網站內容管理系統` },
          sections: [
            { widgets: facts.map((f) => ({ textParagraph: { text: esc(f) } })) },
            ...(top.length ? [{ header: '最急的幾件', widgets: top.map((t) => ({ textParagraph: { text: esc(t) } })) }] : []),
            { widgets: [{ buttonList: { buttons: [
              { text: '審閱到期', onClick: { openLink: { url: `${o.adminBase}/admin/due/` } } },
              { text: '連動待辦', onClick: { openLink: { url: `${o.adminBase}/admin/todos/` } } },
              ...(d.pendingReview ? [{ text: '複核區', onClick: { openLink: { url: `${o.adminBase}/admin/review/` } } }] : []),
            ] } }] },
          ],
        },
      }],
    },
  };
}

/** 閘道狀態檔 → 各單位審核中的件數（沒有閘道就是空物件） */
export function pendingReviewByUnit(state) {
  const out = {};
  for (const s of Object.values(state?.submissions ?? state ?? {})) {
    const sub = /** @type {any} */ (s);
    if (sub?.status === 'in_review' && sub.owner) out[sub.owner] = (out[sub.owner] ?? 0) + 1;
  }
  return out;
}
