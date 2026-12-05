// @ts-check
// 第七十七輪：網站內容的 MCP 工具——查詢、讀取、修改（存草稿）、檢核、送審、看送審件。
// 刻意沒有的工具：核准、退回、交接、上線、刪除。這些只能由本人在後台操作（閘道看到 X-CDC-Agent 也會拒絕，雙重保險）。
import { z } from 'zod';
import { contentVersion } from '../../src/client/admin/content-version.js';
import { ok, fail, short } from './util.mjs';

/** 公開 API 裡可以全文查的端點（與 /developers/ 公開的一樣） */
const SEARCH_ENDPOINTS = ['diseases', 'faq', 'news', 'clarifications', 'vaccines', 'pages', 'documents', 'media'];
const TYPE_OF = {
  diseases: 'disease',
  faq: 'faq',
  news: 'news',
  clarifications: 'clarification',
  vaccines: 'vaccine',
  pages: 'page',
  documents: 'document',
  media: 'media',
};

/** 簡單的中英文比對：查詢詞切成 2 字片段（中文）與單字（英文），計算命中數；標題命中加倍 */
export function scoreText(query, title, body) {
  const q = String(query).toLowerCase().trim();
  if (!q) return 0;
  const grams = new Set();
  for (const w of q.split(/\s+/).filter(Boolean)) {
    if (/^[\x00-\x7f]+$/.test(w)) grams.add(w);
    else if (w.length <= 2) grams.add(w);
    else for (let i = 0; i < w.length - 1; i++) grams.add(w.slice(i, i + 2));
  }
  const t = String(title ?? '').toLowerCase(),
    b = String(body ?? '').toLowerCase();
  let s = 0;
  for (const g of grams) {
    if (t.includes(g)) s += 3;
    if (b.includes(g)) s += 1;
  }
  if (t.includes(q)) s += 10;
  return s / Math.max(1, grams.size);
}

/** 依路徑設定欄位（a.b[2].c）；路徑只允許英數、底線、點與 [n] */
export function setPath(obj, path, value) {
  if (!/^[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*|\[\d{1,3}\])*$/.test(path)) throw new Error(`欄位路徑不合法：${path}`);
  if (/(^|\.)(__proto__|prototype|constructor)(\.|\[|$)/.test(path)) throw new Error(`欄位路徑不合法：${path}`);
  const keys = path.match(/[A-Za-z_]\w*|\d+/g) ?? [];
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = /^\d+$/.test(keys[i]) ? Number(keys[i]) : keys[i];
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = /^\d+$/.test(keys[i + 1]) ? [] : {};
    cur = cur[k];
  }
  const last = keys[keys.length - 1];
  const lk = /^\d+$/.test(last) ? Number(last) : last;
  if (value === null) {
    if (Array.isArray(cur) && typeof lk === 'number') cur.splice(lk, 1);
    else delete cur[lk];
  } else cur[lk] = value;
}
export function getPath(obj, path) {
  const keys = String(path).match(/[A-Za-z_]\w*|\d+/g) ?? [];
  let cur = obj;
  for (const k of keys) {
    if (cur == null) return undefined;
    cur = cur[/^\d+$/.test(k) ? Number(k) : k];
  }
  return cur;
}

/**
 * 把一組修改套到內容上（純函式，測試用）。
 * set：{ 欄位路徑: 新值（null＝刪除） }；replace：在文字欄位裡「找到這段、換成那段」（一定要剛好找到一次，避免改錯地方）
 * @returns {{ item: any, changed: string[] }}
 */
export function applyEdits(item, { set = {}, replace = [] } = {}) {
  const out = structuredClone(item);
  const changed = [];
  for (const [p, v] of Object.entries(set)) {
    if (p === 'id' || p === 'type') throw new Error('不能改內容 ID 或型別（要換 ID 請另建新內容）');
    setPath(out, p, v);
    changed.push(p);
  }
  for (const r of replace) {
    const cur = getPath(out, r.field);
    if (typeof cur !== 'string') throw new Error(`「${r.field}」不是文字欄位，不能用尋找取代`);
    if (typeof r.find !== 'string' || !r.find || typeof r.replace !== 'string') throw new Error('尋找取代要有 find（要找的文字）與 replace（換成的文字）');
    const n = cur.split(r.find).length - 1;
    if (n !== 1) throw new Error(`「${r.field}」裡找到 ${n} 處「${short(r.find, 40)}」；尋找取代要剛好一處，請把要找的文字寫長一點`);
    setPath(
      out,
      r.field,
      cur.replace(r.find, () => r.replace),
    ); // 用函式避免 $& 之類的特殊取代字元
    changed.push(r.field);
  }
  return { item: out, changed: [...new Set(changed)] };
}

/** @param {import('@modelcontextprotocol/sdk/server/mcp.js').McpServer} server @param {ReturnType<typeof import('./gateway-client.mjs').createGatewayClient>} gw @param {{ validator?: () => any }} [opts] */
export function registerSiteTools(server, gw, { validator } = {}) {
  server.registerTool(
    'whoami',
    {
      title: '我是誰',
      description: '查目前以誰的身分操作網站後台（姓名、單位、角色）。AI 代理人的權限和這位同事本人完全一樣，不會更多。',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      try {
        return ok(await gw.whoami());
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'search_content',
    {
      title: '查詢網站內容',
      description:
        '用關鍵字查疾病頁、Q&A、新聞稿、澄清、疫苗、政策頁、文件、影音，回傳內容 ID、型別、標題、權責單位與網址。要修改某頁之前先用這個找到內容 ID。',
      inputSchema: {
        query: z.string().min(1).max(100).describe('關鍵字，例：「登革熱 防蚊」'),
        type: z.enum(['disease', 'faq', 'news', 'clarification', 'vaccine', 'page', 'document', 'media']).optional().describe('只查這種內容'),
        limit: z.number().int().min(1).max(20).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ query, type, limit = 8 }) => {
      try {
        const eps = SEARCH_ENDPOINTS.filter((e) => !type || TYPE_OF[e] === type);
        const rows = [];
        for (const e of eps) {
          let list;
          try {
            list = await gw.publicJson(`/v1/${e}.json`);
          } catch {
            continue;
          }
          // 公開 API 的清單放在 data（meta＋data 外殼）；第一次實測時寫成 items，搜尋全部落空，模型只好猜 ID
          for (const x of Array.isArray(list) ? list : (list?.data ?? list?.items ?? [])) {
            const s = scoreText(
              query,
              x.title ?? x.question,
              `${x.summary ?? ''} ${x.md ?? x.answerMarkdown ?? x.bodyMarkdown ?? ''} ${(x.keywords ?? x.aliases ?? []).join(' ')}`,
            );
            if (s > 1)
              rows.push({
                score: s,
                contentId: x.id,
                type: x.type ?? TYPE_OF[e],
                title: x.title ?? x.question,
                owner: x.owner ?? null,
                url: x.url ?? null,
                summary: short(x.summary ?? x.md ?? '', 120),
              });
          }
        }
        rows.sort((a, b) => b.score - a.score);
        return ok({ query, results: rows.slice(0, limit).map(({ score, ...r }) => r) });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'get_content',
    {
      title: '讀取一筆內容（含版本碼）',
      description:
        '讀網站上一筆內容的完整欄位、版本碼（contentHash）與進行中的送審件。修改前一定要先讀：存草稿時要帶回這個版本碼，網站若在你讀取之後被別人改過，閘道會擋下，避免蓋掉別人的修改。',
      inputSchema: { contentId: z.string().regex(/^[a-z]+\.[a-z0-9.-]{1,120}$/), type: z.string().regex(/^[a-z]{2,20}$/) },
      annotations: { readOnlyHint: true },
    },
    async ({ contentId, type }) => {
      try {
        const r = await gw.get(`/current?contentId=${encodeURIComponent(contentId)}&type=${encodeURIComponent(type)}`);
        if (!r.exists) return ok({ exists: false, contentId, note: '網站上沒有這筆內容' });
        if (!r.item) return ok({ exists: true, contentId, note: '這筆內容不屬於你的單位，你沒有修改權限', open: r.open });
        return ok({
          exists: true,
          contentHash: r.contentHash,
          openSubmission: r.open ? { id: r.open.id, status: r.open.statusLabel, contentHash: r.open.contentHash } : null,
          item: r.item,
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'check_content',
    {
      title: '檢核內容（不存檔）',
      description: '用網站建置同一套規則檢查一筆內容（必填欄位、格式、參照、權責單位），回傳白話錯誤清單。不會存檔。',
      inputSchema: { item: z.record(z.string(), z.any()).describe('完整的內容 JSON') },
      annotations: { readOnlyHint: true },
    },
    async ({ item }) => {
      try {
        if (!validator) return ok({ checked: false, note: '這台 MCP server 沒有載入檢核規則；存草稿時閘道會檢查' });
        const r = validator().validate(item);
        return ok({ ok: r.ok, errors: r.errors });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'edit_content',
    {
      title: '修改內容並存草稿',
      description: [
        '對一筆現有內容做修改，存成草稿（不會上線、也還沒送審）。',
        '步驟：先 get_content 拿到 contentHash，再把 contentHash 當 baseHash 帶進來。',
        'set：直接設定欄位（例：{"summary": "新的摘要"}；陣列用 links[0].url）；replace：在文字欄位裡尋找取代，要找的文字必須剛好出現一次。',
        '存檔後請把 changes 摘要給同事看，等他確認再呼叫 submit_for_review。',
      ].join('\n'),
      inputSchema: {
        contentId: z.string().regex(/^[a-z]+\.[a-z0-9.-]{1,120}$/),
        type: z.string().regex(/^[a-z]{2,20}$/),
        baseHash: z.string().min(4).max(100).describe('get_content 回傳的 contentHash（或進行中送審件的 contentHash）'),
        set: z.record(z.string(), z.any()).optional(),
        replace: z
          .array(z.object({ field: z.string(), find: z.string().min(2), replace: z.string() }))
          .max(20)
          .optional(),
        submissionId: z
          .string()
          .regex(/^gw-\d{8}-[0-9a-f]{6}$/)
          .optional()
          .describe('接續進行中的送審件（get_content 的 openSubmission.id）'),
      },
    },
    async ({ contentId, type, baseHash, set, replace, submissionId }) => {
      try {
        const cur = await gw.get(`/current?contentId=${encodeURIComponent(contentId)}&type=${encodeURIComponent(type)}`);
        if (!cur.item) return fail(new Error(cur.exists ? '這筆內容不屬於你的單位，你沒有修改權限' : '網站上沒有這筆內容'));
        const { sourceHash, ...item } = cur.item;
        // 接續送審件時，從分支上的版本改（閘道會再檢查版本碼）
        let start = item;
        const sid = submissionId ?? (cur.open?.id && baseHash === cur.open.contentHash ? cur.open.id : undefined);
        if (sid) {
          const c = await gw.get(`/items/${sid}/content`);
          start = c.item ?? item;
        }
        const { item: next, changed } = applyEdits(start, { set, replace });
        if (!changed.length) return fail(new Error('沒有任何修改（set 和 replace 都是空的）'));
        const diff = changed.map((f) => ({
          field: f,
          before: short(JSON.stringify(getPath(start, f)) ?? '（無）', 300),
          after: short(JSON.stringify(getPath(next, f)) ?? '（刪除）', 300),
        }));
        const r = await gw.post('/drafts', { item: next, baseHash, ...(sid ? { submissionId: sid } : {}) });
        const v = r.body;
        return ok({
          saved: true,
          submissionId: v.id,
          status: v.statusLabel,
          lane: v.laneLabel,
          laneNotes: v.laneNotes,
          aiAssisted: v.aiAssisted,
          contentHash: v.contentHash ?? contentVersion(next),
          changes: diff,
          next: '請把修改摘要給同事確認；同意後呼叫 submit_for_review（帶 submissionId 與這次的 contentHash）',
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'create_draft',
    {
      title: '新增內容草稿',
      description:
        '新增一筆網站上還沒有的內容（例：新的 Q&A、新聞稿），存成草稿。item 要是完整的內容 JSON（可先用 get_content 讀一筆同型別的內容當範本，並先用 check_content 檢核）。',
      inputSchema: { item: z.record(z.string(), z.any()) },
    },
    async ({ item }) => {
      try {
        const r = await gw.post('/drafts', { item, baseHash: 'new' });
        const v = r.body;
        return ok({
          saved: true,
          submissionId: v.id,
          status: v.statusLabel,
          lane: v.laneLabel,
          laneNotes: v.laneNotes,
          aiAssisted: v.aiAssisted,
          contentHash: v.contentHash,
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'submit_for_review',
    {
      title: '送審',
      description:
        '把草稿送給審核人。只在同事看過修改摘要、明確同意送審之後才呼叫。AI 協助的送審件一律走一般車道，需要另一位同事在後台核准才會上線；這個工具不會讓內容直接上線。',
      inputSchema: { submissionId: z.string().regex(/^gw-\d{8}-[0-9a-f]{6}$/), note: z.string().max(200).optional() },
    },
    async ({ submissionId }) => {
      try {
        const r = await gw.post('/submit', { submissionId });
        const v = r.body;
        return ok({
          submitted: true,
          submissionId: v.id,
          status: v.statusLabel,
          lane: v.laneLabel,
          laneNotes: v.laneNotes,
          requiredApprovals: v.requiredApprovals,
          aiAssisted: v.aiAssisted,
          reviewUrl: `${gw.siteUrl}/admin/review/`,
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'list_submissions',
    {
      title: '我的送審件',
      description: '列出我的草稿與送審件（mine）或待我審核的（queue），含狀態與車道。',
      inputSchema: { view: z.enum(['mine', 'queue']).optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ view = 'mine' }) => {
      try {
        const r = await gw.get(`/items?view=${view}`);
        return ok({
          items: (r.items ?? []).slice(0, 30).map((x) => ({
            submissionId: x.id,
            contentId: x.contentId,
            title: x.title,
            status: x.statusLabel,
            lane: x.laneLabel,
            aiAssisted: !!x.aiAssisted,
            updatedAt: x.updatedAt,
          })),
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'get_submission',
    {
      title: '看送審件與差異',
      description: '看一筆送審件的狀態、車道、審核意見，以及和網站現行版的欄位差異。',
      inputSchema: { submissionId: z.string().regex(/^gw-\d{8}-[0-9a-f]{6}$/) },
      annotations: { readOnlyHint: true },
    },
    async ({ submissionId }) => {
      try {
        const d = await gw.get(`/items/${submissionId}`);
        let diff = null;
        try {
          diff = await gw.get(`/items/${submissionId}/diff`);
        } catch {
          /* 差異讀不到不影響 */
        }
        return ok({
          submission: {
            id: d.id,
            title: d.title,
            status: d.statusLabel,
            lane: d.laneLabel,
            laneNotes: d.laneNotes,
            aiAssisted: d.aiAssisted,
            approvals: d.approvals,
            comments: d.comments,
          },
          diff,
        });
      } catch (e) {
        return fail(e);
      }
    },
  );
}
