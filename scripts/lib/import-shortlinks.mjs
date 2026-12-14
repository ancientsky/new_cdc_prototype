// 舊站短網址匯入（第七十八輪，docs/shortlinks.md 第 6 節）：交換格式 CSV（token,url,startAt,endAt,deleted）→ 短網址草稿＋退役清單＋報告。
// 純函式（不讀寫檔）：CLI 在 scripts/import-shortlinks.mjs，測試直接呼叫 planImport()。
//
// 分類規則（每一列只會落在一類）：
//   retired   已退役：deleted 為真（舊站已刪除），或 endAt 已過（舊站已停止轉址）——進 _retired.json，永不重用
//   mapped    已對到：舊目標在 legacy-map 找得到新頁（有內容 id 就存 target.contentId；系統頁只有路徑就只存 legacy，建置時換成新路徑），
//             或是白名單內的其他政府網站（存 target.url）
//   unmapped  對不到：舊目標在 legacy-map 找不到、移轉清單標為不移轉、或網域不在白名單——仍寫草稿（只有 legacy），
//             建置時先轉回舊站網址並開 shortlink-unmapped 待辦；報告依權責單位列出，請單位補對照或指定新內容
//   rejected  不匯入：碼格式不對、CSV 內重複、與現有的碼或退役碼衝突
import { shortlinkIdOf, TOKEN_RE, isDeletedFlag, hostAllowed, DEFAULT_ALLOWED_HOSTS } from '../../src/client/shortlink-rules.js';

const dateOf = (s) => {
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(String(s ?? '').trim());
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null;
};

/**
 * @param {{ rows: Record<string,string>[], existing?: string[], retired?: string[], lookup: (url: string) => any, byId?: Map<string, any>,
 *   listOwner?: (listId: string) => string|null, today: string, defaultOwner?: string, allowedHosts?: string[] }} o
 */
export function planImport({
  rows,
  existing = [],
  retired = [],
  lookup,
  byId = new Map(),
  listOwner = () => null,
  today,
  defaultOwner = 'unit.oasis',
  allowedHosts = DEFAULT_ALLOWED_HOSTS,
}) {
  const seen = new Set();
  const taken = new Set([...existing, ...retired]);
  const out = { drafts: [], retired: [], report: { mapped: [], unmapped: [], retired: [], rejected: [] } };
  rows.forEach((row, i) => {
    const line = i + 2; // 第 1 列是欄名
    const token = String(row.token ?? '').trim();
    const url = String(row.url ?? '').trim();
    const base = { line, token, url };
    if (!TOKEN_RE.test(token)) return out.report.rejected.push({ ...base, reason: '碼不是 6 碼英數' });
    if (seen.has(token)) return out.report.rejected.push({ ...base, reason: 'CSV 內重複（只取第一列）' });
    seen.add(token);
    if (taken.has(token)) return out.report.rejected.push({ ...base, reason: '新站已有這個碼（content/shortlinks/ 或退役清單）' });
    const endAt = dateOf(row.endAt);
    if (isDeletedFlag(row.deleted) || (endAt && endAt < today)) {
      const reason = isDeletedFlag(row.deleted) ? 'legacy-deleted' : 'expired';
      out.retired.push({ token, retiredAt: today, reason, note: `舊站${reason === 'expired' ? `已於 ${endAt} 到期` : '已刪除'}（原目標 ${url || '未記錄'}）` });
      return out.report.retired.push({ ...base, reason: reason === 'expired' ? `舊站已到期（${endAt}）` : '舊站已刪除' });
    }
    if (!/^https?:\/\//i.test(url)) return out.report.rejected.push({ ...base, reason: '目標網址不是 http(s) 網址' });
    const legacy = { oldTarget: url, importedAt: today, ...(row.startAt ? { startAt: row.startAt } : {}), ...(row.endAt ? { endAt: row.endAt } : {}) };
    const draft = {
      id: shortlinkIdOf(token),
      type: 'shortlink',
      token,
      title: `舊站短網址 ${token}`,
      owner: defaultOwner,
      status: 'published',
      purpose: 'legacy',
      legacy,
      createdAt: today,
    };
    const hit = lookup(url);
    if (hit && hit.to) {
      const item = hit.itemId ? byId.get(hit.itemId) : null;
      if (item) Object.assign(draft, { title: `舊站短網址：${item.title}`.slice(0, 120), owner: item.owner, target: { contentId: item.id } });
      else draft.owner = (hit.listId && listOwner(hit.listId)) || defaultOwner;
      out.drafts.push(draft);
      out.report.mapped.push({ ...base, to: hit.to, contentId: item?.id ?? null, owner: draft.owner });
    } else if (!hit && hostAllowed(url, allowedHosts) && !/^https?:\/\/(www\.)?cdc\.gov\.tw(\/|$)/i.test(url)) {
      draft.target = { url };
      out.drafts.push(draft);
      out.report.mapped.push({ ...base, to: url, contentId: null, owner: draft.owner, offsite: true });
    } else {
      out.drafts.push(draft);
      out.report.unmapped.push({
        ...base,
        owner: draft.owner,
        reason: hit?.gone ? '舊目標在移轉清單標為不移轉（410）' : hostAllowed(url, allowedHosts) ? '舊目標在 legacy-map 找不到' : '目標網域不在白名單',
      });
    }
  });
  return out;
}

/** 報告（Markdown；給 OASIS 與各權責單位看） */
export function formatImportReport(plan, { today, source = '' } = {}) {
  const r = plan.report;
  const L = [];
  L.push(`# 舊站短網址匯入報告（${today}）`, '');
  if (source) L.push(`來源：\`${source}\``, '');
  L.push(
    `| 分類 | 筆數 |`,
    '| --- | --- |',
    `| 已對到新站 | ${r.mapped.length} |`,
    `| 對不到（請權責單位處理） | ${r.unmapped.length} |`,
    `| 已退役（進 _retired.json） | ${r.retired.length} |`,
    `| 不匯入（格式或衝突） | ${r.rejected.length} |`,
    '',
  );
  if (r.unmapped.length) {
    L.push(
      '## 對不到的碼（依權責單位）',
      '',
      '這些碼仍會匯入：建置時先轉回舊站網址（舊站唯讀期間仍可開），並開「舊短網址對不到新頁」待辦。請在移轉清單補上舊網址對照，或在短網址檔填 `target.contentId`。',
      '',
    );
    const byOwner = new Map();
    for (const x of r.unmapped) byOwner.set(x.owner, [...(byOwner.get(x.owner) ?? []), x]);
    for (const [owner, list] of byOwner) {
      L.push(`### ${owner}（${list.length} 筆）`, '', '| 碼 | 舊目標 | 原因 |', '| --- | --- | --- |');
      for (const x of list) L.push(`| \`${x.token}\` | ${x.url} | ${x.reason} |`);
      L.push('');
    }
  }
  if (r.mapped.length) {
    L.push('## 已對到', '', '| 碼 | 舊目標 | 新目標 | 內容 id | 權責單位 |', '| --- | --- | --- | --- | --- |');
    for (const x of r.mapped)
      L.push(`| \`${x.token}\` | ${x.url} | ${x.to} | ${x.contentId ?? (x.offsite ? '（站外）' : '（系統頁，只存舊目標）')} | ${x.owner} |`);
    L.push('');
  }
  if (r.retired.length) {
    L.push('## 已退役', '', '| 碼 | 原因 |', '| --- | --- |');
    for (const x of r.retired) L.push(`| \`${x.token}\` | ${x.reason} |`);
    L.push('');
  }
  if (r.rejected.length) {
    L.push('## 不匯入', '', '| CSV 第幾列 | 碼 | 原因 |', '| --- | --- | --- |');
    for (const x of r.rejected) L.push(`| ${x.line} | \`${x.token || '（空白）'}\` | ${x.reason} |`);
    L.push('');
  }
  return `${L.join('\n')}\n`;
}
