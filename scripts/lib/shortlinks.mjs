// 短網址 at.cdc.gov.tw（第七十八輪，docs/shortlinks.md、ARCHITECTURE §79）：建置時解析目標、產生治理待辦、輸出轉址對照與 QR code。
//
// 流程：load（site.shortlinks）→ validate（格式、重複、退役衝突：擋建置）→ applyGovernance → applyShortlinks（emit-api.mjs：
//   解析目標＋待辦，結果放 site.shortlinkState）→ emitApi 輸出 redirects/at/*、v1/shortlinks.json、qr/{token}.svg → 頁面顯示短網址與 QR。
//
// 為什麼存 contentId、建置時才換成網址：短網址印在單張上就收不回來，內容卻會搬家（改 slug、文件出新版、型別換目錄）。
// 存網址的話，每次搬家都要有人記得回來改短網址；存 contentId，建置時永遠換成「這筆內容現在的網址」，失效版自動跟到現行版。
//
// 本檔不 import emit-api.mjs（避免循環）：舊網址對照（legacy-map）由呼叫端以 lookup() 傳進來。
import QRCode from 'qrcode';
import { config, siteOrigin } from '../../site.config.mjs';
import { pathOf } from './governance.mjs';
import { isPublic, isScheduled, nowOf } from './lanes.mjs';
import { shortUrlOf, shortLabelOf, hostAllowed, isExpired, DEFAULT_ALLOWED_HOSTS, PURPOSES, SHORTLINK_HOST } from '../../src/client/shortlink-rules.js';

export const shortlinkHost = () => config.shortlinks?.host ?? SHORTLINK_HOST;
export const allowedHosts = () => config.shortlinks?.allowedHosts ?? DEFAULT_ALLOWED_HOSTS;
const absUrl = (p) => (/^https?:/.test(p) ? p : `${siteOrigin()}${p}`);
const isLegacyHost = (url) => {
  try {
    return new URL(url).host.toLowerCase() === new URL(config.legacyOrigin).host.toLowerCase();
  } catch {
    return false;
  }
};

/** 狀態：active 轉址中；scheduled 目標排程中（上線後自動生效）；broken 目標失效（回 410＋待辦）；expired 過期；inactive 非 published */
export const SHORTLINK_STATUS_LABELS = {
  active: '轉址中',
  scheduled: '目標排程中',
  broken: '目標失效（回 410）',
  expired: '已過期（回 410）',
  inactive: '未啟用（回 410）',
};
/** 待辦期限（日）：印刷品與 QR 已經在外面流通，越早修越好 */
export const SHORTLINK_FIX_DAYS = { print: 3, qr: 3, legacy: 14, default: 7 };

/**
 * 解析每一筆短網址的目標。
 * @param {any} site 治理後的 site（建議傳 fullSite：排程中的內容也要看得到，才分得出「排程中」與「不存在」）
 * @param {{ lookup?: (oldUrl: string) => ({ to: string, itemId?: string|null } | { gone: true } | null) }} [o]
 *   lookup：舊網址 → legacy-map 的新路徑（emit-api.mjs 用 serverRedirects＋goneEntries 組出來）
 */
export function resolveShortlinks(site, { lookup = () => null } = {}) {
  const full = site.fullSite ?? site;
  const now = nowOf(full);
  const today = full.today;
  const unitName = (id) => full.unitById?.get(id)?.name ?? id;
  const allowed = allowedHosts();
  const host = shortlinkHost();
  const items = [];
  for (const sl of full.shortlinks?.items ?? []) {
    const r = {
      id: sl.id,
      token: sl.token,
      title: sl.title,
      owner: sl.owner,
      ownerName: unitName(sl.owner),
      purpose: sl.purpose,
      purposeLabel: PURPOSES[sl.purpose] ?? sl.purpose,
      shortUrl: shortUrlOf(sl.token, host),
      shortLabel: shortLabelOf(sl.token, host),
      qrPath: `/qr/${sl.token}.svg`,
      createdAt: sl.createdAt ?? null,
      expiresAt: sl.expiresAt ?? null,
      legacy: !!sl.legacy,
      oldTarget: sl.legacy?.oldTarget ?? null,
      requestedContentId: sl.target?.contentId ?? null,
      requestedUrl: sl.target?.url ?? null,
      status: 'active',
      via: null,
      path: null,
      redirect: null,
      contentId: null,
      problem: null,
    };
    const fail = (kind, text, extra = {}) => Object.assign(r, { status: 'broken', path: null, redirect: null, problem: { kind, text }, ...extra });
    if (sl.status !== 'published') r.status = 'inactive';
    else if (isExpired(sl, today)) r.status = 'expired';
    else if (sl.target?.contentId) {
      const want = full.byId.get(sl.target.contentId);
      if (!want) fail('shortlink-broken', `指向的內容 ${sl.target.contentId} 不存在（可能已刪除或 id 打錯）`);
      else if (isScheduled(want, now)) Object.assign(r, { status: 'scheduled', contentId: want.id });
      else if (!isPublic(want, now, { archived: true })) fail('shortlink-broken', '指向的內容目前不是公開狀態（草稿或審核中）');
      else {
        // 失效版（superseded）不算失效：自動跟到現行版。現行版不存在或不公開才算壞。
        const cur = want.gov?.superseded ? full.byId.get(want.gov.currentId) : want;
        if (!cur || !isPublic(cur, now, { archived: true })) fail('shortlink-broken', `指向的內容 ${want.id} 已被取代，但找不到公開的現行版`);
        else {
          Object.assign(r, { via: cur === want ? 'content' : 'content-current', contentId: cur.id, path: pathOf(cur) });
          if (cur.status === 'archived')
            r.problem = { kind: 'shortlink-broken', text: `指向的內容「${cur.title}」已封存（下架）：短網址仍轉到封存頁，請改指向現行內容或把碼退役` };
        }
      }
    } else if (sl.target?.url) {
      if (hostAllowed(sl.target.url, allowed)) Object.assign(r, { via: 'url', redirect: sl.target.url });
      else fail('shortlink-broken', `站外網址的網域不在白名單（${allowed.join('、')}）：為了防止開放轉址，這個碼暫不轉址`);
    } else if (sl.legacy?.oldTarget) {
      const hit = lookup(sl.legacy.oldTarget);
      if (hit && 'gone' in hit) fail('shortlink-broken', '舊目標在移轉清單標為不移轉（410）：請改指向新站的相關內容，或把碼退役');
      else if (hit?.to) Object.assign(r, { via: 'legacy-map', path: hit.to, contentId: hit.itemId ?? null });
      else if (!isLegacyHost(sl.legacy.oldTarget) && hostAllowed(sl.legacy.oldTarget, allowed)) Object.assign(r, { via: 'url', redirect: sl.legacy.oldTarget });
      else if (isLegacyHost(sl.legacy.oldTarget)) {
        // 舊站唯讀保留期間（migration-playbook §5）先轉回舊網址，總比 410 好；同時開待辦請權責單位補對照或改指向新內容
        Object.assign(r, {
          via: 'legacy-fallback',
          redirect: sl.legacy.oldTarget,
          problem: {
            kind: 'shortlink-unmapped',
            text: `舊目標 ${sl.legacy.oldTarget} 在舊網址對照（legacy-map）找不到：暫時轉回舊站網址（舊站唯讀期間仍可開），請在移轉清單補對照，或在短網址填 target.contentId`,
          },
        });
      } else fail('shortlink-broken', `舊目標的網域不在白名單（${allowed.join('、')}）：為了防止開放轉址，這個碼暫不轉址`);
    }
    if (r.path && !r.redirect) r.redirect = absUrl(r.path);
    items.push(r);
  }
  items.sort((a, b) => (a.token < b.token ? -1 : a.token > b.token ? 1 : 0));
  const retired = [...(full.shortlinks?.retired?.tokens ?? [])].sort((a, b) => (a.token < b.token ? -1 : a.token > b.token ? 1 : 0));
  const active = items.filter((r) => r.status === 'active' && r.redirect);
  const byTarget = new Map();
  for (const r of active) if (r.contentId) byTarget.set(r.contentId, [...(byTarget.get(r.contentId) ?? []), r]);
  const counts = Object.fromEntries(Object.keys(SHORTLINK_STATUS_LABELS).map((k) => [k, items.filter((r) => r.status === k).length]));
  return { host, items, active, retired, byTarget, counts, problems: items.filter((r) => r.problem) };
}

/** 解析結果 → 治理待辦（addLateTodos 的格式）。不把非公開內容的 id／標題寫進待辦（v1/governance/todos.json 是公開檔，ARCHITECTURE §74） */
export function shortlinkTodos(state, site) {
  const today = site.today;
  const addDays = (iso, n) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  return state.problems.map((r) => ({
    id: `${r.problem.kind}:${r.token}`,
    kind: r.problem.kind,
    itemId: r.id,
    itemType: 'shortlink',
    itemTitle: r.title,
    owner: r.owner,
    dueAt: addDays(today, SHORTLINK_FIX_DAYS[r.purpose] ?? SHORTLINK_FIX_DAYS.default),
    severity: ['print', 'qr'].includes(r.purpose) ? 'high' : 'medium',
    href: '/admin/shortlinks/',
    token: r.token,
    text: `短網址 ${r.shortLabel}（${r.title}；${r.purposeLabel}）：${r.problem.text}`,
  }));
}

/** v1/shortlinks.json 的一列（公開：不含內部備註 note、不含失效或未啟用的碼） */
export function publicRow(r) {
  return {
    token: r.token,
    shortUrl: r.shortUrl,
    target: r.path ?? r.redirect,
    targetUrl: r.redirect,
    contentId: r.contentId,
    owner: r.owner,
    ownerName: r.ownerName,
    purpose: r.purpose,
    expiresAt: r.expiresAt,
    legacy: r.legacy,
    qr: absUrl(r.qrPath),
  };
}

/* ───────── 轉址對照（at 網域專用） ───────── */
const xmlEscape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** nginx 雙引號字串內的跳脫（網址本身不會有，但對照表不能因一筆怪資料整份失效） */
const nq = (s) =>
  String(s)
    .replace(/[\\"]/g, '\\$&')
    .replace(/[\r\n]/g, '');
const header = (state, site, c) => [
  `${c} ${state.host} 短網址對照（由 content/shortlinks/ 自動產生，請勿手改；docs/shortlinks.md）`,
  `${c} 產生日：${site.today}；轉址 ${state.active.length} 筆（302）、退役 ${state.retired.length} 筆（410）；其他所有碼也回 410`,
  `${c} 部署：Front Door 把 ${state.host} 路由到「只讀這份對照表的轉址原站」（不跑網站程式、不連資料庫）；本檔隨網站每次建置更新`,
  `${c} 為什麼 302 不是 301：短網址的目標會改（內容搬家、出新版），301 會被瀏覽器與代理永久快取，改了也回不來`,
  `${c} 大小寫敏感：${state.host}/Ab3xYz 與 /ab3xyz 是不同的碼（舊碼本來就大小寫混合）`,
  `${c} 410 的內文：同目錄的 gone.html（「這個短網址已失效」，帶到主站說明頁，有搜尋框與首頁連結）`,
];

/**
 * nginx：map 用「分大小寫的正規表示式」（~，不是 ~*）。nginx map 的一般字串比對不分大小寫，所以不能直接寫 "/Ab3xYz"。
 * 用法寫在檔頭；查詢字串（?utm_…）不影響比對（$uri 不含 query）。
 */
export function toAtNginxMap(state, site) {
  const lines = header(state, site, '#');
  lines.push(
    '# 用法（http 區塊）：map $uri $cdc_at { default "410"; include /etc/nginx/redirects/at/nginx.map; }',
    `# （server 區塊，server_name ${state.host}）：`,
    '#   error_page 410 /gone.html; location = /gone.html { internal; root /etc/nginx/redirects/at; }',
    '#   location / { if ($cdc_at = "410") { return 410; } return 302 $cdc_at; }',
  );
  for (const r of state.active) lines.push(`"~^/${r.token}/?$" "${nq(r.redirect)}";`);
  for (const t of state.retired) lines.push(`"~^/${t.token}/?$" "410"; # retired ${t.retiredAt} ${t.reason}`);
  return `${lines.join('\n')}\n`;
}

/** IIS URL Rewrite：rewriteMap（ignoreCase="false"，key＝{URL} 不含 query）＋ 410／302 兩條規則 */
export function toAtIisRewriteMap(state, site) {
  const head = header(state, site, '');
  const adds = [];
  for (const r of state.active) for (const k of [`/${r.token}`, `/${r.token}/`]) adds.push(`      <add key="${k}" value="${xmlEscape(r.redirect)}" />`);
  for (const t of state.retired)
    for (const k of [`/${t.token}`, `/${t.token}/`])
      adds.push(`      <add key="${k}" value="410" /> <!-- retired ${xmlEscape(t.retiredAt)} ${xmlEscape(t.reason)} -->`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<!--\n${head.map((l) => `  ${l.trim()}`).join('\n')}\n  用法：把 <rewrite> 內容併入轉址原站 web.config 的 <system.webServer>；410 內文用 <httpErrors> 指到 gone.html。\n  ignoreCase="false"：碼分大小寫，不能改成 true。\n-->`,
    '<rewrite>',
    '  <rewriteMaps>',
    '    <rewriteMap name="CdcShortlinks" defaultValue="410" ignoreCase="false">',
    ...adds,
    '    </rewriteMap>',
    '  </rewriteMaps>',
    '  <rules>',
    '    <rule name="CdcShortlinkGone" stopProcessing="true">',
    '      <match url=".*" />',
    '      <conditions><add input="{CdcShortlinks:{URL}}" pattern="^410$" /></conditions>',
    '      <action type="CustomResponse" statusCode="410" statusReason="Gone" statusDescription="這個短網址已失效" />',
    '    </rule>',
    '    <rule name="CdcShortlinkRedirect" stopProcessing="true">',
    '      <match url=".*" />',
    '      <conditions><add input="{CdcShortlinks:{URL}}" pattern="(.+)" /></conditions>',
    '      <action type="Redirect" url="{C:1}" redirectType="Found" appendQueryString="false" />',
    '    </rule>',
    '  </rules>',
    '</rewrite>',
    '',
  ].join('\n');
}

/** Netlify／Cloudflare Pages：`/Ab3xYz  目標  302`；退役與其他一律 410＋gone.html（託管平台是否分大小寫請先在測試站確認） */
export function toAtRedirectsFile(state, site) {
  const lines = header(state, site, '#');
  lines.push('# 託管平台的路徑比對規則各家不同（大小寫、尾斜線），只建議用於測試站；正式請用 nginx.map 或 web.config.rewritemap.xml');
  for (const r of state.active) lines.push(`/${r.token}  ${r.redirect}  302`);
  for (const t of state.retired) lines.push(`/${t.token}  /gone.html  410`);
  lines.push('/*  /gone.html  410');
  return `${lines.join('\n')}\n`;
}

/**
 * 轉址原站的 410 內文：獨立的小頁（轉址原站沒有網站的 CSS／JS），立即帶到主站的 /shortlink-gone/（有搜尋框與首頁連結）。
 * 爬蟲看到的是 410（從索引移除），人看到的是說明頁；meta refresh 0 秒不算「限時操作」（WCAG 2.2.1 例外），另附一般連結。
 */
export function goneHtml() {
  const page = absUrl('/shortlink-gone/');
  return `<!DOCTYPE html>
<html lang="zh-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=${xmlEscape(page)}">
<title>這個短網址已失效｜${xmlEscape(config.name)}</title>
</head>
<body>
<main>
<h1>這個短網址已失效</h1>
<p>這個短網址已停用或不存在。<a href="${xmlEscape(page)}" title="短網址失效說明頁（可搜尋）">前往說明頁搜尋相關內容</a>，或<a href="${xmlEscape(absUrl('/'))}" title="${xmlEscape(config.name)}首頁">回到${xmlEscape(config.name)}首頁</a>。</p>
</main>
</body>
</html>
`;
}

/* ───────── QR code ───────── */
/**
 * 短網址 → QR code SVG（建置時產生，不在瀏覽器算：QR 套件不進前端）。
 * 糾錯等級 Q（約 25%）：印刷品會折、會髒、會被貼紙蓋到一角；網址很短，Q 級仍是 29×29 的小版本，手機好掃。
 * 四格白邊（quiet zone）是規格要求，裁掉就不好掃。
 * @param {string} text
 */
export function qrSvg(text, { label = text } = {}) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'Q' });
  const n = qr.modules.size;
  const q = 4;
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n;) {
      if (!qr.modules.get(y, x)) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < n && qr.modules.get(y, x + w)) w++;
      d += `M${x + q} ${y + q}h${w}v1h-${w}z`;
      x += w;
    }
  }
  const size = n + q * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 8}" height="${size * 8}" shape-rendering="crispEdges" role="img" aria-label="QR code：${xmlEscape(label)}"><title>QR code：${xmlEscape(label)}</title><rect width="${size}" height="${size}" fill="#fff"/><path fill="#000" d="${d}"/></svg>\n`;
}
