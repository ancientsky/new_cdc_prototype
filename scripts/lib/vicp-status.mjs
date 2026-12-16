// @ts-check
// 預防接種受害救濟「進度查詢」的伺服器端參考實作（第九十八輪 #196；契約：docs/online-apply.md §7）。
//
// 本原型沒有後端：GitHub Pages 上的查詢頁用瀏覽器內的示範資料（online-apply-rules.js 的 demoLookup）。這個模組是給
// 實作收件系統的廠商／資訊室對照的「同樣的數字、同樣的回應形狀」，測試（tests/round98-sec-apply.test.mjs）逐條驗：
//   1. 案號不可推算（亂數＋檢查碼，newVicpCaseNo）；查詢密碼只存 scrypt 雜湊（hashSecret／verifySecret），比對用固定時間比較；
//   2. 同一案號連續失敗 5 次鎖 15 分鐘、24 小時內 10 次鎖到滿 24 小時並通知；鎖定期間密碼正確也不給查；
//      案號不存在也照樣計數、照樣鎖、照樣算一次雜湊——「被鎖」與回應時間都不透露案號是否存在；
//   3. 同一來源（IPv4 位址／IPv6 /64）每分鐘 10 次、每天 60 次，超過回 429＋Retry-After（共用 rate-limit.mjs）；
//   4. 稽核事件只記案號的雜湊前 16 碼與來源的雜湊，不記密碼、不記完整案號；鎖定、來源被擋、來源列舉多個案號時標 alert，
//      由收件系統接到告警管道（docs/abuse-protection.md §5）；
//   5. 回應只有階段（publicStatus），沒有備註。
// 正式環境的第一層仍是 WAF／CDN 與無障礙的機器人挑戰（docs/abuse-protection.md §4）；本模組是應用程式這一層。
import crypto from 'node:crypto';
import { createRateLimiter, normIp, rateKey } from './rate-limit.mjs';
import { createStatusLookup, STATUS_LIMITS } from '../../src/client/online-apply-rules.js';

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

/** 查詢密碼 → 'scrypt$N$r$p$salt$hash'（收件系統收到申請時立刻雜湊，明文不落地） */
export function hashSecret(secret, salt = crypto.randomBytes(16)) {
  const h = crypto.scryptSync(String(secret).normalize('NFC'), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${h.toString('base64')}`;
}

/** 固定時間比對；格式不對一律 false */
export function verifySecret(stored, secret) {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([^$]+)\$([^$]+)$/.exec(String(stored ?? ''));
  if (!m) return false;
  const want = Buffer.from(m[5], 'base64');
  const got = crypto.scryptSync(String(secret).normalize('NFC'), Buffer.from(m[4], 'base64'), want.length, { N: Number(m[1]), r: Number(m[2]), p: Number(m[3]) });
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

const DUMMY_HASH = hashSecret(crypto.randomBytes(16).toString('hex'));
const digest = (s, salt) => crypto.createHash('sha256').update(`${salt}:${s}`).digest('hex').slice(0, 16);

/**
 * @param {{ cases: Map<string, { secretHash: string, stage: number, dates: (string|null)[], bureau: string }>, now?: () => number,
 *   limits?: typeof STATUS_LIMITS, audit?: (e: Record<string, any>) => void, auditSalt?: string, enumerationAlertAt?: number }} o
 */
export function createVicpStatusService({ cases, now = Date.now, limits = STATUS_LIMITS, audit = () => {}, auditSalt = crypto.randomBytes(8).toString('hex'), enumerationAlertAt = 5 }) {
  const perMin = createRateLimiter({ windowMs: 60_000, max: limits.sourcePerMin, now });
  const perDay = createRateLimiter({ windowMs: limits.dayMs, max: limits.sourcePerDay, now });
  /** 每個來源今天失敗過的不同案號（列舉偵測） */
  /** @type {Map<string, Set<string>>} */
  const tried = new Map();
  let triedDay = -1;
  const emit = (src, e) => audit({ t: new Date(now()).toISOString(), src, ...e });
  const lookup = createStatusLookup({
    find: (no) => cases.get(no),
    verify: (c, secret) => verifySecret(c?.secretHash ?? DUMMY_HASH, secret),
    now,
    limits,
    onEvent: ({ type, caseNo, exists, meta: src }) => {
      const e = { type, case: digest(caseNo, auditSalt), exists: exists ?? true, alert: type === 'lock' || type === 'lock-day' };
      if (type === 'lock-day') e.notifyApplicant = !!exists; // 案號存在才通知申請人與承辦（「有人反覆嘗試查詢您的案件」）
      emit(src, e);
      if (type === 'fail' || type.startsWith('lock')) {
        const day = Math.floor(now() / limits.dayMs);
        if (day !== triedDay) { tried.clear(); triedDay = day; } // 每天重新計算
        const set = tried.get(src) ?? new Set();
        set.add(caseNo);
        if (!tried.has(src) && tried.size >= 10_000) tried.delete(/** @type {string} */ (tried.keys().next().value));
        tried.set(src, set);
        if (set.size === enumerationAlertAt) emit(src, { type: 'enumeration', distinctCases: set.size, alert: true });
      }
    },
  });

  /**
   * 一次 HTTP 請求。ip：已由可信代理判定的來源位址。回傳 { status, headers, body }。
   * @param {{ body: any, ip: string }} req
   */
  async function handle({ body, ip }) {
    const key = rateKey(normIp(ip));
    const src = digest(key, auditSalt);
    for (const lim of [perMin, perDay]) {
      const r = lim.hit(key);
      if (!r.ok) {
        if (r.denied === 1) emit(src, { type: 'source-limited', window: lim === perMin ? 'minute' : 'day', alert: true });
        return { status: 429, headers: { 'Retry-After': String(r.retryAfterSec), 'Cache-Control': 'no-store' }, body: { ok: false, error: 'rate', retryAfter: r.retryAfterSec } };
      }
    }
    const caseNo = typeof body?.caseNo === 'string' ? body.caseNo.slice(0, 40) : '';
    const secret = typeof body?.secret === 'string' ? body.secret.slice(0, 200) : '';
    const out = await lookup({ caseNo, secret, meta: src });
    return { status: 200, headers: { 'Cache-Control': 'no-store' }, body: out };
  }
  return { handle };
}
