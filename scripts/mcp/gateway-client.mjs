// @ts-check
// 第七十七輪：MCP server 呼叫寫入閘道與公開 API 的小客戶端。
// 為什麼 MCP server 不直接讀寫 Git：閘道已經有身分、權限、版本檢查（baseHash）、車道、四眼原則與稽核；
// MCP 只是「讓 AI 代理人去用這些 API」的外殼，另開一條寫入路徑就得把這些規則再做一次（docs/mcp.md §2）。
//
// 身分（CDC_MCP_AUTH）：
//   dev:<示範帳號>   本機開發，帶 X-CDC-Dev-Session（與 /admin/login/ 選示範帳號相同；閘道只接受本機直連）
//   bearer           正式環境：帶 Authorization: Bearer $CDC_MCP_TOKEN（同事自己的 SSO token；閘道 oidc 模式驗章）
// 不論哪一種，閘道看到的都是「同事本人」；X-CDC-Agent 只會替這個人「加限制」，不會多給權限。
import { DEMO_ACCOUNTS, makeSession } from '../../src/client/admin/auth-rules.js';

export class GatewayCallError extends Error {
  /** @param {number} status @param {string} code @param {string} message @param {any} [body] */
  constructor(status, code, message, body) {
    super(message);
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

/**
 * @param {{ siteUrl: string, auth?: string, token?: string, agent?: string, fetchFn?: typeof fetch, now?: () => number }} opts
 *   siteUrl：網站根（含 basePath，例：http://127.0.0.1:4179/new_cdc_prototype）；閘道＝siteUrl + /api/gateway
 */
export function createGatewayClient({ siteUrl, auth = 'dev:demo-001', token, agent = 'mcp:cdc-site', fetchFn = fetch, now = () => Date.now() }) {
  const root = String(siteUrl).replace(/\/+$/, '');
  const origin = new URL(root).origin;
  let csrf = null;
  /** @type {any} */ let session = null;

  function identityHeaders() {
    if (auth === 'bearer') {
      if (!token) throw new GatewayCallError(401, 'no_token', '沒有設定 CDC_MCP_TOKEN（同事自己的登入 token）');
      return { authorization: `Bearer ${token}` };
    }
    const m = /^dev:(.+)$/.exec(auth);
    if (!m) throw new GatewayCallError(400, 'bad_auth', `CDC_MCP_AUTH 只能是 dev:<示範帳號> 或 bearer（收到：${auth}）`);
    const acct = DEMO_ACCOUNTS.find((a) => a.sub === m[1]);
    if (!acct) throw new GatewayCallError(400, 'bad_auth', `沒有這個示範帳號：${m[1]}`);
    // 每次呼叫都重簽工作階段（示範用；正式環境的 token 由 IdP 簽、會過期）
    return { 'x-cdc-dev-session': Buffer.from(JSON.stringify(makeSession(acct, { now: now() }))).toString('base64url') };
  }

  async function call(method, path, body) {
    const headers = { ...identityHeaders(), accept: 'application/json', ...(agent ? { 'x-cdc-agent': agent } : {}) };
    if (method === 'POST') {
      if (!csrf) await whoami();
      Object.assign(headers, { 'content-type': 'application/json', origin, 'x-csrf-token': csrf ?? '' });
    }
    const r = await fetchFn(`${root}/api/gateway${path}`, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const text = await r.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text.slice(0, 500) };
    }
    if (!r.ok && r.status !== 202) throw new GatewayCallError(r.status, json?.error ?? 'error', json?.message ?? `閘道回應 ${r.status}`, json);
    return { status: r.status, body: json };
  }

  async function whoami() {
    const r = await call('GET', '/session');
    csrf = r.body?.csrfToken ?? null;
    session = r.body?.user ?? null;
    return session;
  }

  /** 公開 API（/v1/*.json）：不帶身分，與外部開發者看到的一樣 */
  async function publicJson(path) {
    const r = await fetchFn(`${root}${path}`, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new GatewayCallError(r.status, 'public_api', `公開 API ${path} 回應 ${r.status}`);
    return r.json();
  }

  return {
    whoami,
    get: (path) => call('GET', path).then((r) => r.body),
    post: (path, body) => call('POST', path, body),
    publicJson,
    get session() {
      return session;
    },
    siteUrl: root,
    agent,
  };
}
