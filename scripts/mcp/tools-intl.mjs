// @ts-check
// 第七十七輪：國際疫情與旅遊疫情建議等級的 MCP 工具（給疫情中心同事的 AI 助理用）。
// 寫入一律兩段式：先試算（dry-run）→ 把摘要給同事看 → 同事同意後，用試算拿到的確認碼正式寫入。
// 為什麼這樣設計：這兩份資料上架不再經人審（docs/intl-epidemic.md §2，疫情中心核定過就是正本），
// 所以「同事親眼看過、同意這一份」就是唯一的人為關卡；確認碼綁定帳號與資料內容，模型事後改一個字也會被閘道擋下。
// 正式寫入時 MCP server 送的是「試算時暫存的那一份」，不讓模型重新組資料。
import crypto from 'node:crypto';
import { z } from 'zod';
import { ok, fail, short } from './util.mjs';

const TTL_MS = 30 * 60_000;

const AREA = z.object({
  country: z.string().min(1).max(40),
  countryEn: z.string().max(60).optional(),
  iso2: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  detail: z.string().max(80).optional(),
});
const ITEM = z.object({
  id: z.string().min(4).max(80).optional().describe('疫情中心資料庫的穩定主鍵；更新既有一則時必須沿用原 id。新的一則可省略，會自動產生 mcp- 開頭的 id'),
  status: z.enum(['published', 'updated', 'withdrawn']).optional(),
  publishedAt: z.string().optional().describe('ISO 8601；省略＝現在'),
  disease: z.string().min(1).max(40),
  diseaseEn: z.string().max(80).optional(),
  headline: z.string().min(2).max(120).describe('例：「孟加拉/尚比亞-炭疽病」'),
  body: z.string().min(10).max(8000),
  instruction: z.string().max(200).optional(),
  areas: z.array(AREA).min(1).max(30),
  severity: z.union([z.literal(1), z.literal(2), z.literal(3), z.null()]).optional(),
  references: z
    .array(z.object({ title: z.string().max(120), url: z.string().url() }))
    .max(10)
    .optional(),
});
const LEVEL_CHANGE = z.object({
  iso2: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .describe('國家 ISO 兩碼，例：JP'),
  disease: z.string().min(1).max(40).describe('疾病中文名（本站疾病主檔名稱或別名）'),
  level: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).describe('0＝解除；1 注意；2 警示；3 警告（第三級不能經此路徑發布）'),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  summary: z.string().max(200).optional(),
  reason: z.string().max(200).optional(),
});

const taipeiNow = (now) =>
  new Date(now + 8 * 3600_000)
    .toISOString()
    .replace('Z', '+08:00')
    .replace(/\.\d{3}/, '');

/** @param {import('@modelcontextprotocol/sdk/server/mcp.js').McpServer} server @param {any} gw @param {{ now?: () => number }} [opts] */
export function registerIntlTools(server, gw, { now = () => Date.now() } = {}) {
  /** confirmToken → { kind, body, at } ：正式寫入時送暫存的這一份 */
  const pending = new Map();
  const remember = (token, entry) => {
    for (const [k, v] of pending) if (now() - v.at > TTL_MS) pending.delete(k);
    pending.set(token, { ...entry, at: now() });
  };

  server.registerTool(
    'travel_levels',
    {
      title: '查旅遊疫情建議等級',
      description: '查各國目前的旅遊疫情建議等級（第一級注意／第二級警示／第三級警告）與涉及的疾病、起始日。可用國家中文名、英文名或 ISO 兩碼過濾。',
      inputSchema: { country: z.string().max(40).optional(), minLevel: z.number().int().min(1).max(3).optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ country, minLevel }) => {
      try {
        const rows = await gw.publicJson('/v1/country-levels.json');
        const list = (Array.isArray(rows) ? rows : (rows?.data ?? [])).filter(
          (r) =>
            (!country ||
              [r.ISO2, r.Country, r.CountryEn].some((v) => String(v ?? '').toLowerCase() === country.toLowerCase() || String(v ?? '').includes(country))) &&
            (!minLevel || (r.LevelCode ?? 0) >= minLevel),
        );
        return ok({
          count: list.length,
          countries: list.slice(0, 40).map((r) => ({
            iso2: r.ISO2,
            country: r.Country,
            level: r.Level,
            levelCode: r.LevelCode,
            diseases: (r.Diseases ?? []).map((d) => ({ disease: d.Disease, level: d.Level, levelCode: d.LevelCode, since: d.StartDate })),
          })),
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'intl_recent_alerts',
    {
      title: '查近期國際重要疫情資訊',
      description: '列出網站上近期的國際重要疫情資訊（標題、疾病、國家、發布日、id）。要更新既有一則時，用這裡的 id。',
      inputSchema: { days: z.number().int().min(1).max(365).optional(), keyword: z.string().max(40).optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ days = 30, keyword }) => {
      try {
        const rows = await gw.publicJson('/v1/travel-alerts.json');
        const since = now() - days * 86400_000;
        const list = (Array.isArray(rows) ? rows : (rows?.data ?? []))
          .filter((r) => {
            const t = Date.parse(r.sent ?? r.publishedAt ?? '');
            return !Number.isFinite(t) || t >= since;
          })
          .filter((r) => !keyword || `${r.headline ?? ''}${r.description ?? ''}${r.alert_disease ?? ''}`.includes(keyword));
        return ok({
          count: list.length,
          alerts: list.slice(0, 30).map((r) => ({
            id: r.id ?? null,
            headline: r.headline,
            disease: r.alert_disease ?? r.disease ?? null,
            sent: r.sent,
            severity: r.severity_level ?? null,
            summary: short(r.description, 100),
          })),
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'intl_import_status',
    {
      title: '國際疫情匯入紀錄',
      description:
        '看最近幾次國際疫情資訊匯入（排程、推送、後台、AI 協助）的結果：新增／更新／撤下幾則、哪些被退回與原因、是否整批保留。只有疫情中心同事可用。',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      try {
        const r = await gw.get('/intl-epidemic/status');
        return ok({ lastRun: r.lastRun, history: (r.history ?? []).slice(0, 10) });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'intl_dry_run',
    {
      title: '國際疫情資訊：試算（不上架）',
      description: [
        '把要上架或更新的國際重要疫情資訊送去試算：檢查格式、國家與疾病主檔、日期與個資，回傳會新增／更新／撤下哪些、哪些被退回。不會寫入。',
        '試算通過會拿到 confirmToken。請把摘要逐則念給同事聽，等他明確說「確認上架」後，才用 intl_publish 帶 confirmToken 正式上架。',
        'mode：delta＝只更新這幾則（預設）；full＝這就是現行全部（沒列到的會被撤下，除非同事明確要求，不要用 full）。',
      ].join('\n'),
      inputSchema: { items: z.array(ITEM).min(1).max(50), mode: z.enum(['delta', 'full']).optional() },
    },
    async ({ items, mode = 'delta' }) => {
      try {
        const me = gw.session ?? (await gw.whoami());
        const at = taipeiNow(now());
        const feed = {
          version: '1',
          producer: `疫情中心同事 ${me?.name ?? ''} 透過 AI 助理`.trim(),
          generatedAt: at,
          mode,
          items: items.map((it) => ({
            ...it,
            id: it.id ?? `mcp-${crypto.createHash('sha256').update(`${it.headline}|${it.disease}|${at}`).digest('hex').slice(0, 16)}`,
            publishedAt: it.publishedAt ?? at,
            status: it.status ?? 'published',
          })),
        };
        const r = await gw.post('/intl-epidemic/import', { feed, mode, dry: true });
        const b = r.body;
        if (b.confirmToken) remember(b.confirmToken, { kind: 'intl', body: { feed, mode } });
        return ok({
          ok: b.ok,
          held: b.held,
          heldReasons: b.heldReasons,
          message: b.message,
          changes: b.changes,
          rejected: b.rejected,
          unmapped: b.unmapped,
          items: feed.items.map((x) => ({
            id: x.id,
            headline: x.headline,
            disease: x.disease,
            severity: x.severity ?? null,
            areas: x.areas.map((a) => a.country).join('、'),
          })),
          confirmToken: b.confirmToken ?? null,
          confirmExpiresInMinutes: b.confirmExpiresInMinutes ?? null,
          next: b.confirmToken ? '請同事看過上面的摘要並明確同意後，再呼叫 intl_publish' : '試算沒通過，請依退回原因修改後重新試算',
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'intl_publish',
    {
      title: '國際疫情資訊：確認後上架',
      description:
        '用 intl_dry_run 拿到的 confirmToken 正式上架「試算時那一份」資料。只能在同事看過試算摘要、明確同意後呼叫；30 分鐘內有效。資料要改，請重新試算。',
      inputSchema: { confirmToken: z.string().min(20).max(200) },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async ({ confirmToken }) => {
      try {
        const p = pending.get(confirmToken);
        if (!p || p.kind !== 'intl' || now() - p.at > TTL_MS) return fail(new Error('找不到這個確認碼（可能已過期或已用過），請重新試算'));
        const r = await gw.post('/intl-epidemic/import', { ...p.body, dry: false, confirmToken });
        pending.delete(confirmToken);
        const b = r.body;
        return ok({
          published: !!b.saved,
          held: b.held,
          heldReasons: b.heldReasons,
          message: b.message,
          changes: b.changes,
          rejected: b.rejected,
          note: b.saved ? '已寫入網站資料，下一次網站建置後公開（約數分鐘）' : '沒有寫入',
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'travel_levels_dry_run',
    {
      title: '旅遊疫情建議等級：試算（不發布）',
      description: [
        '試算調整某些國家某疾病的旅遊疫情建議等級（調升、調降、解除），回傳每一筆的「原等級 → 新等級」、國家整體等級的變化與被退回的原因。不會寫入。',
        '第三級（警告）不能經這個工具調整（調到第三級、從第三級調降或解除都不行），必須走疫情中心正式程序。',
        '試算通過會拿到 confirmToken；請把每一筆變化念給同事聽，等他明確同意後，才用 travel_levels_apply 帶 confirmToken 發布。',
      ].join('\n'),
      inputSchema: { changes: z.array(LEVEL_CHANGE).min(1).max(30) },
    },
    async ({ changes }) => {
      try {
        const r = await gw.post('/travel-levels', { changes, dry: true });
        const b = r.body;
        if (b.confirmToken) remember(b.confirmToken, { kind: 'levels', body: { changes } });
        return ok({ ...b, next: b.confirmToken ? '請同事確認每一筆等級變化後，再呼叫 travel_levels_apply' : '試算沒通過，請依原因修改後重新試算' });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'travel_levels_apply',
    {
      title: '旅遊疫情建議等級：確認後發布',
      description: '用 travel_levels_dry_run 拿到的 confirmToken 發布「試算時那一份」等級變化。只能在同事明確同意後呼叫；30 分鐘內有效。',
      inputSchema: { confirmToken: z.string().min(20).max(200) },
    },
    async ({ confirmToken }) => {
      try {
        const p = pending.get(confirmToken);
        if (!p || p.kind !== 'levels' || now() - p.at > TTL_MS) return fail(new Error('找不到這個確認碼（可能已過期或已用過），請重新試算'));
        const r = await gw.post('/travel-levels', { ...p.body, dry: false, confirmToken });
        pending.delete(confirmToken);
        return ok({ ...r.body, note: r.body?.saved ? '已寫入網站資料，下一次網站建置後公開' : '沒有寫入' });
      } catch (e) {
        return fail(e);
      }
    },
  );
}
