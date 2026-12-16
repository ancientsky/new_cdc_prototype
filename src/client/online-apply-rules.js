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
/**
 * 救濟案號（第九十八輪 #196 改版；格式待急性傳染病組確認）：VICP-民國年3碼-亂數4碼-亂數4碼-檢查碼1碼，例 VICP-115-7K3M-9QX2-0。
 * 舊格式「VICP-年度-流水號5碼」可依序推算：攻擊者拿到一個案號就能列舉全部。亂數 8 碼用 Crockford Base32（不含 I L O U，
 * 避免與 1 0 混淆），約 1.1 兆種組合，由收件系統以密碼學亂數產生；最後 1 碼是檢查碼，打錯一碼在瀏覽器就擋下，不必送出、
 * 也不會算進失敗次數。docs/online-apply.md §7。
 */
export const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const VICP_CASE_RE = /^VICP-\d{3}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]$/;
/** 查詢密碼長度（申請時自設；docs/online-apply.md §7.2） */
export const SECRET_MIN = 8;
export const SECRET_MAX = 64;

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
  caseNo: '案號格式是 VICP-年度3碼-4碼-4碼-1碼（例：VICP-115-7K3M-9QX2-0），請照受理通知上的案號填寫',
  caseNoCheck: '案號有一碼打錯了（最後一碼檢查碼不符），請對照受理通知再輸入一次',
  secret: '請填申請時自己設定的查詢密碼',
  secretShort: '{label}至少 8 個字',
  secretWeak: '{label}太容易被猜到（例如全部同一個字、連續數字，或和電話號碼相同），請換一個',
  secretMismatch: '兩次輸入的查詢密碼不一樣',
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
      { name: 'tel', label: '聯絡電話', type: 'tel', required: true, max: 20, autocomplete: 'tel' },
      { name: 'email', label: '電子郵件', type: 'email', max: 100, autocomplete: 'email' },
      // 第九十八輪（#196）：進度查詢的第二道驗證改用申請人自設的查詢密碼（以前是電話末 4 碼，只有 1 萬種、家人朋友都知道）
      { name: 'secret', label: '查詢密碼', type: 'password', required: true, max: SECRET_MAX, autocomplete: 'new-password', hint: '之後查詢辦理進度時，要輸入案號和這組密碼。至少 8 個字，不要用電話或生日；忘記時請洽受理的衛生局。' },
      { name: 'secretConfirm', label: '再輸入一次查詢密碼', type: 'password', required: true, max: SECRET_MAX, autocomplete: 'new-password' },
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
  if (f.type === 'password') return secretProblem(s);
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
  // 救濟：查詢密碼不能和電話相同；兩次輸入要一致
  if (spec.id === 'vicp' && spec.steps[stepIndex]?.key === 'applicant') {
    if (!errs.secret && secretProblem(values.secret, { tel: values.tel })) errs.secret = 'secretWeak';
    if (!errs.secret && !errs.secretConfirm && values.secret !== values.secretConfirm) errs.secretConfirm = 'secretMismatch';
  }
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

/**
 * 送出內容（給收件系統）：只送規格裡有的欄位，去頭尾空白；checkbox 轉 boolean。
 * 查詢密碼：只送 secret（經 HTTPS，收件系統收到後立刻以 Argon2id／scrypt 等慢速雜湊保存，不存明文、不寫進信件或紀錄）；確認欄不送。
 */
export function payloadOf(spec, values) {
  const fields = /** @type {Record<string, any>} */ ({});
  for (const f of spec.steps.flatMap((s) => s.fields)) {
    if (f.name === 'secretConfirm') continue;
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
    if (f.type === 'checkbox' || f.type === 'password') continue; // 確認畫面不顯示密碼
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

/* ───────── 救濟：案號、查詢密碼、進度查詢（第九十八輪 #196；契約見 docs/online-apply.md §7） ───────── */

/** 使用者輸入的案號 → 標準寫法：去空白、轉大寫，亂數段裡容易看錯的 O→0、I／L→1（Crockford 的寬鬆讀法） */
export function normalizeCaseNo(s) {
  const t = String(s ?? '').replace(/\s+/g, '').toUpperCase();
  const m = /^(VICP-\d{3}-)(.*)$/.exec(t);
  return m ? m[1] + m[2].replace(/O/g, '0').replace(/[IL]/g, '1') : t;
}

/** 檢查碼：Luhn mod 32（Crockford 字母表），算在「年度3碼＋亂數8碼」上；任何單一字元打錯、相鄰兩字對調都會被抓到 */
export function vicpCheckChar(body) {
  const n = CROCKFORD.length;
  let factor = 2;
  let sum = 0;
  const chars = String(body).replace(/-/g, '');
  for (let i = chars.length - 1; i >= 0; i--) {
    const cp = CROCKFORD.indexOf(chars[i]);
    if (cp < 0) return '';
    let add = factor * cp;
    factor = factor === 2 ? 1 : 2;
    add = Math.floor(add / n) + (add % n);
    sum += add;
  }
  return CROCKFORD[(n - (sum % n)) % n];
}

/** 案號完整檢查（格式＋檢查碼） */
export function isValidCaseNo(s) {
  const c = normalizeCaseNo(s);
  if (!VICP_CASE_RE.test(c)) return false;
  return vicpCheckChar(c.slice(5, -2)) === c.slice(-1);
}

/**
 * 產生新案號（收件系統用；本原型的示範與測試也用）。randomBytes 必須是密碼學亂數（Node：crypto.randomBytes；瀏覽器：crypto.getRandomValues），
 * 每個位元組取低 5 位元對應 32 個字母（256 是 32 的倍數，分布均勻）。rocYear＝民國年。
 * @param {number} rocYear
 * @param {(n: number) => Uint8Array} randomBytes
 */
export function newVicpCaseNo(rocYear, randomBytes) {
  const b = randomBytes(8);
  const r = [...b.slice(0, 8)].map((x) => CROCKFORD[x & 31]).join('');
  const body = `${String(rocYear).padStart(3, '0')}-${r.slice(0, 4)}-${r.slice(4)}`;
  return `VICP-${body}-${vicpCheckChar(body)}`;
}

/** 查詢密碼的強度檢查 → null 或錯誤碼。只擋「明顯會被猜到」的，不要求大小寫符號（年長申請人也要記得住；長度與失敗鎖定才是主要防線） */
export function secretProblem(secret, { tel = '' } = {}) {
  const s = String(secret ?? '');
  if (!s) return 'required';
  if ([...s].length < SECRET_MIN) return 'secretShort';
  if ([...s].length > SECRET_MAX) return 'long';
  if (/^(.)\1+$/u.test(s)) return 'secretWeak';
  if (/^\d+$/.test(s) && ('01234567890123456789'.includes(s) || '98765432109876543210'.includes(s))) return 'secretWeak';
  const digits = String(tel).replace(/\D/g, '');
  if (digits.length >= SECRET_MIN && (digits.includes(s) || s.includes(digits))) return 'secretWeak';
  return null;
}

/** 進度查詢的輸入檢查：案號（格式＋檢查碼）＋查詢密碼（只檢查有沒有填；強度在申請時檢查） */
export function checkStatusQuery({ caseNo = '', secret = '' } = {}) {
  const errs = {};
  const c = normalizeCaseNo(caseNo);
  if (!VICP_CASE_RE.test(c)) errs.caseNo = 'caseNo';
  else if (!isValidCaseNo(c)) errs.caseNo = 'caseNoCheck';
  if (!String(secret)) errs.secret = 'secret';
  return errs;
}
export const statusMessage = (code) => MSG[code];

/**
 * 失敗鎖定與通知的門檻（契約的一部分；收件系統照這組數字實作，docs/online-apply.md §7.3）。
 *   同一案號連續失敗 caseFails 次 ⇒ 鎖 caseLockMs；24 小時內累計失敗 caseDayFails 次 ⇒ 鎖到 24 小時滿，並通知申請人與承辦。
 *   鎖定期間即使密碼正確也回 locked（否則鎖定擋不住慢速猜測）。鎖定以「送來的案號字串」為鍵、不論案號存不存在，
 *   所以「被鎖」不會透露案號存在。同一來源的速率限制在伺服器端（scripts/lib/vicp-status.mjs）。
 */
export const STATUS_LIMITS = { caseFails: 5, caseLockMs: 15 * 60_000, caseDayFails: 10, dayMs: 24 * 3_600_000, sourcePerMin: 10, sourcePerDay: 60 };

/** 結果只放「階段」：案號、目前階段、各階段完成日、受理衛生局。備註（可能含疾病、缺哪份診斷證明）不經查詢頁提供 */
export const publicStatus = (caseNo, c) => ({ ok: true, caseNo, stage: c.stage, dates: c.dates, bureau: c.bureau });

/**
 * 進度查詢的核心（純邏輯，瀏覽器示範與伺服器參考實作共用）。
 * find(caseNo) → 案件或 undefined；verify(案件或 null, secret) → boolean（伺服器用慢速雜湊比對；null 時也要算一次假雜湊）；onEvent({ type, caseNo, ... }) 給稽核與告警。
 * 回傳 lookup({ caseNo, secret, meta }) → （meta 原樣帶進 onEvent，伺服器用來標來源）{ ok:true, ... } | { ok:false } | { ok:false, error:'locked', retryAfter（秒） }
 * @param {{ find: (no: string) => any, verify: (c: any | null, secret: string) => boolean | Promise<boolean>, now?: () => number, limits?: typeof STATUS_LIMITS, onEvent?: (e: any) => void, maxKeys?: number }} o
 */
export function createStatusLookup({ find, verify, now = Date.now, limits = STATUS_LIMITS, onEvent = () => {}, maxKeys = 50_000 }) {
  /** @type {Map<string, { streak: number, fails: number[], lockedUntil: number }>} */
  const state = new Map();
  // 記憶體上限：先清「24 小時內沒失敗、也沒在鎖定中」的；仍太多才淘汰最早的（要灌爆它得先過每個來源的速率限制）
  const sweep = (t) => {
    for (const [k, v] of state) if (v.lockedUntil <= t && !v.fails.some((x) => t - x < limits.dayMs)) state.delete(k);
    while (state.size >= maxKeys) state.delete(/** @type {string} */ (state.keys().next().value));
  };
  return async function lookup({ caseNo = '', secret = '', meta = undefined } = {}) {
    const no = normalizeCaseNo(caseNo);
    if (!isValidCaseNo(no) || !secret) return { ok: false };
    const t = now();
    const st = state.get(no) ?? { streak: 0, fails: [], lockedUntil: 0 };
    st.fails = st.fails.filter((x) => t - x < limits.dayMs);
    if (st.lockedUntil > t) {
      onEvent({ type: 'locked-attempt', caseNo: no, meta });
      return { ok: false, error: 'locked', retryAfter: Math.ceil((st.lockedUntil - t) / 1000) };
    }
    const c = find(no);
    // 案號不存在也照樣呼叫 verify（伺服器端會拿假雜湊算一次），回應時間才不會透露案號存不存在
    const good = (await verify(c ?? null, String(secret))) && !!c;
    if (good) {
      state.delete(no);
      onEvent({ type: 'success', caseNo: no, meta });
      return publicStatus(no, c);
    }
    st.streak++;
    st.fails.push(t);
    let lock = 0;
    if (st.fails.length >= limits.caseDayFails) lock = st.fails[0] + limits.dayMs - t;
    else if (st.streak >= limits.caseFails) lock = limits.caseLockMs;
    if (lock > 0) {
      st.lockedUntil = t + lock;
      st.streak = 0;
      onEvent({ type: st.fails.length >= limits.caseDayFails ? 'lock-day' : 'lock', caseNo: no, exists: !!c, until: st.lockedUntil, meta });
    } else onEvent({ type: 'fail', caseNo: no, exists: !!c, meta });
    if (!state.has(no) && state.size >= maxKeys) sweep(t);
    state.set(no, st);
    return lock > 0 ? { ok: false, error: 'locked', retryAfter: Math.ceil(lock / 1000) } : { ok: false };
  };
}

/**
 * 原型示範案件（不是真的案件；正式版由收件系統回傳同樣形狀）。案號符合新格式與檢查碼；查詢密碼寫在示範橫幅上。
 * 形狀：{ stage（0–4，目前階段）, dates: [各階段完成日或 null], bureau, secret（示範用明文；正式系統只存雜湊） }。
 * 第九十八輪拿掉 note（以前會顯示「缺診斷證明」這類醫療相關備註）。
 */
export const DEMO_CASES = {
  'VICP-115-7K3M-9QX2-0': { secret: 'demo-taipei-1120', stage: 1, dates: ['2026-11-20', null, null, null, null], bureau: '臺北市政府衛生局' },
  'VICP-115-H4TB-2WZE-M': { secret: 'demo-kaohsiung-0803', stage: 3, dates: ['2026-08-03', '2026-08-28', '2026-09-10', null, null], bureau: '高雄市政府衛生局' },
  'VICP-114-R8NC-5JPA-C': { secret: 'demo-taichung-1002', stage: 4, dates: ['2025-10-02', '2025-10-30', '2025-11-12', '2026-03-18', '2026-04-01'], bureau: '臺中市政府衛生局' },
};

/** 示範查詢（瀏覽器內，有失敗鎖定；重新整理就重來——真正的鎖定在收件系統） */
export const demoLookup = createStatusLookup({ find: (no) => DEMO_CASES[no], verify: (c, s) => c?.secret === s });

/** 時間軸資料：每個階段 done｜current｜todo */
export function stageView(result) {
  return VICP_STAGES.map((s, i) => ({ ...s, state: i < result.stage || (i === result.stage && i === VICP_STAGES.length - 1 && result.dates?.[i]) ? 'done' : i === result.stage ? 'current' : 'todo', date: result.dates?.[i] ?? null }));
}
