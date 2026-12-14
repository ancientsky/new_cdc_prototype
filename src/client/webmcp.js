// @ts-check
/// <reference types="webmcp-types" />
// 第七十九輪：WebMCP 唯讀工具試行（docs/webmcp.md、ARCHITECTURE §80）。
//
// WebMCP 是 W3C Web Machine Learning 社群小組草案（不是標準）：網頁用 document.modelContext.registerTool() 登錄「工具」，
// 使用者自己瀏覽器裡的 AI 助理可以呼叫這些工具，拿到本站審過的內容（有來源、權責單位、審閱日），而不是去爬畫面猜。
//
// 這個檔怎麼被載入：ui.js（每頁都有）只在瀏覽器真的有 document.modelContext（或舊寫法 navigator.modelContext）時才 import() 本檔。
//   沒有 WebMCP 的瀏覽器（目前絕大多數，包含所有 iPhone）：本檔不下載、不執行、不發任何請求。
//   有 WebMCP 時：本檔只登錄工具的名稱、說明與輸入格式（幾 KB）；工具真正被呼叫時才載入 webmcp-tools.js，再由它載入答案引擎與 v1 資料。
//
// 規格改版時要改的地方都在本檔：
//   - API 在哪裡：ctxOf()（現行規格是 document.modelContext；早期草案是 navigator.modelContext，兩個都偵測、document 優先）
//   - registerTool() 的參數：register()（name、title、description、inputSchema、annotations、execute；第二個參數 { signal }）
//   - annotations 的欄位名稱：RO
// 工具的執行邏輯與輸出格式在 webmcp-tools.js；測試在 tests/webmcp.test.mjs。
// 全部是唯讀工具：沒有任何寫入、送出、登入或個資相關的工具，以後也不加（理由見 docs/webmcp.md §2）。

const BROWSER = typeof document !== 'undefined';
/** @returns {any} */
const ctxOf = () => (BROWSER && (document.modelContext || /** @type {any} */ (navigator).modelContext)) || null;

/** 去掉 basePath 與語言前綴後的站內路徑（/en/diseases/dengue/ → /diseases/dengue/）。Node 測試直接傳三個參數 */
export function sitePath(
  pathname = location.pathname,
  base = document.documentElement.dataset.base || '',
  langPath = document.documentElement.dataset.langPath || '',
) {
  let p = pathname;
  if (base && p.startsWith(base)) p = p.slice(base.length) || '/';
  if (langPath && (p === langPath || p.startsWith(`${langPath}/`))) p = p.slice(langPath.length) || '/';
  return p.replace(/index\.html$/, '');
}

/** 這一頁要登錄哪些頁面專屬工具（與 docs/webmcp.md §3 的表一致） */
export function pageInfo(p) {
  const disease = /^\/diseases\/([a-z0-9-]+)\/$/.exec(p)?.[1] ?? null;
  const country = /^\/travel\/([A-Z]{2})\/$/.exec(p)?.[1] ?? null;
  return {
    admin: p.startsWith('/admin/'),
    disease,
    country,
    vaccine: /^\/(vaccines|tasks\/vaccines)\//.test(p),
    travel: /^\/(travel|tasks\/travel)\//.test(p),
    situation: p === '/' || /^\/(situation|tasks\/situation)\//.test(p),
  };
}

// 描述用繁中＋簡短英文：使用者的 AI 可能是任何語言，英文那句讓它判斷「什麼時候該叫這個工具」
const S = (props, extra = {}) => ({ type: 'object', properties: props, additionalProperties: false, ...extra });
const str = (description, maxLength, more = {}) => ({ type: 'string', minLength: 1, maxLength, description, ...more });
const NOTE = '只回傳疾管署官網已審閱公開的內容與來源。Returns only reviewed, published Taiwan CDC content with sources.';

export const TOOLS = {
  cdc_answer_question: {
    title: '疾管署智慧問答',
    description: `用疾管署官網的智慧問答引擎回答傳染病、疫苗、出國、申請服務等問題，回傳逐字引用的官方句子與來源；個人診斷、用藥劑量等問題會拒答並轉介 1922。${NOTE} Answer a question about infectious diseases, vaccines or travel health in Taiwan with verbatim quotes from Taiwan CDC; refuses personal diagnosis and dosing questions (refers to the 1922 hotline).`,
    inputSchema: S({ question: str('問題（中文或其他語言）。The question, in Chinese or another language.', 500) }, { required: ['question'] }),
  },
  cdc_search_content: {
    title: '搜尋疾管署內容',
    description: `搜尋疾管署官網的 AI 白名單內容（疾病、Q&A、疫苗、文件、申請服務），回傳標題、摘要與網址。${NOTE} Search Taiwan CDC pages; returns titles, summaries and URLs.`,
    inputSchema: S(
      {
        query: str('關鍵字。Search keywords.', 200),
        limit: { type: 'integer', minimum: 1, maximum: 10, default: 5, description: '最多幾筆（1–10）。Max results.' },
      },
      { required: ['query'] },
    ),
  },
  cdc_get_disease: {
    title: '疾病重點',
    description: `取得疾病頁的結構化重點：症狀與警示徵象、潛伏期、傳染方式、預防、我該怎麼辦。不填就是目前這一頁的疾病。${NOTE} Key facts of a disease page (symptoms, warning signs, incubation, prevention, what to do). Defaults to the disease on this page.`,
    inputSchema: S({ disease: str('疾病名稱、英文名或網址代號（例：登革熱、dengue）。Disease name or slug.', 60) }),
  },
  cdc_vaccine_schedule: {
    title: '依年齡查應接種疫苗',
    description: `依出生日期或月齡，用疫苗接種時程地圖同一份時程主檔，列出現在可打、即將可打、應已完成的疫苗與是否公費。出生日期只在瀏覽器內計算，不會送出。${NOTE} Which vaccines are due by age, from the same schedule as the Taiwan CDC schedule map. Give birthDate or ageMonths.`,
    inputSchema: S(
      {
        birthDate: str('出生日期 YYYY-MM-DD。Date of birth.', 10, { pattern: '^\\d{4}-\\d{2}-\\d{2}$' }),
        ageMonths: { type: 'integer', minimum: 0, maximum: 1440, description: '滿幾個月（0–1440）。Age in completed months.' },
      },
      { oneOf: [{ required: ['birthDate'] }, { required: ['ageMonths'] }] },
    ),
  },
  cdc_travel_advice: {
    title: '國際旅遊疫情建議等級',
    description: `查某個國家／地區的國際旅遊疫情建議等級、涉及疾病與建議。在國家頁可不填。${NOTE} Taiwan CDC travel health notice level and advice for a country (ISO code or name).`,
    inputSchema: S({ country: str('國家：ISO 兩碼、中文或英文名（例：JP、日本、Japan）。Country code or name.', 60) }),
  },
  cdc_current_situation: {
    title: '疫情態勢',
    description: `疫情中心發布的國內疫情態勢卡：每個疾病目前的狀態（平穩、上升、高峰、下降）、趨勢、指標與發布日。${NOTE} Current domestic outbreak status cards published by Taiwan CDC, with publication date.`,
    inputSchema: S({ disease: str('只看某個疾病（可不填）。Optional disease filter.', 60) }),
  },
};

/** annotations：全部唯讀；內容是本站審過的，不是使用者產生的內容；沒有會造成後果的動作 */
const RO = { readOnlyHint: true, untrustedContentHint: false, consequentialHint: false };

/** 這一頁要登錄的工具名稱（全站兩個＋頁面專屬） */
export function toolsFor(info) {
  if (info.admin) return []; // 後台不登錄：同事的後台操作走第七十七輪的後端 MCP 與寫入閘道（docs/mcp.md）
  const names = ['cdc_answer_question', 'cdc_search_content'];
  if (info.disease) names.push('cdc_get_disease');
  if (info.vaccine) names.push('cdc_vaccine_schedule');
  if (info.travel) names.push('cdc_travel_advice');
  if (info.situation) names.push('cdc_current_situation');
  return names;
}

let ac = null;
function register(mc) {
  const info = pageInfo(sitePath());
  ac = new AbortController();
  const signal = ac.signal;
  for (const name of toolsFor(info)) {
    const t = TOOLS[name];
    mc.registerTool(
      {
        name,
        title: t.title,
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: RO,
        // 第一次呼叫才載入執行程式（與答案引擎）；之後由瀏覽器的模組快取直接取用
        execute: async (input, opts) => (await import('./webmcp-tools.js')).run(name, input ?? {}, { info, schema: t.inputSchema, signal: opts?.signal }),
      },
      { signal },
    ).catch(() => {}); // 權限政策不允許、同名已登錄等：不影響頁面
  }
}

const mc = ctxOf();
if (mc && typeof mc.registerTool === 'function') {
  register(mc);
  // 規格建議用 AbortSignal 管理工具的生命週期。本站是多頁靜態站，換頁時文件本身就會連同工具一起消失；
  // 這裡另外處理「上一頁」快取（bfcache）：離開時取消登錄、從快取回來時重新登錄，避免同一頁的工具重複或殘留
  addEventListener('pagehide', () => ac?.abort());
  addEventListener('pageshow', (e) => {
    if (e.persisted) register(mc);
  });
}
