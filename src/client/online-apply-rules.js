// 第九十四輪：線上申請（檔案應用申請、預防接種受害救濟線上申請與進度查詢、署長信箱滿意度問卷）的表單規格與檢查。
// 純函式、沒有 DOM：模板（online-apply.mjs）依規格畫表單，瀏覽器（online-apply.js）依同一份規格逐步檢查，測試也直接測這裡。
//
// 為什麼用「一份規格」：四張表單的欄位、必填、格式、錯誤訊息都在這裡，模板、前端檢查、送出內容、確認畫面不會各寫一套而對不上。
// 承辦單位要加減欄位，只改這個檔。
//
// 個資原則（docs/online-apply.md §3）：
//   - 不收身分證統一編號：檔案應用與救濟申請都要核對身分，但在受理窗口（臨櫃或收件系統）核對，網頁表單不需要先收。
//   - 不存瀏覽器：不寫 localStorage／sessionStorage；重新整理就清空（表單上方明講）。
//   - 自由填寫欄位擋身分證號與健保卡號樣式（PERSONAL_RE），避免申請人把不必要的個資打進去。

export const TEXT_MAX = 100;
export const NOTE_MAX = 1000;
export const ARCHIVE_ROWS_MAX = 10;

/** 身分證統一編號（含新式居留證）與 12 碼健保卡號樣式：出現在自由填寫欄位就擋下 */
export const PERSONAL_RE = /\b[A-Z][1289]\d{8}\b|\b\d{12}\b/i;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const TEL_RE = /^(0\d{1,2}-?\d{6,8}(#\d{1,6})?|09\d{2}-?\d{3}-?\d{3})$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** 救濟案號（示範格式，待急性傳染病組確認）：VICP-民國年 3 碼-流水號 5 碼 */
export const VICP_CASE_RE = /^VICP-\d{3}-\d{5}$/;

const MSG = {
  required: '請填寫{label}',
  choose: '請選擇{label}',
  email: '{label}格式不正確（例：name@example.com）',
  tel: '{label}格式不正確（例：02-23959825 或 0912-345-678）',
  date: '{label}請用 年-月-日 格式',
  future: '{label}不能晚於今天',
  long: '{label}最多 {max} 字',
  personal: '{label}裡請不要填身分證號或健保卡號，受理單位核對身分時會另外詢問',
  agree: '請勾選{label}',
  rows: '請至少填一筆要申請的檔案',
  caseNo: '案號格式是 VICP-年度3碼-流水號5碼（例：VICP-115-00012）',
  check: '請填申請時留的電話末 4 碼',
};
export const fillMsg = (code, f) => MSG[code].replace('{label}', f.label).replace('{max}', String(f.max ?? ''));

/* ───────── 四張表單的規格 ───────── */

/** @typedef {{ name: string, label: string, type: 'text'|'email'|'tel'|'date'|'select'|'radio'|'textarea'|'checkbox'|'rows', required?: boolean, options?: {value:string,label:string}[], hint?: string, max?: number, autocomplete?: string, past?: boolean, sub?: Field[] }} Field */
/** @typedef {{ key: string, title: string, intro?: string, fields: Field[] }} Step */

const PURPOSES = [
  { value: 'research', label: '學術研究' },
  { value: 'rights', label: '個人權益保障' },
  { value: 'history', label: '歷史考證、文史寫作' },
  { value: 'other', label: '其他' },
];
const METHODS = [
  { value: 'read', label: '閱覽、抄錄' },
  { value: 'copy', label: '複製（紙本或電子檔）' },
];

/** 檔案應用申請（依檔案法；收件：秘書室）。一筆申請可列多個檔案 */
export const ARCHIVES = {
  id: 'archives',
  formKey: 'archivesApply',
  form: 'archives-application',
  title: '檔案應用線上申請',
  steps: /** @type {Step[]} */ ([
    { key: 'items', title: '要申請的檔案', intro: '可先到「機關檔案目錄查詢網」查檔號；不知道檔號就寫檔案名稱或大概的年代與主題。', fields: [
      { name: 'items', label: '申請的檔案', type: 'rows', required: true, sub: [
        { name: 'title', label: '檔案名稱或主題', type: 'text', required: true, max: TEXT_MAX },
        { name: 'ref', label: '檔號（知道再填）', type: 'text', max: 40 },
      ] },
      { name: 'method', label: '應用方式', type: 'radio', required: true, options: METHODS },
      { name: 'purpose', label: '申請目的', type: 'radio', required: true, options: PURPOSES },
      { name: 'purposeNote', label: '目的說明', type: 'textarea', max: 300, hint: '選「其他」或要說明用途時填寫。' },
    ] },
    { key: 'applicant', title: '申請人', intro: '身分證明文件於取件或閱覽時核對，這裡不用填身分證號。', fields: [
      { name: 'name', label: '姓名', type: 'text', required: true, max: 40, autocomplete: 'name' },
      { name: 'role', label: '申請身分', type: 'radio', required: true, options: [{ value: 'self', label: '本人' }, { value: 'agent', label: '代理人（另附委託書）' }, { value: 'org', label: '法人、團體代表' }] },
      { name: 'email', label: '電子郵件', type: 'email', required: true, max: 100, autocomplete: 'email' },
      { name: 'tel', label: '聯絡電話', type: 'tel', required: true, max: 20, autocomplete: 'tel' },
    ] },
    { key: 'confirm', title: '確認送出', fields: [
      { name: 'agree', label: '我已閱讀上方的個資蒐集告知，並同意受理單位以此聯絡我', type: 'checkbox', required: true },
    ] },
  ]),
};

/** 預防接種受害救濟線上申請（收件：接種所在地衛生局；疾管署急性傳染病組彙辦）。流程依服務頁，待急性傳染病組確認 */
export const VICP = {
  id: 'vicp',
  formKey: 'vicpApply',
  form: 'vicp-application',
  title: '預防接種受害救濟線上申請',
  steps: /** @type {Step[]} */ ([
    { key: 'vaccination', title: '接種資料', intro: '依接種所在地，申請會送到該縣市衛生局，由衛生局協助補件並調閱紀錄。', fields: [
      { name: 'county', label: '接種所在縣市', type: 'select', required: true, options: [] },
      { name: 'vaccinatedAt', label: '接種日期', type: 'date', required: true, past: true },
      { name: 'vaccine', label: '疫苗名稱', type: 'text', required: true, max: TEXT_MAX, hint: '寫兒童健康手冊或接種證明上的名稱；不確定可寫「流感疫苗」等大類。' },
      { name: 'site', label: '接種單位', type: 'text', max: TEXT_MAX },
    ] },
    { key: 'injury', title: '不適與就醫', fields: [
      { name: 'onsetAt', label: '開始不適的日期', type: 'date', required: true, past: true },
      { name: 'hospital', label: '就醫院所', type: 'text', required: true, max: TEXT_MAX },
      { name: 'symptoms', label: '症狀與就醫經過', type: 'textarea', required: true, max: NOTE_MAX, hint: '依時間順序簡述即可，病歷與診斷證明之後交給衛生局。' },
    ] },
    { key: 'applicant', title: '申請人與聯絡方式', intro: '身分證明、關係證明與病歷由衛生局受理時核對，這裡不用上傳。', fields: [
      { name: 'relation', label: '申請人與受害人的關係', type: 'radio', required: true, options: [{ value: 'self', label: '本人' }, { value: 'guardian', label: '法定代理人' }, { value: 'heir', label: '法定繼承人' }] },
      { name: 'name', label: '申請人姓名', type: 'text', required: true, max: 40, autocomplete: 'name' },
      { name: 'tel', label: '聯絡電話', type: 'tel', required: true, max: 20, autocomplete: 'tel', hint: '電話末 4 碼也是之後查詢進度的驗證碼。' },
      { name: 'email', label: '電子郵件', type: 'email', max: 100, autocomplete: 'email' },
    ] },
    { key: 'confirm', title: '確認送出', fields: [
      { name: 'agree', label: '我已閱讀上方的個資蒐集告知，並了解救濟審議依醫學專業判斷關聯性', type: 'checkbox', required: true },
    ] },
  ]),
};

const RATING = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: ['非常不滿意', '不滿意', '普通', '滿意', '非常滿意'][n - 1] }));
/** 署長信箱滿意度問卷（收件：秘書室）。不收個資，只收案件編號（可空）與評分 */
export const SURVEY = {
  id: 'survey',
  formKey: 'mailboxSurvey',
  form: 'mailbox-survey',
  title: '署長信箱滿意度問卷',
  steps: /** @type {Step[]} */ ([
    { key: 'survey', title: '回覆滿意度', fields: [
      { name: 'caseNo', label: '案件編號（回覆信上有，可不填）', type: 'text', max: 30 },
      { name: 'speed', label: '回覆速度', type: 'radio', required: true, options: RATING },
      { name: 'clarity', label: '回覆內容清楚易懂', type: 'radio', required: true, options: RATING },
      { name: 'attitude', label: '承辦人員的態度', type: 'radio', required: true, options: RATING },
      { name: 'solved', label: '您的問題有解決嗎', type: 'radio', required: true, options: [{ value: 'yes', label: '有' }, { value: 'partly', label: '部分解決' }, { value: 'no', label: '沒有' }] },
      { name: 'comment', label: '想對我們說的話', type: 'textarea', max: 500 },
    ] },
  ]),
};

export const SPECS = { archives: ARCHIVES, vicp: VICP, survey: SURVEY };

/* ───────── 檢查 ───────── */

const len = (s) => [...String(s ?? '')].length;

/** 單一欄位 → 錯誤碼或 null */
export function checkField(f, v, { today = '' } = {}) {
  const s = typeof v === 'string' ? v.trim() : v;
  if (f.type === 'checkbox') return f.required && !s ? 'agree' : null;
  if (f.type === 'rows') {
    const rows = (Array.isArray(v) ? v : []).filter((r) => String(r?.title ?? '').trim() || String(r?.ref ?? '').trim());
    if (f.required && !rows.length) return 'rows';
    for (const r of rows) if (!String(r.title ?? '').trim() || len(r.title) > TEXT_MAX || len(r.ref) > 40 || PERSONAL_RE.test(`${r.title} ${r.ref}`)) return 'rows';
    return null;
  }
  if (!s) return f.required ? (['radio', 'select'].includes(f.type) ? 'choose' : 'required') : null;
  if (f.max && len(s) > f.max) return 'long';
  if (f.type === 'email' && !EMAIL_RE.test(s)) return 'email';
  if (f.type === 'tel' && !TEL_RE.test(s.replace(/\s/g, ''))) return 'tel';
  if (f.type === 'date') {
    if (!DATE_RE.test(s) || Number.isNaN(Date.parse(s))) return 'date';
    if (f.past && today && s > today) return 'future';
  }
  if (f.options?.length && !f.options.some((o) => o.value === s)) return 'choose';
  if ((f.type === 'text' || f.type === 'textarea') && PERSONAL_RE.test(s)) return 'personal';
  return null;
}

/** 一個步驟 → { 欄位名: 錯誤碼 } */
export function validateStep(spec, stepIndex, values, opt = {}) {
  const errs = {};
  for (const f of spec.steps[stepIndex]?.fields ?? []) {
    const code = checkField(f, values[f.name], opt);
    if (code) errs[f.name] = code;
  }
  // 檔案應用：選「其他」目的時，目的說明必填
  if (spec.id === 'archives' && spec.steps[stepIndex]?.key === 'items' && values.purpose === 'other' && !String(values.purposeNote ?? '').trim()) errs.purposeNote = 'required';
  return errs;
}

/** 全部步驟（送出前最後一次檢查；回傳第一個有錯的步驟） */
export function validateAll(spec, values, opt = {}) {
  for (let i = 0; i < spec.steps.length; i++) {
    const errs = validateStep(spec, i, values, opt);
    if (Object.keys(errs).length) return { step: i, errs };
  }
  return { step: -1, errs: {} };
}

/** 欄位定義查找（含 rows） */
export const fieldOf = (spec, name) => spec.steps.flatMap((s) => s.fields).find((f) => f.name === name);

/** 錯誤碼 → 給人看的訊息 */
export function messageOf(spec, name, code) {
  const f = fieldOf(spec, name) ?? { label: name };
  return fillMsg(code, f);
}

/** FormData 項目（[name, value][]）→ 值物件：items_title_3 這種列欄位組成陣列（依列號排序、略過全空列） */
export function valuesFrom(entries) {
  const out = /** @type {Record<string, any>} */ ({});
  const rows = new Map();
  for (const [k, v] of entries) {
    const m = /^(\w+?)_(\w+?)_(\d+)$/.exec(k);
    if (m) {
      const [, group, sub, n] = m;
      if (!rows.has(group)) rows.set(group, new Map());
      const g = rows.get(group);
      if (!g.has(Number(n))) g.set(Number(n), {});
      g.get(Number(n))[sub] = String(v);
      continue;
    }
    out[k] = typeof v === 'string' ? v : '';
  }
  for (const [group, g] of rows) out[group] = [...g.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r).filter((r) => Object.values(r).some((x) => String(x).trim()));
  return out;
}

/** 送出內容（給收件系統）：只送規格裡有的欄位，去頭尾空白；checkbox 轉 boolean */
export function payloadOf(spec, values) {
  const fields = /** @type {Record<string, any>} */ ({});
  for (const f of spec.steps.flatMap((s) => s.fields)) {
    const v = values[f.name];
    if (f.type === 'rows') fields[f.name] = (v ?? []).map((r) => Object.fromEntries((f.sub ?? []).map((s) => [s.name, String(r[s.name] ?? '').trim()])));
    else if (f.type === 'checkbox') fields[f.name] = !!v;
    else if (v != null && String(v).trim() !== '') fields[f.name] = String(v).trim();
  }
  return fields;
}

/** 確認畫面：[{ label, value }]（選項顯示文字，不顯示代碼） */
export function summaryRows(spec, values) {
  const out = [];
  for (const st of spec.steps) for (const f of st.fields) {
    if (f.type === 'checkbox') continue;
    const v = values[f.name];
    if (f.type === 'rows') { (v ?? []).forEach((r, i) => out.push({ label: `${f.label} ${i + 1}`, value: [r.title, r.ref ? `檔號 ${r.ref}` : ''].filter(Boolean).join('，') })); continue; }
    if (v == null || String(v).trim() === '') continue;
    const opt = f.options?.find((o) => o.value === v);
    out.push({ label: f.label, value: opt ? opt.label : String(v).trim() });
  }
  return out;
}

/* ───────── 救濟：衛生局與進度查詢 ───────── */

/** 接種所在縣市 → 收件衛生局（連江縣是衛生福利局） */
export const bureauOf = (county) => (!county ? '' : county === '連江縣' ? '連江縣衛生福利局' : `${county}政府衛生局`);

/** 進度階段（與服務頁 steps 一致：衛生局受理 → 初審 → 疾管署收案 → 審議小組 → 結果通知） */
export const VICP_STAGES = [
  { key: 'received', label: '衛生局受理' },
  { key: 'bureau', label: '衛生局初審、補件' },
  { key: 'cdc', label: '疾管署收案' },
  { key: 'review', label: '審議小組審議' },
  { key: 'result', label: '結果通知' },
];

/** 進度查詢的輸入檢查：案號＋電話末 4 碼 */
export function checkStatusQuery({ caseNo = '', check = '' } = {}) {
  const errs = {};
  if (!VICP_CASE_RE.test(String(caseNo).trim().toUpperCase())) errs.caseNo = 'caseNo';
  if (!/^\d{4}$/.test(String(check).trim())) errs.check = 'check';
  return errs;
}
export const statusMessage = (code) => MSG[code];

/**
 * 原型示範案件（不是真的案件；正式版由收件系統回傳同樣形狀）。
 * 形狀：{ caseNo, stage（0–4，目前階段）, dates: [各階段完成日或 null], bureau, note }
 */
export const DEMO_CASES = {
  'VICP-115-00012': { check: '1234', stage: 1, dates: ['2026-11-20', null, null, null, null], bureau: '臺北市政府衛生局', note: '衛生局已發補件通知（缺診斷證明），補齊後轉送疾管署。' },
  'VICP-115-00007': { check: '5678', stage: 3, dates: ['2026-08-03', '2026-08-28', '2026-09-10', null, null], bureau: '高雄市政府衛生局', note: '預定提 2027 年 1 月審議小組會議。' },
  'VICP-114-00153': { check: '2468', stage: 4, dates: ['2025-10-02', '2025-10-30', '2025-11-12', '2026-03-18', '2026-04-01'], bureau: '臺中市政府衛生局', note: '審議結果已以公文寄送申請人。' },
};

/** 示範查詢：找不到或驗證碼不符都回同一句（不透露案號是否存在） */
export function demoLookup({ caseNo = '', check = '' } = {}) {
  const c = DEMO_CASES[String(caseNo).trim().toUpperCase()];
  if (!c || c.check !== String(check).trim()) return { ok: false };
  return { ok: true, caseNo: String(caseNo).trim().toUpperCase(), stage: c.stage, dates: c.dates, bureau: c.bureau, note: c.note };
}

/** 時間軸資料：每個階段 done｜current｜todo */
export function stageView(result) {
  return VICP_STAGES.map((s, i) => ({ ...s, state: i < result.stage || (i === result.stage && i === VICP_STAGES.length - 1 && result.dates?.[i]) ? 'done' : i === result.stage ? 'current' : 'todo', date: result.dates?.[i] ?? null }));
}
