// @ts-check
// 第七十七輪：疫情報導文章上架的 MCP 工具——讀 PDF → 給同事看抽出的欄位與提醒 → 同事確認後存草稿 → 送審。
// 與後台 /admin/bulletin/edit/ 走同一條路：同一份純函式（bulletin-edit-core.js、pdf-manuscript.js、bulletin-rules.js）抽欄位與組 article，
// 同一個閘道端點（/drafts、/submit）、同一種酬載（item＋新卷期 companions＋PDF 與配到圖說的圖檔 files[]）。
// 為什麼不另做一套解析：同事在後台上傳同一份 PDF 會得到同一組欄位；規則只改一處，AI 助理與後台不會分叉。
// 刻意沒有的工具：核准、上線。送審之後要另一位同事在後台核准（閘道看到 X-CDC-Agent 會把送審件放一般車道）。
import { z } from 'zod';
import { createHash, randomBytes } from 'node:crypto';
import { realpath, stat, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {
  emptyState,
  applyManuscript,
  resolveIssue,
  buildArticle,
  problemsOf,
  suggestArticleNo,
  suggestNextIssue,
  suggestDoi,
  assignFigureFiles,
  parseAuthors,
  parseAffiliations,
  categoryLabel,
  sortCategories,
  DEFAULT_CATEGORIES,
} from '../../src/client/admin/bulletin-edit-core.js';
import { manuscriptText, captionsByPage, linesFromItems, pageText, matchImages, describeExtraction } from '../../src/client/admin/pdf-manuscript.js';
import { extractPdfNode, pngWithin } from './pdf-node.mjs';
import { ok, fail, short } from './util.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** PDF 上限 16 MB：閘道帶附件的請求上限 24 MB（scripts/lib/gateway/index.mjs），base64 會膨脹 4/3，還要留空間給圖檔與 JSON */
export const PDF_MAX_BYTES = 16 * 1024 * 1024;
/** 整個送出的附件（base64 後）上限，略低於閘道的 24 MB */
const FILES_MAX_B64 = 23 * 1024 * 1024;
/** 解析結果在記憶體裡留 30 分鐘：夠同事核對、改欄位；太久就可能是忘了的舊稿，重讀一次比較保險 */
export const DRAFT_TTL_MS = 30 * 60 * 1000;
const MAX_DRAFTS = 20;
const SID_RE = /^gw-\d{8}-[0-9a-f]{6}$/;

/**
 * 可以讀 PDF 的資料夾。
 * 為什麼要白名單：路徑是 AI 助理決定的，PDF 內容與對話可能被人動手腳（提示注入）叫它去讀別的檔；
 * 讀到的檔會被當成「附件」上傳到網站，所以只讓它碰同事放文件的地方（家目錄、repo 的 .local/），
 * 而且要真的是 .pdf、開頭是 %PDF-，連結（symlink）一律以實際位置判斷。
 * @param {{ pdfRoots?: string[] }} [opts]
 */
export function pdfRootsOf(opts = {}) {
  if (opts.pdfRoots?.length) return opts.pdfRoots.map((p) => path.resolve(p));
  const env = process.env.CDC_MCP_PDF_ROOTS;
  if (env)
    return env
      .split(path.delimiter)
      .filter(Boolean)
      .map((p) => path.resolve(p));
  return [os.homedir(), path.join(ROOT, '.local')];
}
const inside = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
};

/** 檢查路徑並讀檔；不合規定丟出白話錯誤 */
export async function readAllowedPdf(p, roots) {
  const err = (code, message) => Object.assign(new Error(message), { code });
  if (!/\.pdf$/i.test(String(p))) throw err('not_pdf', '只接受副檔名 .pdf 的檔案');
  const abs = path.resolve(String(p).replace(/^~(?=$|[\\/])/, os.homedir()));
  let real;
  try {
    real = await realpath(abs);
  } catch {
    throw err('not_found', `找不到檔案：${abs}`);
  }
  const realRoots = [];
  for (const r of roots) {
    try {
      realRoots.push(await realpath(r));
    } catch {
      /* 不存在的資料夾略過 */
    }
  }
  if (!/\.pdf$/i.test(real) || !realRoots.some((r) => inside(real, r)))
    throw err(
      'path_not_allowed',
      `這個位置不在允許讀取的資料夾內（${roots.join('、')}）。請把 PDF 放到家目錄或 repo 的 .local/，或請管理者設定 CDC_MCP_PDF_ROOTS。`,
    );
  const st = await stat(real);
  if (!st.isFile()) throw err('not_file', '這不是一個檔案');
  if (st.size > PDF_MAX_BYTES)
    throw err('too_large', `PDF ${(st.size / 1048576).toFixed(1)} MB，超過上限 ${PDF_MAX_BYTES / 1048576} MB（閘道一次最多收 24 MB，含圖檔）`);
  const bytes = new Uint8Array(await readFile(real));
  if (Buffer.from(bytes.subarray(0, 5)).toString('latin1') !== '%PDF-') throw err('not_pdf', '檔案內容不是 PDF（開頭不是 %PDF-）');
  return { real, bytes };
}

const listOf = (j) => (Array.isArray(j) ? j : Array.isArray(j?.data) ? j.data : Array.isArray(j?.items) ? j.items : []);
/** 網站上的卷期、文章、分類：與後台頁面嵌入的資料同源（建置時的 site.collections），這裡改讀公開 API */
async function siteLists(gw) {
  const warn = [];
  const get = async (p) => {
    try {
      return listOf(await gw.publicJson(p));
    } catch (e) {
      warn.push(`讀不到 ${p}（${short(e?.message, 80)}）`);
      return null;
    }
  };
  const pubs = (await get('/v1/publications.json')) ?? [];
  const issues = pubs.filter((p) => p.pubType === 'bulletin').sort((a, b) => Number(b.volume) - Number(a.volume) || Number(b.issue) - Number(a.issue));
  const articles = (await get('/v1/articles.json')) ?? [];
  const cats = await get('/v1/bulletin-categories.json');
  const categories = cats?.length
    ? cats.map(({ count, ...c }) => {
        void count;
        return c;
      })
    : DEFAULT_CATEGORIES;
  return { issues, articles, categories: sortCategories(categories), warn };
}
/** 公開 API 只有已上線的卷期；排程中的卷期再問閘道一次，免得重複建立 */
async function issueOnSite(gw, id) {
  try {
    const r = await gw.get(`/current?contentId=${encodeURIComponent(id)}&type=publication`);
    return r?.exists ? (r.item ?? { id }) : null;
  } catch {
    return null;
  }
}
const taipeiToday = (now) => new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
/** 與後台 setPdf 相同的檔名規則（小寫英數、點、連字號） */
// 中文檔名（例：「疫情報導-42卷18期.pdf」）清完只剩「42-18-.pdf」——第七十七輪實測遇到；英文字母不到 3 個就改用文章編號命名
const pdfNameOf = (p, fallback = 'article.pdf') => {
  const n = path
    .basename(p)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+/, '');
  return (n.replace(/\.pdf$/, '').match(/[a-z]/g) ?? []).length >= 3 ? n : fallback;
};

/** 給人看的摘要（read_pdf 與 save_draft 共用） */
function summarize(st, issue, ctx) {
  const figs = st.figures.map((f) => ({
    kind: f.kind === 'table' ? '表' : '圖',
    no: Number(f.no),
    caption: f.caption,
    image: f.file || null,
    tableRebuilt: f.kind === 'table' ? !!String(f.markdown ?? '').trim() : undefined,
    alt: f.alt || null,
  }));
  return {
    title: st.title,
    titleEn: st.titleEn || null,
    authors: parseAuthors(st.authors).map((a) => ({
      name: a.name,
      nameEn: a.nameEn ?? null,
      affiliations: a.affiliations ?? a.unit ?? null,
      corresponding: !!a.corresponding,
      email: a.email ?? null,
    })),
    affiliations: parseAffiliations(st.affiliations).map((f) => `${f.no}. ${f.name}`),
    issue: issue ? { id: issue.id, volume: issue.volume ?? null, number: issue.issue ?? null, date: issue.publishedAt ?? null, existing: !issue._new } : null,
    pages: st.pages || null,
    doi: st.doi || null,
    suggestedDoi: issue && Number(st.articleNo) ? suggestDoi(issue, Number(st.articleNo)) || null : null,
    category: st.articleType ? { key: st.articleType, label: categoryLabel(ctx.categories, st.articleType) } : null,
    keywords: String(st.keywords ?? '')
      .split(/[、,，;；]/)
      .map((x) => x.trim())
      .filter(Boolean),
    abstractChars: String(st.abstract ?? '').replace(/\s/g, '').length,
    abstractEnChars: String(st.abstractEn ?? '').replace(/\s/g, '').length,
    sections: st.sections.map((x) => x.heading),
    figures: figs,
    referencesCount: String(st.references ?? '')
      .split('\n')
      .filter((x) => x.trim()).length,
    receivedAt: st.receivedAt || null,
    acceptedAt: st.acceptedAt || null,
  };
}
const problemsText = (list) => ({
  errors: list.filter((p) => p.level === 'error').map((p) => p.msg),
  warnings: list.filter((p) => p.level === 'warn').map((p) => p.msg),
});

/**
 * @param {import('@modelcontextprotocol/sdk/server/mcp.js').McpServer} server
 * @param {ReturnType<typeof import('./gateway-client.mjs').createGatewayClient>} gw
 * @param {{ pdfRoots?: string[], now?: () => number, today?: string }} [opts]
 */
export function registerBulletinTools(server, gw, opts = {}) {
  const now = opts.now ?? (() => Date.now());
  const today = () => opts.today ?? taipeiToday(now());
  /** draftKey → 解析結果（只在這個 MCP server 的記憶體裡；重開就沒了，重讀 PDF 即可） */
  const drafts = new Map();
  const sweep = () => {
    for (const [k, d] of drafts) if (d.expiresAt <= now()) drafts.delete(k);
    while (drafts.size > MAX_DRAFTS) drafts.delete(drafts.keys().next().value);
  };

  server.registerTool(
    'bulletin_read_pdf',
    {
      title: '讀疫情報導 PDF（不存檔）',
      description: [
        '讀一份疫情報導文章 PDF，抽出篇名、作者、服務單位、卷期、頁碼、DOI、分類、摘要、段落、圖表、參考文獻，並把配到「圖 N」圖說的內嵌圖片準備成圖檔。',
        '規則與後台 /admin/bulletin/edit/ 上傳 PDF 完全相同。不會存檔、不會上傳。',
        '讀完請把抽出的欄位、warnings 與 problems 整理給同事看，請他核對（特別是篇次、頁碼、DOI、分類與圖的替代文字）；他確認後再用 draftKey 呼叫 bulletin_save_draft。',
        'path 只能是允許資料夾（預設：家目錄、repo 的 .local/）內的 .pdf，16 MB 以內。draftKey 30 分鐘內有效。',
      ].join('\n'),
      inputSchema: { path: z.string().min(5).max(1024).describe('本機 PDF 的完整路徑，例：/Users/me/Downloads/teb-42-19-1.pdf') },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ path: p }) => {
      try {
        sweep();
        const { real, bytes } = await readAllowedPdf(p, pdfRootsOf(opts));
        const T = today();
        const site = await siteLists(gw);
        const warnings = [...site.warn];
        let ex;
        try {
          ex = await extractPdfNode(bytes);
        } catch (e) {
          return fail(
            Object.assign(new Error(`PDF 讀不出來（${short(e?.message, 120)}）：可能是受保護或損壞的檔案。請改在後台上傳並手動貼文字。`), {
              code: 'pdf_unreadable',
            }),
          );
        }
        const text = manuscriptText(ex.pages);
        if (!text.trim())
          return fail(
            Object.assign(new Error('PDF 沒有文字層（可能是掃描檔）：AI 助理讀不到內容。請改在後台 /admin/bulletin/edit/ 上傳 PDF 並貼上文字。'), {
              code: 'no_text',
            }),
          );
        if (ex.numPages > ex.pages.length) warnings.push(`PDF 有 ${ex.numPages} 頁，只讀了前 ${ex.pages.length} 頁`);

        // 起始狀態與後台「新增文章」相同：預設最新一期、建議篇次、新卷期欄位填下一期
        const st0 = emptyState({ today: T, categories: site.categories });
        const latest = site.issues[0];
        if (latest) {
          st0.issueMode = 'existing';
          st0.issueId = latest.id;
        }
        const nx = suggestNextIssue(site.issues, T);
        st0.newVolume = String(nx.volume);
        st0.newIssue = String(nx.issue);
        const issues = [...site.issues];
        const r = applyManuscript({ ...st0, manuscript: text }, text, { issues });
        const st = r.state;
        // 公開 API 沒有、但閘道說網站上已有（排程中）⇒ 當作既有卷期
        if (st.issueMode === 'new' && r.issueHint) {
          const id = `publication.bulletin-${r.issueHint.volume}-${r.issueHint.issue}`;
          const onSite = await issueOnSite(gw, id);
          if (onSite) {
            issues.push({ volume: r.issueHint.volume, issue: r.issueHint.issue, publishedAt: r.issueHint.date || undefined, ...onSite, id });
            st.issueMode = 'existing';
            st.issueId = id;
          }
        }
        if (!r.issueHint) warnings.push(`PDF 頁首沒有認出卷期，暫用${latest ? `最新一期 ${latest.title ?? latest.id}` : '（無）'}；請同事確認要放哪一期`);
        const issue = resolveIssue(st, issues, { today: T });
        st.articleNo = issue?._new ? '1' : issue ? String(suggestArticleNo(site.articles, issue.id, issue)) : '';
        for (const n of r.notes ?? []) warnings.push(n);
        if (r.unassigned.length) warnings.push(`${r.unassigned.length} 段文字沒有歸到任何段落（例：「${short(r.unassigned[0], 60)}」），請在後台核對`);

        // 圖：配圖說 → 「圖N.png」→ assignFigureFiles 換成 fig-N.png（與後台拖圖進來同一套）
        const captions = captionsByPage(ex.pages.map((pg) => pageText(linesFromItems(pg.items))));
        const { assigned, leftovers, skipped } = matchImages(ex.images, captions);
        const byKey = new Map(ex.images.map((im) => [im.key, im]));
        const encoded = [];
        for (const a of assigned) {
          const im = byKey.get(a.key);
          const png = im && pngWithin(im.pixels, im.width, im.height);
          if (!png) {
            warnings.push(`圖 ${a.no} 的圖片太大、縮小後仍超過 2 MB，圖檔請在後台補上`);
            continue;
          }
          if (png.scaled) warnings.push(`圖 ${a.no} 原圖 ${im.width}×${im.height}，已縮成 ${png.width}×${png.height} 以符合 2 MB 上限`);
          encoded.push({ a, png });
        }
        const { figures, assigned: placed } = assignFigureFiles(
          st.figures,
          encoded.map((x) => ({ name: x.a.fileName })),
        );
        st.figures = figures;
        /** @type {Map<string, { bytes: Buffer, mime: string, sha256: string, width: number, height: number }>} */
        const images = new Map();
        placed.forEach((pl, i) => {
          const { png } = encoded[i];
          images.set(pl.to, { bytes: png.png, mime: 'image/png', sha256: sha256(png.png), width: png.width, height: png.height });
        });
        if (leftovers.length)
          warnings.push(
            `另有 ${leftovers.length} 張圖沒有對到圖說（第 ${[...new Set(leftovers.map((x) => x.page))].join('、')} 頁），沒有放進草稿；需要的話請在後台補上`,
          );
        if (st.figures.some((f) => f.file))
          warnings.push('有圖檔的圖必須有替代文字（無障礙必填）：請依圖的內容寫一句話，存草稿時用 overrides.figureAlts 帶入，並請同事確認');

        const pdf = {
          name: pdfNameOf(real, `${String(buildArticle(st, { today: T, issue, files: {} }).id).replace(/^article\./, '')}.pdf`),
          bytes,
          sha256: sha256(bytes),
        };
        st.pdfFile = pdf.name; // 與後台 read() 相同：PDF 宣告進 assets[]、pdfUrl 指向 /files/{id}/{檔名}
        const draftKey = `bul-${randomBytes(6).toString('hex')}`;
        const expiresAt = now() + DRAFT_TTL_MS;
        const entry = { state: st, issues, articles: site.articles, categories: site.categories, pdf, images, expiresAt, saved: null };
        drafts.set(draftKey, entry);
        const art = buildArticle(st, { today: T, issue, files: filesMeta(entry) });
        return ok({
          draftKey,
          expiresAt: new Date(expiresAt).toISOString(),
          pdf: { file: pdf.name, bytes: bytes.length, pages: ex.numPages },
          suggestedArticleNo: Number(st.articleNo) || null,
          articleId: art.id,
          ...summarize(st, issue, entry),
          report: r.report,
          extraction: describeExtraction({
            pages: ex.pages.length,
            chars: text.replace(/\s/g, '').length,
            assigned: placed,
            leftovers,
            skipped,
            tables: st.figures.filter((f) => f.kind === 'table' && f.markdown).length,
          }).replace('（下方可指定）', '（未放進草稿）'),
          warnings,
          problems: problemsText(problemsOf(art, { issue, articles: site.articles, today: T, categories: site.categories })),
          next: '請把以上欄位與提醒給同事核對；同事確認（或指出要改的欄位）後，呼叫 bulletin_save_draft（draftKey、articleNo，改過的欄位放 overrides）。',
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'bulletin_save_draft',
    {
      title: '疫情報導文章存草稿',
      description: [
        '把 bulletin_read_pdf 讀到的文章存成草稿（不會上線、也還沒送審），與後台 /admin/bulletin/edit/ 按「儲存草稿」相同：',
        '文章 JSON＋（卷期還不存在時）新卷期＋PDF 與配到的圖檔一起送進寫入閘道。只在同事核對過欄位之後呼叫。',
        'overrides：同事更正的欄位（title、titleEn、pages、doi、keywords、articleType、summary、diseases、owner…）；figureAlts：{"1": "圖 1 的替代文字"}，有圖檔的圖必填（沒給會暫用圖說並提醒）。',
        '同一個 draftKey 再存一次會接續同一件草稿。存好後把 submissionId、車道與提醒給同事看，等他同意再呼叫 bulletin_submit。',
      ].join('\n'),
      inputSchema: {
        draftKey: z
          .string()
          .regex(/^bul-[0-9a-f]{12}$/)
          .describe('bulletin_read_pdf 回傳的 draftKey'),
        articleNo: z.number().int().min(1).max(99).describe('本期第幾篇（同事確認過的篇次）'),
        owner: z
          .string()
          .regex(/^unit\.[a-z0-9-]{2,60}$/)
          .optional()
          .describe('權責單位，預設 unit.epidemic-intelligence'),
        overrides: z
          .object({
            title: z.string().min(2).max(200).optional(),
            titleEn: z.string().max(300).optional(),
            pages: z
              .string()
              .regex(/^\d{1,4}(\s*[-–—~]\s*\d{1,4})?$/)
              .optional(),
            doi: z.string().max(100).optional(),
            keywords: z.union([z.array(z.string().max(40)).max(20), z.string().max(400)]).optional(),
            keywordsEn: z.union([z.array(z.string().max(80)).max(20), z.string().max(800)]).optional(),
            articleType: z
              .string()
              .regex(/^[a-z][a-z0-9-]{1,40}$/)
              .optional(),
            summary: z.string().max(300).optional(),
            diseases: z
              .array(z.string().regex(/^disease\.[a-z0-9-]{1,80}$/))
              .max(20)
              .optional(),
            owner: z
              .string()
              .regex(/^unit\.[a-z0-9-]{2,60}$/)
              .optional(),
            receivedAt: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/)
              .optional(),
            acceptedAt: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/)
              .optional(),
            issueDate: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/)
              .optional()
              .describe('新卷期的出刊日（只有卷期要新建時有用）'),
            figureAlts: z
              .record(z.string().regex(/^\d{1,2}$/), z.string().min(2).max(300))
              .optional()
              .describe('圖號 → 替代文字'),
          })
          .optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ draftKey, articleNo, owner, overrides = {} }) => {
      try {
        sweep();
        const d = drafts.get(draftKey);
        if (!d)
          return fail(
            Object.assign(new Error('找不到這個 draftKey（超過 30 分鐘、或 MCP server 重開過）：請重新呼叫 bulletin_read_pdf'), { code: 'draft_expired' }),
          );
        const T = today();
        const st = { ...d.state, figures: d.state.figures.map((f) => ({ ...f })), articleNo: String(articleNo) };
        const o = overrides;
        for (const k of ['title', 'titleEn', 'pages', 'doi', 'articleType', 'summary', 'receivedAt', 'acceptedAt']) if (o[k] != null) st[k] = o[k];
        if (o.keywords != null) st.keywords = Array.isArray(o.keywords) ? o.keywords.join('、') : o.keywords;
        if (o.keywordsEn != null) st.keywordsEn = Array.isArray(o.keywordsEn) ? o.keywordsEn.join(', ') : o.keywordsEn;
        if (o.diseases) st.diseases = [...o.diseases];
        if (owner ?? o.owner) st.owner = owner ?? o.owner;
        if (o.issueDate) st.newDate = o.issueDate;
        const warnings = [];
        for (const f of st.figures) {
          const alt = o.figureAlts?.[String(Number(f.no))];
          if (f.kind === 'figure' && alt) f.alt = alt;
          if (f.file && !String(f.alt ?? '').trim()) {
            f.alt = `圖${f.no}：${f.caption}`.slice(0, 300);
            warnings.push(`圖 ${f.no} 沒有提供替代文字，暫用圖說；請同事在後台確認或改寫`);
          }
        }
        const issue = resolveIssue(st, d.issues, { today: T });
        if (!issue) return fail(Object.assign(new Error('不知道要放哪一期（PDF 沒有卷期、網站上也沒有卷期）：請在後台處理'), { code: 'no_issue' }));
        d.state = st; // 下次存檔沿用同事改過的欄位
        /** @type {any} */
        const article = buildArticle(st, { today: T, issue, files: filesMeta(d) });
        const problems = problemsText(problemsOf(article, { issue, articles: d.articles, today: T, categories: d.categories }));

        const companions = [];
        if (issue._new) {
          const { _new, ...clean } = issue;
          void _new;
          companions.push(clean);
        }
        const files = [{ name: d.pdf.name, base64: Buffer.from(d.pdf.bytes).toString('base64') }];
        for (const [name, m] of d.images) if ((article.figures ?? []).some((f) => f.file === name)) files.push({ name, base64: m.bytes.toString('base64') });
        const b64 = files.reduce((n, f) => n + f.base64.length, 0);
        if (b64 > FILES_MAX_B64)
          return fail(
            Object.assign(new Error(`PDF 與圖檔合計約 ${(b64 / 1048576).toFixed(1)} MB（編碼後），超過閘道上限；請改在後台上傳`), { code: 'too_large' }),
          );
        const again = d.saved?.id === article.id ? d.saved : null;
        /** @type {any} */
        const body = {
          item: article,
          baseHash: again?.hash ?? 'new',
          ...(again?.submissionId ? { submissionId: again.submissionId } : {}),
          ...(companions.length ? { companions } : {}),
          files,
        };
        let v;
        try {
          v = (await gw.post('/drafts', body)).body;
        } catch (e) {
          if (Array.isArray(e?.body?.fields) && e.body.fields.length) {
            return {
              isError: true,
              content: [
                {
                  type: /** @type {const} */ ('text'),
                  text: JSON.stringify(
                    {
                      saved: false,
                      error: e.code,
                      message: e.message,
                      errors: e.body.fields.map((f) => `${f.label ?? f.field ?? '欄位'}：${f.message}`),
                      localCheck: problems,
                      next: '請把這些問題說給同事聽；能用 overrides 改的就改了再存一次，其他請到後台處理。',
                    },
                    null,
                    2,
                  ),
                },
              ],
            };
          }
          return fail(e);
        }
        d.saved = { id: article.id, submissionId: v?.id, hash: v?.contentHash };
        d.expiresAt = now() + DRAFT_TTL_MS;
        return ok({
          saved: true,
          submissionId: v?.id,
          contentId: article.id,
          status: v?.statusLabel,
          lane: v?.laneLabel,
          laneNotes: v?.laneNotes,
          aiAssisted: v?.aiAssisted,
          contentHash: v?.contentHash,
          newIssue: companions[0]?.id ?? null,
          files: files.map((f) => f.name),
          warnings,
          problems,
          next: '請把存檔結果與提醒給同事看；同事明確同意送審後，再呼叫 bulletin_submit（帶 submissionId）。',
        });
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    'bulletin_submit',
    {
      title: '疫情報導文章送審',
      description:
        '把 bulletin_save_draft 存好的草稿送給審核人。只在同事看過欄位與提醒、明確說「送審」之後才呼叫。這個工具不會讓文章上線：AI 協助的送審件一律走一般車道，要另一位同事在後台核准後才會發布。',
      inputSchema: { submissionId: z.string().regex(SID_RE).describe('bulletin_save_draft 回傳的 submissionId') },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ submissionId }) => {
      try {
        const v = (await gw.post('/submit', { submissionId })).body;
        return ok({
          submitted: true,
          submissionId: v?.id ?? submissionId,
          status: v?.statusLabel,
          lane: v?.laneLabel,
          laneNotes: v?.laneNotes,
          requiredApprovals: v?.requiredApprovals,
          aiAssisted: v?.aiAssisted,
          reviewUrl: `${gw.siteUrl}/admin/review/`,
          note: '已送審，尚未上線；需要審核人在後台核准。',
        });
      } catch (e) {
        return fail(e);
      }
    },
  );
}

/** 與後台 filesMeta 相同：宣告進 assets[] 的檔案資訊 */
function filesMeta(d) {
  /** @type {Record<string, any>} */
  const o = {};
  for (const [f, m] of d.images) o[f] = { kind: 'image', mime: m.mime, bytes: m.bytes.length, sha256: m.sha256, width: m.width, height: m.height };
  o[d.pdf.name] = { kind: 'attachment', mime: 'application/pdf', bytes: d.pdf.bytes.length, sha256: d.pdf.sha256 };
  return o;
}
