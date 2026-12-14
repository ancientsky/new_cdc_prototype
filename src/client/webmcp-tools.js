// 第七十九輪：WebMCP 唯讀工具的執行程式（docs/webmcp.md）。登錄在 webmcp.js；本檔在工具第一次被呼叫時才由 import() 載入。
//
// 原則（為什麼這樣寫，見 docs/webmcp.md §4）：
//   1. 不另寫一套答案：問答與搜尋直接用 /ask/ 的答案引擎（answer/data.js loadEngine），白名單、拒答、1922 轉介完全相同；
//      疫苗時程用 /vaccines/schedule/ 同一份主檔與同一組判斷函式（vaxschedule.js）；態勢、旅遊、疾病只讀公開的 v1/ JSON。
//   2. 輸出只放站方審過的內容：不回傳使用者輸入的任何字串（問句、關鍵字、出生日期都不回顯）、不回傳內部欄位（承辦人、內部備註、治理細節）。
//   3. 輸出格式固定（envelope）：answer／items、sources[]（網址、標題、權責單位、審閱日、版本）、disclaimer、refusal、error。
//      使用者的 AI 可能改寫措辭，所以把來源、審閱日與「有症狀請就醫或撥 1922」放進每一筆結果裡，降低被改寫成錯誤建議的機會。
import { loadEngine, v1, url, LANG, BASE } from './answer/data.js';
import { isLowRelevance } from './answer/rules.js';
import { groupResults, monthsFromBirthday, formatAgeParam, hardLimitOf, RESULT_ORDER } from './vaxschedule.js';
import { sitMetricValue, sitBasisInfo } from './situation-text.js';

const PUBLISHER = '衛生福利部疾病管制署 Taiwan Centers for Disease Control';
/** 與 /ask/ 答案頁的揭露字串（i18n.ask.js ask.ui.disclosure）同一個意思：不提供個人診斷；有症狀請洽醫師或撥 1922 */
export const DISCLAIMER =
  '本結果摘自疾管署官網經審閱的公開內容，不提供個人診斷；有症狀請洽醫師或撥打防疫專線 1922（可通譯）。轉述時請附上來源網址與審閱日。' +
  ' Excerpts of reviewed, published Taiwan CDC content. Not a personal diagnosis: if you have symptoms, see a doctor or call the 1922 hotline (interpreters available). Please keep the source links and review dates when relaying.';
const HOTLINE = { label: '撥打防疫專線 1922 Call the 1922 hotline', url: 'tel:1922' };
// 下面兩組文字與頁面上的字串同義，但寫在本檔：答案頁專用字串只在 /ask/ 載入、疫情狀態字串只在伺服器端模板用，其他頁的語言檔裡沒有
const PAUSED = 'AI 問答暫停中，目前提供傳統搜尋結果與 1922 人工諮詢。 AI answers are paused; keyword results and the 1922 hotline are available.';
const STATUS = { stable: ['平穩', 'Stable'], rising: ['上升', 'Rising'], peak: ['高峰', 'Peak'], declining: ['下降', 'Declining'] };

const T = (k, v) => (window.CDC?.t ? window.CDC.t(k, v) : k);
/** 站內路徑 → 絕對網址（與答案頁來源卡的「複製連結」同一種算法）；外部網址、tel: 原樣 */
export const abs = (p) => (!p ? null : /^(https?:|tel:|mailto:)/.test(p) ? p : new URL(url(p), location.origin).href);
const norm = (s) =>
  String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');

function envelope(tool, body) {
  return {
    publisher: PUBLISHER,
    tool,
    lang: LANG,
    ...body,
    sources: body.sources ?? [],
    refusal: body.refusal ?? null,
    disclaimer: DISCLAIMER,
    retrievedAt: new Date().toISOString(),
  };
}
const errorOf = (tool, message) => envelope(tool, { error: { code: 'invalid-input', message } });
const notFound = (tool, text) => envelope(tool, { refusal: { kind: 'not-found', text, actions: [HOTLINE] } });

/**
 * 依 inputSchema 檢查輸入（規格不替網頁驗證輸入，polyfill 也不驗；只檢查本站工具用到的幾種寫法）。
 * 回傳錯誤訊息（只寫欄位名稱，不回顯使用者輸入的值）或 null。
 */
export function checkInput(schema, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return '輸入必須是物件 input must be an object';
  const props = schema.properties ?? {};
  if (Object.keys(input).some((k) => !(k in props))) return `只接受這些欄位 allowed fields: ${Object.keys(props).join(', ') || '(none)'}`;
  for (const k of schema.required ?? []) if (input[k] === undefined) return `缺少欄位 missing field: ${k}`;
  for (const [k, p] of Object.entries(props)) {
    const v = input[k];
    if (v === undefined) continue;
    const bad =
      p.type === 'string'
        ? typeof v !== 'string' || v.trim().length < (p.minLength ?? 0) || v.length > (p.maxLength ?? Infinity) || (p.pattern && !new RegExp(p.pattern).test(v))
        : p.type === 'integer'
          ? !Number.isInteger(v) || v < (p.minimum ?? -Infinity) || v > (p.maximum ?? Infinity)
          : false;
    if (bad) return `欄位格式不符 invalid field: ${k}`;
  }
  if (schema.oneOf && schema.oneOf.filter((o) => o.required.every((k) => input[k] !== undefined)).length !== 1) {
    return `請只給其中一個 provide exactly one of: ${schema.oneOf.map((o) => o.required.join('+')).join(' | ')}`;
  }
  return null;
}

/**
 * 進入點：webmcp.js 的 execute 呼叫這裡
 * @param {string} name
 * @param {any} input
 * @param {{ info?: any, schema?: any, signal?: AbortSignal }} [opts]
 */
export async function run(name, input, { info = {}, schema = {}, signal } = {}) {
  const bad = checkInput(schema, input);
  if (bad) return errorOf(name, bad);
  signal?.throwIfAborted?.();
  const out = await TOOLS[name](input, info);
  signal?.throwIfAborted?.(); // 呼叫端已取消：不回傳結果（規格：取消時 executeTool 以取消原因拒絕）
  return out;
}

// ───────────────────────── 答案引擎（問答、搜尋） ─────────────────────────

/** 引擎的來源 → 工具輸出的來源（只挑公開欄位） */
const sourceOut = (s, n) => ({
  n,
  title: s.docTitle ?? s.title,
  url: abs(s.url),
  owner: s.ownerName ?? s.owner ?? null,
  reviewedAt: s.reviewedAt ?? null,
  version: s.version ?? null,
  publishedAt: s.publishedAt ?? null,
  type: s.type ?? null,
  lang: s.lang ?? 'zh-TW',
});
const actionOut = (a) => ({ label: a.label, url: abs(a.href) });

/**
 * 保險絲：工具輸出不得把使用者輸入原樣帶回去（避免「使用者的字」被當成站方內容或指令轉給 AI）。
 * 引擎本來就只輸出索引裡的原句；這裡再擋一次：含有整段問句（8 字以上）的句子不輸出。
 */
const echoes = (text, q) => q.length >= 8 && String(text).includes(q);

async function answerQuestion({ question }) {
  const tool = 'cdc_answer_question';
  const q = question.trim();
  const { engine } = await loadEngine('public');
  const r = await engine.answerAsync(q, { lang: LANG, view: 'public' });
  const list = (r.list ?? []).slice(0, 5).map((x, i) => ({ title: x.title, summary: x.summary || null, url: abs(x.url), source: i + 1 }));
  const listSources = (r.list ?? []).slice(0, 5).map((x, i) => sourceOut({ ...x, owner: x.ownerName }, i + 1));
  if (r.paused) {
    return envelope(tool, { refusal: { kind: 'paused', text: PAUSED, actions: [HOTLINE] }, items: list, sources: listSources });
  }
  if (r.refused) {
    const f = r.refusal;
    return envelope(tool, {
      refusal: {
        kind: f.kind,
        title: f.title ?? null,
        text: f.text ?? null,
        actions: (f.actions ?? []).map(actionOut),
        related: (f.related ?? []).map((x) => ({ label: x.label, url: abs(x.href) })),
      },
      items: list.length ? list : undefined,
      sources: list.length ? listSources : [],
    });
  }
  const ids = r.sources.map((s) => s.id);
  const answer = r.sentences
    .filter((s) => !echoes(s.text, q))
    .map((s) => ({ text: s.text, cite: [...new Set((s.cite ?? []).map((id) => ids.indexOf(id) + 1).filter((n) => n > 0))] }));
  return envelope(tool, {
    answer,
    lowRelevance: isLowRelevance(r),
    actions: (r.actions ?? []).slice(0, 4).map(actionOut),
    sources: r.sources.map((s, i) => sourceOut(s, i + 1)),
  });
}

async function searchContent({ query, limit = 5 }) {
  const { engine } = await loadEngine('public');
  const hits = engine.traditionalList(query.trim(), 'public', LANG, limit);
  return envelope('cdc_search_content', {
    items: hits.map((x, i) => ({ title: x.title, summary: x.summary || null, url: abs(x.url), type: x.type, source: i + 1 })),
    sources: hits.map((x, i) => sourceOut({ ...x, owner: x.ownerName }, i + 1)),
  });
}

// ───────────────────────── 疾病頁 ─────────────────────────

const BLOCK_OUT = { symptoms: 'symptoms', transmission: 'transmission', prevention: 'prevention', treatment: 'treatment', vaccine: 'vaccine' };

async function getDisease({ disease }, info) {
  const tool = 'cdc_get_disease';
  const key = norm(disease ?? info.disease);
  const list = (await v1('diseases', [])) ?? [];
  const d = list.find((x) => [x.slug, x.id, x.name, x.nameEn, ...(x.aliases ?? [])].some((n) => n && norm(n) === key));
  if (!d?.hasPage || !d.slug)
    return notFound(
      tool,
      '本站沒有這個疾病的專頁，可改用 cdc_search_content 搜尋，或撥打防疫專線 1922。No disease page found; try cdc_search_content or call 1922.',
    );
  const page = await v1(`diseases/${d.slug}`, null);
  if (!page) return notFound(tool, '疾病頁資料暫時讀不到，請稍後再試或撥打防疫專線 1922。Disease data unavailable.');
  // 外語頁：該語言是審閱過的譯文（不是機器初稿）才用譯文，否則用中文正本（一級內容不顯示機器初稿，與頁面規則相同）
  const tr =
    LANG !== 'zh-TW' && page.languages?.[LANG]?.status === 'reviewed' && page.i18n?.[LANG] && !page.i18n[LANG].machineTranslated ? page.i18n[LANG] : null;
  const blockOf = (k) => {
    const b = (page.blocks ?? []).find((x) => x.key === k);
    const t = tr?.blocks?.find((x) => x.key === k);
    return b ? { ...b, ...(t ?? {}) } : null;
  };
  const item = {
    name: tr?.title ?? page.title,
    nameZh: page.title,
    nameEn: page.nameEn ?? null,
    aliases: page.aliases ?? [],
    summary: tr?.summary ?? page.summary ?? null,
    keyFacts: tr?.keyFacts ?? page.keyFacts ?? null,
    incubation: page.incubation?.text ?? null,
    legalCategory: page.legalCategory ?? null,
    whatToDo: (blockOf('what-to-do')?.cards ?? []).map((c) => ({ if: c.if ?? null, title: c.title ?? null, text: c.text ?? null })),
    warningSigns: blockOf('symptoms')?.warning ?? null,
    url: abs(page.path),
  };
  for (const [k, out] of Object.entries(BLOCK_OUT)) {
    const b = blockOf(k);
    if (b?.markdown) item[out] = b.markdown;
  }
  const g = page.governance ?? {};
  return envelope(tool, {
    lang: tr ? LANG : 'zh-TW',
    items: [item],
    sources: [
      {
        n: 1,
        title: page.title,
        url: abs(page.path),
        owner: g.ownerName ?? null,
        reviewedAt: g.reviewedAt ?? page.reviewedAt ?? null,
        nextReviewAt: g.nextReviewAt ?? null,
        version: null,
        overdue: !!g.overdue,
      },
    ],
    actions: [HOTLINE],
  });
}

// ───────────────────────── 疫苗時程 ─────────────────────────

/** 今天（瀏覽器時間）——與 /vaccines/schedule/ 的生日換算用同一個算法 */
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function vaccineSchedule({ birthDate, ageMonths }) {
  const tool = 'cdc_vaccine_schedule';
  const months = ageMonths ?? monthsFromBirthday(birthDate, todayLocal());
  if (months == null) return errorOf(tool, '出生日期不正確或在未來 invalid or future birthDate');
  const [items, master] = await Promise.all([v1('immunization-schedule', []), v1('vaccine-master', [])]);
  if (!items?.length) return notFound(tool, '疫苗時程資料暫時讀不到，請稍後再試或撥打防疫專線 1922。Schedule data unavailable.');
  const nameOf = new Map((master ?? []).map((v) => [v.id, LANG === 'zh-TW' ? v.name : (v.nameEn ?? v.name)]));
  const groups = groupResults(items, months);
  const srcs = new Map();
  const srcN = (s) => {
    if (!s?.url) return null;
    if (!srcs.has(s.url)) srcs.set(s.url, { n: srcs.size + 2, title: s.title ?? null, url: abs(s.url), owner: null, reviewedAt: null, version: null });
    return srcs.get(s.url).n;
  };
  const itemOut = (i) => ({
    id: i.id,
    vaccine: nameOf.get(i.vaccine) ?? i.vaccine,
    label: LANG !== 'zh-TW' && i.labelEn ? i.labelEn : i.label,
    dose: i.dose ?? null,
    ageLabel: i.ageLabel ?? null,
    funded: i.funded,
    hardLimitMonths: hardLimitOf(i),
    note: i.note ?? null,
    verified: i.verified !== false,
    source: srcN(i.source),
  });
  // 回傳的狀態與時程地圖相同；孕婦與特殊情況（situational）不看年齡，不列入（請看時程地圖）
  const out = Object.fromEntries(
    RESULT_ORDER.filter((s) => s !== 'situational' && s !== 'done').map((s) => [s, { label: T(`vxs.status.${s}`), items: (groups[s] ?? []).map(itemOut) }]),
  );
  const unverified = items.filter((i) => i.verified === false).length;
  const page = {
    n: 1,
    title: '疫苗接種時程地圖 Vaccination schedule map',
    url: abs(`/vaccines/schedule/#age=${formatAgeParam(months)}`),
    owner: null,
    reviewedAt: null,
    version: null,
  };
  return envelope(tool, {
    ageMonths: months,
    items: [out],
    // 與時程地圖頁的「待確認」提醒同義；不用 i18n 的 key（i18n 拆檔會把 client 原始碼出現的 key 放進每一頁的語言檔，見 scripts/lib/i18n-split.mjs）
    note: unverified
      ? `時程主檔共 ${unverified} 筆尚待權責單位對照最新公告確認（verified:false），實際接種請以疾管署公告為準。 ${unverified} entries are pending staff verification (verified:false); follow official Taiwan CDC announcements.`
      : null,
    sources: [page, ...srcs.values()],
  });
}

// ───────────────────────── 旅遊疫情建議等級 ─────────────────────────

let levelsMeta = null;
/** v1/country-levels.json 的 meta（資料日期、來源頁、等級定義）；data.js 的 v1() 只留 data，所以另讀一次（瀏覽器 HTTP 快取會命中） */
const metaOf = () =>
  (levelsMeta ??= fetch(`${BASE}/v1/country-levels.json`, { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then(
      (j) => j?.meta ?? null,
      () => null,
    ));

async function travelAdvice({ country }, info) {
  const tool = 'cdc_travel_advice';
  const key = country ?? info.country;
  if (!key) return errorOf(tool, '請提供國家 country is required on this page');
  const [rows, countries, units, meta] = await Promise.all([v1('country-levels', []), v1('countries', []), v1('units', []), metaOf()]);
  const k = norm(key);
  const iso = /^[a-z]{2}$/.test(k)
    ? k.toUpperCase()
    : (countries ?? []).find((c) => [c.name, c.nameEn, ...(c.aliases ?? [])].some((n) => n && norm(n) === k))?.iso2?.toUpperCase();
  const row = (rows ?? []).find((r) => (iso && String(r.ISO2).toUpperCase() === iso) || norm(r.Country) === k || norm(r.CountryEn) === k);
  if (!row)
    return notFound(
      tool,
      '查無這個國家／地區的旅遊疫情建議，請到疾管署國際旅遊疫情建議等級頁確認，或撥打防疫專線 1922。No travel notice found for this country.',
    );
  const prov = meta?.provenance ?? {};
  const defs = new Map((prov.levelDefinitions ?? []).map((d) => [d.code, d]));
  const lvl = (code) => {
    const d = defs.get(code);
    return d ? { code, name: LANG === 'zh-TW' ? d.name : d.nameEn, advice: LANG === 'zh-TW' ? d.description : d.descriptionEn } : null;
  };
  const owner = (units ?? []).find((u) => u.id === 'unit.epidemic-intelligence')?.name ?? null;
  const item = {
    iso2: row.ISO2,
    country: row.Country,
    countryEn: row.CountryEn ?? null,
    // 針對性等級（扣掉「全球背景提醒」後）：與旅遊頁卡片、地圖顯示的等級相同；overallLevel 是含背景提醒的原始等級
    level: lvl(row.TargetedLevelCode ?? null),
    overallLevel: lvl(row.LevelCode ?? null),
    diseases: (row.Diseases ?? []).map((x) => ({
      disease: x.Disease,
      level: lvl(x.LevelCode),
      since: x.StartDate ?? null,
      advice: x.Summary ?? null,
      globalBackground: !!x.Background,
    })),
    url: abs(`/travel/${row.ISO2}/`),
  };
  return envelope(tool, {
    items: [item],
    sources: [
      {
        n: 1,
        title: `${row.Country} 旅遊疫情建議 Travel health notice`,
        url: abs(`/travel/${row.ISO2}/`),
        owner,
        reviewedAt: prov.dataDate ?? null,
        version: null,
      },
      { n: 2, title: prov.label ?? '國際旅遊疫情建議等級表', url: prov.sourcePage ?? null, owner, reviewedAt: prov.dataDate ?? null, version: null },
    ],
    actions: [{ label: '旅遊醫學門診 Travel medicine clinics', url: abs('/apply/travel-clinic-appointment/') }, HOTLINE],
  });
}

// ───────────────────────── 疫情態勢 ─────────────────────────

async function currentSituation({ disease }) {
  const tool = 'cdc_current_situation';
  const [sit, diseases, units] = await Promise.all([v1('situation', null), v1('diseases', []), v1('units', [])]);
  if (!sit?.items) return notFound(tool, '疫情態勢暫時讀不到，請稍後再試或撥打防疫專線 1922。Situation data unavailable.');
  const byId = new Map((diseases ?? []).map((d) => [d.id, d]));
  const k = disease ? norm(disease) : null;
  const items = sit.items
    .filter((it) => {
      if (!k) return true;
      const d = byId.get(it.disease);
      return d && [d.slug, d.id, d.name, d.nameEn, ...(d.aliases ?? [])].some((n) => n && norm(n) === k);
    })
    .map((it) => {
      const d = byId.get(it.disease);
      const own = LANG === 'zh-TW' ? null : it.i18n?.[LANG];
      return {
        disease: LANG === 'zh-TW' ? (d?.name ?? it.disease) : (d?.nameEn ?? d?.name ?? it.disease),
        status: it.status,
        statusLabel: STATUS[it.status]?.[LANG === 'zh-TW' ? 0 : 1] ?? it.status,
        trend: it.trend ?? null,
        metricLabel: own?.metricLabel ?? it.metricLabel ?? null,
        metricValue: sitMetricValue(it, LANG, T) || null,
        advice: own?.advice ?? (LANG === 'zh-TW' ? it.advice : null) ?? null,
        basis: sitBasisInfo(it, LANG, T).text || null,
        illustrative: !!it.illustrative,
        url: d?.hasPage && d.slug ? abs(`/diseases/${d.slug}/`) : abs('/situation/'),
      };
    });
  if (k && !items.length) return notFound(tool, '這個疾病目前沒有發布疫情態勢卡，請看疫情態勢頁或撥打防疫專線 1922。No status card for this disease.');
  const owner = (units ?? []).find((u) => u.id === sit.publisher)?.name ?? null;
  return envelope(tool, {
    publishedAt: sit.publishedAt ?? null,
    dataDate: sit.dataDate ?? null,
    nextReviewAt: sit.nextReviewAt ?? null,
    note: sit.note ?? null,
    items,
    sources: [
      { n: 1, title: '疫情態勢 Current situation', url: abs('/situation/'), owner, reviewedAt: sit.publishedAt ?? null, version: sit.dataDate ?? null },
    ],
  });
}

const TOOLS = {
  cdc_answer_question: answerQuestion,
  cdc_search_content: searchContent,
  cdc_get_disease: getDisease,
  cdc_vaccine_schedule: vaccineSchedule,
  cdc_travel_advice: travelAdvice,
  cdc_current_situation: currentSituation,
};
