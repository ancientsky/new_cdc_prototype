// @ts-check
// 院所名單（第八十八輪，規格 FE-31、FE-36、MIG-07）的共用規則：建置（Node）、後台 CSV 上傳（瀏覽器）、前台篩選都 import 這一份。
//
// 為什麼要一個「院所名單」型別，而不是每份名單各寫一頁：
// 舊站的院所名單（旅遊醫學門診、HIV 指定醫事機構、PrEP、類流感特別門診、外國人健檢指定醫院…）多半是一頁 HTML 表格或一份 PDF，
// 承辦人每次更新都要重排表格；民眾不能依縣市篩選，系統也讀不到。改成「一份名單＝一筆結構化內容」後：
//   - 承辦人上傳 CSV（Excel 另存就好），後台當場檢查縣市、電話、欄位，有錯直接指出第幾列；
//   - 前台自動有縣市與服務篩選、CSV 下載、列印／存 PDF；/v1/facilities/{slug}.json 給疾管家與地圖用；
//   - 名單和其他內容一樣有權責單位、審閱週期，過期會進待辦。
// 為什麼放在 src/client/：後台在瀏覽器裡檢查 CSV、建置在 Node 裡擋 PR，用同一份規則，「後台說通過、建置卻失敗」不會發生。

/** 名單種類（規格 FE-36 列的類別＋舊站現有名單）。新增種類只要加在這裡與 i18n，不用改程式 */
export const FACILITY_KINDS = {
  'travel-medicine': '旅遊醫學門診合約醫院',
  'hiv-designated': '愛滋病指定醫事機構',
  'sexual-health-friendly': '性健康友善門診',
  prep: '暴露愛滋病毒前預防性投藥（PrEP）服務醫療機構',
  pep: '暴露愛滋病毒後預防性投藥（PEP）服務醫療機構',
  'ili-clinic': '類流感特別門診',
  'isolation-hospital': '隔離與應變醫院',
  'medical-network': '傳染病防治醫療網',
  'flu-vaccine-contract': '公費流感疫苗合約院所',
  'antiviral-contract': '公費流感抗病毒藥劑合約院所',
  'ev-severe-hospital': '腸病毒重症責任醫院',
  'mdr-tb-hospital': '抗藥性結核病照護醫院',
  'foreigner-health-check': '外國人健檢指定醫院',
  other: '其他院所名單',
};

/** CSV 欄位（第一列欄名；中文或英文欄名都認）。services 用分號分隔多個服務代碼或服務名稱 */
export const FACILITY_COLUMNS = [
  { key: 'name', zh: '院所名稱', required: true, max: 80 },
  { key: 'county', zh: '縣市', required: true, max: 10 },
  { key: 'district', zh: '鄉鎮市區', max: 10 },
  { key: 'department', zh: '科別', max: 60 },
  { key: 'phone', zh: '電話', required: true, max: 60 },
  { key: 'address', zh: '地址', required: true, max: 120 },
  { key: 'services', zh: '服務', max: 200 },
  { key: 'nhiCode', zh: '院所代碼', max: 11 },
  { key: 'note', zh: '備註', max: 200 },
];
const COL_BY_HEADER = new Map(FACILITY_COLUMNS.flatMap((c) => [[c.key.toLowerCase(), c.key], [c.zh, c.key]]));
/** 一份名單最多幾列：全國性名單（例：流感疫苗合約院所）可達數千家，再大就該改成資料集 */
export const FACILITY_LIMITS = { rows: 6000, columns: 32, field: 2000 };

/** 電話：市話、0800、手機都可；允許分機 #123、多支用頓號。機關與醫院的電話本來就公開，不是個資 */
const PHONE_MAIN_RE = /^(?:\+886-?|0)[\d-]{7,14}$/;
/** 主號碼（分機與第二支號碼之前）去掉連字號後 8–11 碼；+886 開頭時 0 省略 */
function phoneOk(v) {
  const main = String(v).split(/\s*[#、,轉]/)[0].trim().replace(/[()\s]/g, '');
  const digits = main.replace(/^\+886-?/, '0').replace(/-/g, '');
  return PHONE_MAIN_RE.test(main) && /^0\d{7,10}$/.test(digits);
}
/** 健保院所代碼：10 碼英數，分院區再加 1 個英文字母（與疫苗地圖回報表單同一規則） */
const NHI_RE = /^[0-9A-Za-z]{10}[A-Za-z]?$/;

/**
 * RFC 4180 CSV → 二維陣列。UTF-8 BOM、CRLF／LF、雙引號（"" 跳脫）、引號內換行都支援；有列數／欄數／欄寬上限（第七十三輪稽核第 8 項的教訓）。
 * @param {string} text @param {{ rows?: number, columns?: number, field?: number }} [limits]
 * @returns {string[][]}
 */
export function csvRecords(text, limits = FACILITY_LIMITS) {
  const max = { ...FACILITY_LIMITS, ...limits };
  const fail = (what) => { throw new Error(`CSV 超過上限（${what}）：最多 ${max.rows} 列、每列 ${max.columns} 欄、每格 ${max.field} 字`); };
  const s = String(text ?? '').replace(/^﻿/, '');
  const out = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') { row.push(field); field = ''; if (row.length >= max.columns) fail('欄數太多'); }
    else if (c === '\r' || c === '\n') {
      row.push(field); field = '';
      if (row.some((x) => x.trim() !== '')) out.push(row);
      if (out.length > max.rows + 1) fail('列數太多');
      row = [];
      if (c === '\r' && s[i + 1] === '\n') i++;
    } else field += c;
    if (field.length > max.field) fail('單一欄位太長');
  }
  if (field !== '' || row.length) { row.push(field); if (row.some((x) => x.trim() !== '')) out.push(row); }
  if (out.length > max.rows + 1) fail('列數太多');
  return out;
}

/** 縣市名稱 → 主檔（臺／台、別名都認）。counties＝content/master/counties.json 的 counties */
export function countyOf(name, counties) {
  const n = String(name ?? '').trim().replace(/^台/, '臺');
  return counties.find((c) => c.name === n || c.code === n || (c.aliases ?? []).some((a) => a.replace(/^台/, '臺') === n)) ?? null;
}

/**
 * CSV 文字 → { rows, problems }。rows 是名單內容的 rows[]（county 正規化成主檔名稱、services 轉成代碼陣列）；
 * problems 是給承辦人看的訊息（含第幾列），有 problems 時後台不讓送審。
 * @param {string} text
 * @param {{ counties: {code:string,name:string,aliases?:string[]}[], services?: Record<string,string> }} ctx
 */
export function parseFacilityCsv(text, { counties, services = {} }) {
  const problems = [];
  let recs;
  try { recs = csvRecords(text); } catch (e) { return { rows: [], problems: [String(/** @type {any} */ (e).message)] }; }
  if (!recs.length) return { rows: [], problems: ['檔案是空的'] };
  const header = recs[0].map((h) => COL_BY_HEADER.get(h.trim().toLowerCase()) ?? COL_BY_HEADER.get(h.trim()) ?? null);
  for (const c of FACILITY_COLUMNS.filter((x) => x.required)) if (!header.includes(c.key)) problems.push(`缺少欄位「${c.zh}」（第一列要有欄名，中文「${c.zh}」或英文「${c.key}」都可以）`);
  if (problems.length) return { rows: [], problems };
  const svcByLabel = new Map(Object.entries(services).flatMap(([k, v]) => [[k, k], [v, k]]));
  const rows = recs.slice(1).map((r, idx) => {
    const line = idx + 2;
    /** @type {Record<string, any>} */
    const o = {};
    header.forEach((k, j) => { if (k) o[k] = String(r[j] ?? '').trim(); });
    const svc = String(o.services ?? '').split(/[;；]/).map((x) => x.trim()).filter(Boolean);
    o.services = svc.map((x) => svcByLabel.get(x) ?? x);
    for (const x of svc) if (!svcByLabel.has(x)) problems.push(`第 ${line} 列：服務「${x}」不在這份名單的服務清單裡（可用：${Object.values(services).join('、') || '無'}）`);
    const cty = countyOf(o.county, counties);
    if (o.county && !cty) problems.push(`第 ${line} 列：縣市「${o.county}」不是 22 縣市之一`);
    else if (cty) o.county = cty.name;
    for (const k of Object.keys(o)) if (o[k] === '' || (Array.isArray(o[k]) && !o[k].length)) delete o[k];
    for (const p of rowProblems(o)) problems.push(`第 ${line} 列：${p}`);
    return o;
  });
  if (!rows.length) problems.push('只有欄名，沒有任何院所');
  return { rows, problems };
}

/** 一列的檢查（CSV 上傳與建置共用；縣市由呼叫端另查主檔） */
export function rowProblems(o) {
  const out = [];
  for (const c of FACILITY_COLUMNS) {
    const v = o[c.key];
    if (c.required && (v == null || v === '')) out.push(`「${c.zh}」沒有填`);
    if (typeof v === 'string' && v.length > c.max) out.push(`「${c.zh}」超過 ${c.max} 字`);
  }
  if (o.phone && !phoneOk(o.phone)) out.push(`電話「${o.phone}」格式看不懂（例：02-2395-9825、02-2543-3535 #2131）`);
  if (o.nhiCode && !NHI_RE.test(String(o.nhiCode))) out.push(`院所代碼「${o.nhiCode}」應為 10 碼英數（分院區再加 1 個英文字母）`);
  return out;
}

/**
 * 整份名單的檢查（scripts/lib/validate.mjs 呼叫）。
 * @param {any} list @param {{ counties: any[] }} ctx @returns {string[]}
 */
export function facilityListProblems(list, { counties }) {
  const out = [];
  if (!FACILITY_KINDS[list.kind]) out.push(`kind「${list.kind}」不是已知的名單種類`);
  const svc = list.services ?? {};
  const seen = new Set();
  (list.rows ?? []).forEach((r, i) => {
    const at = `rows[${i}]（${r.name ?? '?'}）`;
    for (const p of rowProblems(r)) out.push(`${at}：${p}`);
    if (r.county && !counties.some((c) => c.name === r.county)) out.push(`${at}：縣市「${r.county}」必須是主檔名稱（例：臺北市）`);
    for (const s of r.services ?? []) if (!svc[s]) out.push(`${at}：服務代碼「${s}」沒有在 services 定義`);
    const key = `${r.name}|${r.address}`;
    if (seen.has(key)) out.push(`${at}：同名同地址重複`);
    seen.add(key);
  });
  return out;
}

const cell = (v) => {
  // 第七十三輪：文字以 = + - @ tab CR 開頭 ⇒ 前置單引號（CSV 公式注入，OWASP）
  const s = v == null ? '' : typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** 名單 → CSV（UTF-8 BOM，Excel 直接開）。欄名用中文；服務欄輸出服務名稱。與上傳格式相同：下載、改、再上傳就好 */
export function facilityCsv(list) {
  const svc = list.services ?? {};
  const lines = [FACILITY_COLUMNS.map((c) => cell(c.zh)).join(',')];
  for (const r of list.rows ?? []) lines.push(FACILITY_COLUMNS.map((c) => cell(c.key === 'services' ? (r.services ?? []).map((s) => svc[s] ?? s).join(';') : r[c.key])).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** 篩選（前台與 /v1 共用）：county 空白＝全部；services 為陣列時要「全部都有」 */
export function filterFacilities(rows, { county = '', services = [] } = {}) {
  return rows.filter((r) => (!county || r.county === county) && services.every((s) => (r.services ?? []).includes(s)));
}

/** 名單內出現的縣市，依主檔順序（篩選選單只列有院所的縣市） */
export function countiesIn(rows, counties) {
  const has = new Set(rows.map((r) => r.county));
  return counties.filter((c) => has.has(c.name));
}
