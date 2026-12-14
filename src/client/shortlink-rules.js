// 短網址 at.cdc.gov.tw（第七十八輪，docs/shortlinks.md、ARCHITECTURE §79）：建置、治理、匯入工具與後台共用的純函式。不碰 DOM、不讀檔。
//   - 碼的格式：TOKEN_RE（任何 6 碼英數，舊站匯入的碼照收）、NEW_TOKEN_RE（新碼只用 SAFE_ALPHABET，排除易混淆的 0 O o 1 l I）
//   - 檔名與 id：shortlinkIdOf()——大小寫敏感的碼換成「只有小寫」的 id（Windows／macOS 檔案系統不分大小寫，見下方說明）
//   - 產生新碼：generateToken()——避開既有碼、退役碼，也避開「只差大小寫」的碼
//   - 站外網址白名單：hostAllowed()（防開放轉址）
//   - 交換格式 CSV：parseShortlinkCsv()（舊碼匯入，欄位 token,url,startAt,endAt,deleted）
//   - 檢核：shortlinkProblems()——scripts/lib/validate.mjs 與後台表單用同一份，表單說「通過」，建置就一定通過
// 為什麼放在 src/client/：後台在瀏覽器裡要即時產生不衝突的碼並檢核，建置在 Node 裡要擋 PR；同一份程式兩邊 import，規則不會分叉
// （與 bulletin-rules.js、careers-rules.js 同一個做法）。

/** 短網址的網域（印在單張、海報、QR code 上的就是這個） */
export const SHORTLINK_HOST = 'at.cdc.gov.tw';
export const TOKEN_LENGTH = 6;
/**
 * 新碼的字元集：英文大小寫＋數字，排除 0 O o 1 l I（印刷品上、手機小字、口頭念給長輩聽時最容易認錯的六個字）。
 * 24 個大寫＋24 個小寫＋8 個數字＝56 個字元，6 碼約 308 億種組合，夠用很多年。
 */
export const SAFE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
/** 任何 6 碼英數：舊站匯入的碼（可能含 0 O 1 l 等字）照收，因為已經印出去了 */
export const TOKEN_RE = /^[A-Za-z0-9]{6}$/;
/** 新碼：只用 SAFE_ALPHABET */
export const NEW_TOKEN_RE = /^[A-HJ-NP-Za-km-np-z2-9]{6}$/;

/** 用途（purpose）：決定前台怎麼顯示、治理怎麼排優先度；legacy＝舊站匯入 */
export const PURPOSES = {
  print: '印刷品（衛教單張、海報）',
  qr: 'QR code（展板、貼紙）',
  slides: '簡報',
  social: '社群貼文',
  legacy: '舊站匯入',
  other: '其他',
};

/** 站外網址白名單的預設值（site.config.mjs 的 shortlinks.allowedHosts 可改）：只轉到政府網域，防開放轉址 */
export const DEFAULT_ALLOWED_HOSTS = ['cdc.gov.tw', '*.gov.tw'];

/** 短網址全文（https://at.cdc.gov.tw/Ab3xYz） */
export const shortUrlOf = (token, host = SHORTLINK_HOST) => `https://${host}/${token}`;
/** 顯示用（at.cdc.gov.tw/Ab3xYz，印刷品上也這樣寫，不寫 https://） */
export const shortLabelOf = (token, host = SHORTLINK_HOST) => `${host}/${token}`;

/**
 * 碼 → 內容 id（也是檔名 content/shortlinks/<id 去掉前綴>.json）。
 * 碼是大小寫敏感的（舊碼本來就大小寫混合，Ab3xYz 與 ab3xyz 是兩個不同的碼），但 Windows 與 macOS 的檔案系統不分大小寫：
 * 直接用碼當檔名，兩個只差大小寫的舊碼會在同事的電腦上變成同一個檔。所以 id＝小寫的碼＋「哪幾位是大寫」的位元遮罩（兩位十六進位），
 * 例：Ab3xYz → 第 0、4 位大寫 → 0b010001＝0x11 → shortlink.ab3xyz-11。一個碼只對應一個 id，反過來也是。
 * @param {string} token
 */
export function shortlinkIdOf(token) {
  const t = String(token ?? '');
  let mask = 0;
  for (let i = 0; i < t.length; i++) if (t[i] >= 'A' && t[i] <= 'Z') mask |= 1 << i;
  return `shortlink.${t.toLowerCase()}-${mask.toString(16).padStart(2, '0')}`;
}

/** 只差大小寫視為同一組（新碼要避開；舊碼之間允許，因為已經印出去了） */
export const caseKey = (token) => String(token ?? '').toLowerCase();

/**
 * 產生一個新碼：只用 SAFE_ALPHABET；不與 taken（既有碼＋退役碼）相同，也不與其中任何一個只差大小寫。
 * random(n) 回傳 n 個 0–255 的位元組（預設用 crypto.getRandomValues，瀏覽器與 Node 22 都有）；拒絕取樣避免模數偏差。
 * @param {Iterable<string>} taken
 * @param {{ random?: (n: number) => Uint8Array|number[], maxTries?: number }} [o]
 */
export function generateToken(taken = [], { random = defaultRandom, maxTries = 1000 } = {}) {
  const used = new Set([...taken].map(caseKey));
  const n = SAFE_ALPHABET.length; // 56
  const limit = 256 - (256 % n); // 224：落在 224–255 的位元組丟掉重抽
  for (let tries = 0; tries < maxTries; tries++) {
    let out = '';
    while (out.length < TOKEN_LENGTH) {
      for (const b of random(TOKEN_LENGTH * 2)) {
        if (b >= limit) continue;
        out += SAFE_ALPHABET[b % n];
        if (out.length === TOKEN_LENGTH) break;
      }
    }
    if (!used.has(caseKey(out))) return out;
  }
  throw new Error('產生短網址碼失敗：連續多次都與既有的碼衝突');
}
function defaultRandom(n) {
  const a = new Uint8Array(n);
  globalThis.crypto.getRandomValues(a);
  return a;
}

/**
 * 站外網址是否可以轉：https、沒有帳號密碼與非標準埠、網域符合白名單（'cdc.gov.tw'＝剛好這個網域；'*.gov.tw'＝任何子網域）。
 * 為什麼要白名單：短網址服務如果什麼網址都轉，就是「開放轉址」——詐騙訊息可以拿機關的短網址包裝釣魚網站。
 * @param {string} url
 * @param {string[]} [allowed]
 */
export function hostAllowed(url, allowed = DEFAULT_ALLOWED_HOSTS) {
  let u;
  try {
    u = new URL(String(url ?? ''));
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  return allowed.some((p) => {
    const pat = String(p).toLowerCase();
    if (pat.startsWith('*.')) return host.endsWith(pat.slice(1)) && host.length > pat.length - 1;
    return host === pat;
  });
}

/** 有效期限：到 expiresAt 當天（含）都有效，隔天起回 410 */
export const isExpired = (sl, today) => !!sl?.expiresAt && !!today && today > sl.expiresAt;

/**
 * 一筆短網址的格式問題（不含 JSON Schema 已檢查的部分）→ 訊息陣列。建置時任何一條都會讓建置失敗。
 * @param {any} sl
 */
export function shortlinkProblems(sl) {
  const out = [];
  const t = String(sl?.token ?? '');
  if (!TOKEN_RE.test(t)) out.push(`token「${t}」必須是 6 碼英文或數字`);
  else if (!sl.legacy && !NEW_TOKEN_RE.test(t))
    out.push(`token「${t}」含易混淆字元（0 O o 1 l I）：新碼只能用 ${SAFE_ALPHABET.length} 個安全字元；只有舊站匯入（有 legacy）的碼可以例外`);
  if (TOKEN_RE.test(t) && sl.id !== shortlinkIdOf(t))
    out.push(`id 必須是 ${shortlinkIdOf(t)}（由 token 推出；大小寫不同的碼才不會在 Windows／macOS 變成同一個檔）`);
  if (!sl?.target && !sl?.legacy) out.push('target（contentId 或 url）與 legacy 至少要有一個');
  if (sl?.target?.contentId && sl?.target?.url) out.push('target 只能填 contentId 或 url 其中一個');
  if (sl?.expiresAt && sl?.createdAt && sl.expiresAt < sl.createdAt) out.push(`expiresAt ${sl.expiresAt} 早於 createdAt ${sl.createdAt}`);
  if (sl?.purpose === 'legacy' && !sl?.legacy) out.push('purpose 為 legacy（舊站匯入）時必須有 legacy 欄位');
  return out;
}

/**
 * 整批碼的衝突（建置失敗）：同一個碼兩筆、新碼與既有碼只差大小寫、碼在退役清單、退役清單重複。
 * @param {any[]} items
 * @param {{ token: string }[]} retired
 * @returns {{ file?: string, id?: string, message: string }[]}
 */
export function tokenConflicts(items, retired = []) {
  const out = [];
  const byToken = new Map();
  const byCase = new Map();
  for (const sl of items) {
    const t = String(sl?.token ?? '');
    if (!t) continue;
    if (byToken.has(t)) out.push({ file: sl.__file, id: sl.id, message: `token ${t} 重複（${byToken.get(t).id} 已使用）` });
    else byToken.set(t, sl);
    const k = caseKey(t);
    const other = (byCase.get(k) ?? []).find((x) => x.token !== t);
    if (other && !(sl.legacy && other.legacy))
      out.push({
        file: sl.__file,
        id: sl.id,
        message: `token ${t} 與 ${other.token}（${other.id}）只差大小寫：新碼必須避開（印刷品與口頭轉述時分不出大小寫）；只有兩個都是舊站匯入的碼可以並存`,
      });
    byCase.set(k, [...(byCase.get(k) ?? []), sl]);
  }
  const retiredSet = new Map();
  for (const r of retired) {
    const t = String(r?.token ?? '');
    if (retiredSet.has(t)) out.push({ message: `退役清單 token ${t} 重複` });
    retiredSet.set(t, r);
  }
  for (const sl of items) {
    if (retiredSet.has(sl?.token))
      out.push({
        file: sl.__file,
        id: sl.id,
        message: `token ${sl.token} 在退役清單（${retiredSet.get(sl.token).retiredAt ?? ''}，${retiredSet.get(sl.token).reason ?? ''}）：退役的碼永不重用，請換一個碼`,
      });
  }
  return out;
}

/* ───────── 舊碼匯入的交換格式（CSV） ───────── */
/** 交換格式的欄位（docs/shortlinks.md 第 6 節）：token,url,startAt,endAt,deleted */
export const CSV_COLUMNS = ['token', 'url', 'startAt', 'endAt', 'deleted'];
export const CSV_LIMITS = { rows: 200000, field: 4000 };
/**
 * RFC 4180 CSV → 物件陣列（第一列為欄名；只保留 CSV_COLUMNS）。UTF-8 BOM、CRLF／LF、雙引號跳脫都支援；全空白列略過。
 * @param {string} text
 * @returns {Record<string, string>[]}
 */
export function parseShortlinkCsv(text, limits = CSV_LIMITS) {
  const s = String(text ?? '').replace(/^﻿/, '');
  const records = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else field += c;
    if (field.length > limits.field) throw new Error(`CSV 單一欄位超過 ${limits.field} 字`);
  }
  if (field !== '' || row.length) {
    row.push(field);
    records.push(row);
  }
  const rows = records.filter((r) => r.some((x) => x.trim() !== ''));
  if (rows.length - 1 > limits.rows) throw new Error(`CSV 超過 ${limits.rows} 列`);
  const head = (rows.shift() ?? []).map((h) => h.trim());
  const missing = CSV_COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) throw new Error(`CSV 缺少欄位：${missing.join('、')}（交換格式：${CSV_COLUMNS.join(',')}）`);
  return rows.map((r) => Object.fromEntries(CSV_COLUMNS.map((c) => [c, String(r[head.indexOf(c)] ?? '').trim()])));
}
/** deleted 欄位：1／true／yes／Y／是 ⇒ 已刪除 */
export const isDeletedFlag = (v) => /^(1|true|yes|y|是)$/i.test(String(v ?? '').trim());
