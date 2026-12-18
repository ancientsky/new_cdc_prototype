// 無障礙自動檢測（第二十四輪）：用 Playwright 開 Chromium，對 dist/ 的代表頁跑 axe-core。
/* global document, window, getComputedStyle */
// 用法：BASE_PATH='' node scripts/build.mjs && npm run a11y
//       或掃有子路徑的建置（CI 的做法，第五十六輪）：BASE_PATH=/repo/preview/pr-N DIST_DIR=… node scripts/build.mjs，
//       再以相同的 BASE_PATH、DIST_DIR 執行 npm run a11y（靜態伺服器把網址的 BASE_PATH 前綴去掉再對應到 DIST_DIR）。
// - 本腳本「不建置」，只讀 dist/（或 DIST_DIR）；沒有 dist 會明確報錯。
// - 每個樣板挑一頁代表，桌機 1280px 與手機 320px 各跑一次（320px 同時檢查橫向捲動，對應 WCAG 1.4.10 Reflow）。
// - serious／critical 違規 → exit 1；moderate／minor 只列警告（不擋合併），但數量會輸出：報告開頭、終端機最後一行，
//   以及 A11Y_JSON=路徑 的機器可讀摘要（第四十輪 #83：CI 的 PR 留言讀這份，讓「不擋但有警告」看得到，不會悄悄累積）。
// - 瀏覽器：CHROME_BIN 優先；其次本機 /opt/pw-browsers 內的 chromium；最後用 Playwright 內建（npx playwright install chromium）。
// - 結果同時輸出 Markdown 摘要：A11Y_REPORT=路徑 可另存檔；在 GitHub Actions 會自動附加到 job summary。
// - 第七十五輪：焦點遮蔽走查（WCAG 2.4.11，AA，WCAG 2.2 新增）。axe 之後每頁每視窗按 Tab 最多 80 下，取焦點元件在視窗內部分的 5×5 個點
//   用 elementFromPoint 打點：每一點都打到別的、而且位在 position:fixed／sticky 祖先底下的元素 ⇒「完全遮蔽」列為阻擋。
//   axe 不檢查這條；第七十五輪實測手機 tabbar 在 5 頁完全蓋住焦點，修法是 scroll-padding-bottom（docs/a11y.md 第 12 節）。
// - 第七十六輪：本站選做 AAA 的 2.4.12 焦點完全不遮蔽——「部分遮蔽」也改列阻擋（docs/a11y.md 第 13 節）；
//   另外從頁尾往回按 Shift+Tab 最多 40 下（往回走時被頂端黏性元件蓋住，是第七十五輪人工量到、往下走量不到的情況）。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.DIST_DIR ? path.resolve(process.env.DIST_DIR) : path.join(ROOT, 'dist');
// 靜態伺服器要認得 basePath：與建置時的 BASE_PATH 相同（CI 掃預覽建置時是 /repo/preview/pr-N；本機用 BASE_PATH='' 最單純）
const BASE = (process.env.BASE_PATH ?? process.env.A11Y_BASE_PATH ?? '').replace(/\/$/, '');

/** 代表頁：每種樣板一頁；dist 內不存在的路徑會被略過並列警告 */
export const PAGES = [
  '/', '/diseases/dengue/', '/diseases/', '/vaccines/', '/travel/', '/travel/map/', '/news/', '/faq/', '/ask/', '/procurement/', '/careers/', '/situation/', '/data/', '/pro/',
  '/ask/?q=%E7%99%BB%E9%9D%A9%E7%86%B1', // 第四十輪（#83）：答案卡渲染後的畫面（標題層級只有載入答案後才看得到，空的 /ask/ 掃不到）
  '/subscribe/', '/en/subscribe/', '/topics/antivenom/', '/topics/major-policies/', '/topics/foreign-health-management/', '/topics/nhcc/', '/apply/archives-application/online/', '/apply/vaccine-injury-compensation/online/', '/apply/vaccine-injury-compensation/status/', '/contact/survey/', // 第九十四輪：線上申請四頁
  // 第九十三輪：連結分組、快速跳到膠囊、收合分組
  '/admin/', '/admin/publish/', '/admin/review/', '/en/', '/vi/', // 第三十輪：複核區（線上審核區塊要有閘道才顯示，另在 tests/round30-gateway.test.mjs 的端到端跑 axe）
  '/documents/curriculum-dengue.2026-10-10/', // 第二十八輪：核心教材（長文件版面＋學習目標＋示範匯入警示）
  // 第二十八輪：全文搜尋——空狀態與「已有查詢結果」兩種畫面都要掃（結果清單是動態產生的）
  '/search/', '/search/?q=%E7%99%BB%E9%9D%A9%E7%86%B1&type=faq,news',
  // 第五十一輪：精選結果卡（英文版有該語言頁；印尼文版退回中文正本、帶 lang／hreflang 與「此語言無此頁」標記）
  '/en/search/?q=dengue', '/id/search/?q=demam%20berdarah',
  // 第六十二輪：互動與彩蛋（測驗與模擬是動態產生的按鈕；後台開關頁）
  '/play/', '/play/kids-quiz/', '/play/policy-sim-dengue/', '/play/on-this-day/', '/admin/interactives/',
  '/play/hiv-myths/', // 第六十四輪：一般民眾衛教測驗（quiz 種類，真的／假的兩選項）
  // 第八十三輪：疫苗地圖院所資訊有誤回報（表單＋?code= 預填後查院所的狀態列；英文版另掃一次，七語共用同一模板）
  '/vaccines/sites/report/?code=0102020011', '/en/vaccines/sites/report/',
  '/facilities/', '/facilities/travel-medicine/', '/facilities/travel-medicine/?county=%E8%87%BA%E5%8C%97%E5%B8%82&q=%E9%86%AB%E9%99%A2', '/admin/facilities/', // 第八十八輪：院所名單（篩選後的狀態另掃一次）、後台上傳頁
  '/reports/', '/reports/surveillance-express/', '/reports/ev-weekly/?d=2025-03-12', '/reports/vaccine-fund-travel/', '/admin/periodic-reports/', // 第八十九輪：定期報告（週格子、日期查詢結果）、公開揭露清單、後台加期
  '/foreign-workers/health-check/', '/foreign-workers/health-check/?cat=second-class&d=2025-11-20', '/vi/foreign-workers/health-check/?cat=skilled-abroad&d=2024-01-31', '/foreign-workers/health-check/?cat=skilled-domestic', // 第九十輪：外國人健檢日期查詢（空白、有結果、越南文、境內聘僱）
  '/admin/travel-levels/', // 第九十一輪：旅遊等級矩陣批次編輯（國家格子、等級 radio 群組、預覽）
  '/admin/help/', // 第一百零九輪（#262）：後台輔具操作說明
  '/admin/audit/', '/admin/due/', '/admin/login/', '/admin/newsletter/', // 第九十二輪：稽核查詢、審閱到期批次列、登入（同意規範對話框平常關著）；第一百零七輪：電子報名單
  '/developers/', '/transparency/', // 第九十八輪（#207）：寬表格的捲動容器要能用鍵盤聚焦（scrollable-region-focusable）；/developers/ 320 px 曾橫向溢出 5 px
  '/policy/privacy/', // 第九十九輪（#206 驗收回歸）：「本機儲存一覽」5 欄表格在 320 px 溢出 47 px；Markdown 表格一律包可捲動容器（markdown.mjs tableWrap）
  '/volunteer/', '/vi/volunteer/', '/admin/volunteers/', // 第一百一十二輪：母語志工校閱（任務清單是動態產生的；越南文頁的操作區標 lang="en"）、後台確認頁
  '/about/leadership/', // 第七十五輪：焦點走查在這頁量到手機 tabbar 完全蓋住「署長信箱」連結（docs/a11y.md 第 12 節）
];
/**
 * 第一百零九輪（ChatGPT Dot #255）：後台功能頁要「真的登入、真的進到任務畫面」才算掃過。
 * 原本這些網址在乾淨的瀏覽器裡一開就被前端轉到登入頁，axe 掃的其實是登入頁，報表卻記成功能頁已測。
 * 現在每一格（頁 × 視窗）各開一個獨立的瀏覽器 context，先寫入明確的示範角色工作階段（auth-rules.js 的 DEMO_ACCOUNTS，不用正式帳密、不含個資），
 * 載入後確認：最終網址就是要測的路徑（沒被轉回登入）、沒有出現「沒有權限」卡、任務的必要控制項看得到；任一不符 ⇒「未覆蓋」，列為阻擋。
 * 接著做一個代表動作（act）讓畫面進到有結果或錯誤的狀態，再跑 axe、雙向焦點走查與窄屏檢查。
 * deny：限角色的頁另用一個「不允許」的角色在桌機開一次，確認被擋（權限畫面出現、任務內容隱藏）；這一次只驗權限，不算覆蓋。
 * 正式 SSO 與實際輔具（讀屏、語音控制）流程不在這裡，報表另列「尚未測」。
 */
export const ADMIN_TASKS = {
  '/admin/': { as: 'demo-002', ready: '.adm-pagehead h1', task: '儀表板' },
  '/admin/publish/': { as: 'demo-001', ready: '#f-title', task: '上架新內容（填標題與內文，預覽更新）', act: 'publish' },
  '/admin/review/': { as: 'demo-002', ready: '#rv-h', task: '複核區（複核者）', deny: 'demo-001' },
  '/admin/interactives/': { as: 'demo-005', ready: '.adm-pagehead h1', task: '彩蛋與互動開關' },
  '/admin/facilities/': { as: 'demo-001', ready: '#fac-file', task: '院所名單（上傳有錯的 CSV，列出錯誤）', act: 'facilities' },
  '/admin/periodic-reports/': { as: 'demo-001', ready: '.adm-pagehead h1', task: '定期報告加期' },
  '/admin/travel-levels/': { as: 'demo-003', ready: '#tl-disease', task: '旅遊等級（選一國、選等級，出現預覽）', act: 'travel' },
  '/admin/audit/': { as: 'demo-006', ready: '#au-reset', task: '稽核查詢（近 30 天全部）', act: 'audit', deny: 'demo-001' },
  '/admin/due/': { as: 'demo-001', ready: '[data-group]', task: '審閱到期' },
  '/admin/newsletter/': { as: 'demo-004', ready: '#nl-lookup-form', task: '電子報（合成訂閱、查詢單一信箱，出現寬表）', act: 'newsletter', deny: 'demo-001' },
  '/admin/volunteers/': { as: 'demo-002', ready: '#vol-queue', task: '志工校閱（待確認清單、志工名冊）' }, // 第一百一十二輪
  '/admin/help/': { public: true, ready: '#hp-tasks', task: '後台輔具操作說明（不用登入）' },
};
/** 走查報表要分開列：登入頁、已確認進入的功能頁、還沒有自動化的部分 */
export const NOT_AUTOMATED = ['正式 SSO（OIDC）登入流程：原型只有示範登入', '實際螢幕報讀軟體（NVDA、VoiceOver）與語音控制走查（#104 追蹤）', '寫入閘道（npm run dev）才出現的狀態：送審、核准、線上審核區'];
const isAdminTask = (p) => Object.hasOwn(ADMIN_TASKS, p.split('?')[0]);

// 第四十八輪（#98）：新增「文字 200%／390」——390 px 寬、根字級放大到 200%（WCAG 1.4.4 放大文字＋1.4.10 Reflow 的實際合併情境）；
// 這個模式與 320 px 一樣要檢查橫向捲動，並列為阻擋項。
// 第八十八輪：A11Y_ONLY=子字串 只掃網址含該字串的頁（改一個模板時本機快速重跑；CI 不設，照樣全掃）
const PAGES_RUN = process.env.A11Y_ONLY ? PAGES.filter((p) => p.includes(process.env.A11Y_ONLY)) : PAGES;
export const VIEWPORTS = [{ name: '桌機 1280', width: 1280, height: 900 }, { name: '手機 320', width: 320, height: 700 }, { name: '文字 200%／390', width: 390, height: 700, fontScale: 200 }];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'];
const BLOCKING = new Set(['serious', 'critical']);

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function serve() {
  const server = http.createServer((req, res) => {
    let url = decodeURIComponent(req.url.split('?')[0]);
    if (BASE && url.startsWith(BASE)) url = url.slice(BASE.length) || '/';
    let file = path.join(DIST, url);
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { file = path.join(DIST, '404.html'); res.statusCode = 404; }
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end('not found'); }
    res.setHeader('Content-Type', types[path.extname(file)] ?? 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

function chromePath() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  try {
    const d = fs.readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().pop();
    const p = d && path.join(root, d, 'chrome-linux', 'chrome');
    if (p && fs.existsSync(p)) return p;
  } catch { /* 沒有就用 Playwright 內建 */ }
  return undefined;
}

export const FOCUS_TABS = 80;
export const FOCUS_BACK_TABS = 40;
/**
 * 焦點遮蔽走查（WCAG 2.4.11）：從頁首按 Tab，每一步量焦點元件被固定／黏性元件蓋住多少。
 * 邏輯取自第七十五輪評估腳本（/mnt/project-files/a11y/twcheck-2026-11-27.mjs 的 focusWalk），改成只在視窗內的部分取樣。
 * @returns {Promise<{ tabs: number, fully: string[], partly: string[] }>}
 */
export async function focusWalk(page, maxTabs = FOCUS_TABS, { back = false } = {}) {
  // 平滑捲動會讓「按下 Tab 當下」量到捲動途中的位置；走查時關掉（不影響前面 axe 的結果）
  // back：從頁尾往回（Shift+Tab）。先捲到底、把焦點放在 body 最後，第一次 Shift+Tab 就落在最後一個可聚焦元件
  await page.evaluate((b) => {
    document.documentElement.style.scrollBehavior = 'auto';
    /** @type {HTMLElement} */ (document.activeElement)?.blur?.();
    if (b) { const end = document.createElement('span'); end.tabIndex = -1; end.id = 'a11y-walk-end'; document.body.append(end); end.focus(); window.scrollTo(0, document.documentElement.scrollHeight); } else window.scrollTo(0, 0);
  }, back);
  const fully = [], partly = [];
  let tabs = 0;
  const seen = new Set();
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
    const r = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el === document.documentElement || el.id === 'a11y-walk-end') return { end: true };
      const rect = el.getBoundingClientRect();
      const vw = window.innerWidth, vh = window.innerHeight;
      const l = Math.max(0, rect.left), t = Math.max(0, rect.top), rr = Math.min(vw, rect.right), b = Math.min(vh, rect.bottom);
      if (rr - l < 1 || b - t < 1) return { skip: true };
      const fixedOf = (n) => { for (let f = n; f && f !== document.body && f !== document.documentElement; f = f.parentElement) { const p = getComputedStyle(f).position; if (p === 'fixed' || p === 'sticky') return f; } return null; };
      let covered = 0, total = 0, by = '';
      for (let xi = 0; xi < 5; xi++) for (let yi = 0; yi < 5; yi++) {
        const px = l + ((rr - l) * (xi + 0.5)) / 5, py = t + ((b - t) * (yi + 0.5)) / 5;
        total++;
        const hit = document.elementFromPoint(px, py);
        if (!hit || hit === el || el.contains(hit) || hit.contains(el)) continue;
        const f = fixedOf(hit);
        if (f && !f.contains(el)) { covered++; by = `${f.tagName.toLowerCase()}${f.className ? `.${String(f.className).split(' ')[0]}` : ''}`; }
      }
      const name = (el.getAttribute('aria-label') || el.textContent || el.id || '').replace(/\s+/g, ' ').trim().slice(0, 30);
      const id = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} "${name}"`;
      return { id, covered, total, by };
    });
    if (r.end) break;
    if (r.skip) continue;
    tabs++;
    if (seen.has(r.id) && !r.covered) continue;
    seen.add(r.id);
    if (r.covered === r.total) fully.push(`${r.id}（被 ${r.by} 蓋住）`);
    else if (r.covered) partly.push(`${r.id}（${r.covered}/${r.total} 點被 ${r.by} 蓋住）`);
  }
  return { tabs, fully: [...new Set(fully)], partly: [...new Set(partly)] };
}

/** 示範工作階段（與 common.js login() 寫入的格式相同）＋已同意使用規範；在頁面任何腳本執行前寫入 localStorage */
async function adminSession(sub) {
  const { DEMO_ACCOUNTS, makeSession, CONSENT_VERSION } = await import('../src/client/admin/auth-rules.js');
  const acct = DEMO_ACCOUNTS.find((a) => a.sub === sub);
  if (!acct) throw new Error(`ADMIN_TASKS 的示範帳號 ${sub} 不存在（src/client/admin/auth-rules.js DEMO_ACCOUNTS）`);
  const s = makeSession(acct, { method: 'sso-demo' });
  // 合成的電子報訂閱（只在這個瀏覽器 context 的 localStorage；不寄信、不是真信箱：example.org 是保留網域）
  const now = new Date().toISOString();
  const subs = { version: 1, inbox: [], subscriptions: [{ id: 'a11y-synthetic-0001', email: 'a11y.synthetic.subscriber@example.org', createdAt: now, updatedAt: now, consentAt: now, confirmedAt: now, manageToken: 'a11y', topics: ['news', 'documents', 'situation', 'travel-alerts'], frequency: 'weekly', lang: 'zh-TW', status: 'confirmed' }] };
  return { 'cdc.admin.session': s, 'cdc.admin.unit': s.unit, 'cdc.admin.consent': { [s.sub]: { version: CONSENT_VERSION, at: now } }, 'cdc.subscribe.mock.v1': subs };
}
/** 代表動作：讓畫面進到「有結果或錯誤」的狀態再掃 */
const ACTS = {
  async publish(page) {
    await page.fill('#f-title', '無障礙檢測用標題');
    await page.click('#f-wys');
    await page.keyboard.type('檢測用內文：發燒後三天內就醫。');
    await page.waitForTimeout(400);
  },
  async facilities(page) {
    await page.setInputFiles('#fac-file', { name: 'a11y-bad.csv', mimeType: 'text/csv', buffer: Buffer.from('名稱,縣市\n檢測院所,不存在的縣\n') });
    await page.waitForTimeout(500);
  },
  async travel(page) {
    await page.locator('#tl-grid input[type=checkbox]:not([disabled])').first().check();
    await page.waitForTimeout(300);
  },
  async audit(page) { await page.click('#au-reset'); await page.waitForTimeout(300); },
  async newsletter(page) {
    await page.fill('#nl-email', 'a11y.synthetic.subscriber@example.org');
    await page.click('#nl-lookup-form button[type=submit]');
    await page.waitForSelector('#nl-lookup-out table', { timeout: 5000 });
  },
};
/** 確認真的在任務畫面上：回傳問題描述（null＝通過） */
async function verifyTask(page, p, task) {
  const want = `${BASE}${p.split('?')[0]}`;
  const got = new URL(page.url()).pathname;
  if (got !== want) return `最終網址是 ${got}（預期 ${want}；可能被轉回登入頁）`;
  if (await page.evaluate(() => document.body.dataset.denied === '1')) return '出現「這一頁不在你的角色權限內」';
  const ok = await page.locator(task.ready).first().isVisible().catch(() => false);
  return ok ? null : `任務控制項 ${task.ready} 看不到`;
}

const exists = (p) => fs.existsSync(path.join(DIST, p.split('?')[0].replace(/^\//, ''), 'index.html'));
const short = (s, n = 140) => (s.length > n ? `${s.slice(0, n)}…` : s).replace(/\s+/g, ' ');

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error(`找不到 ${DIST}/index.html。請先建置：BASE_PATH='' node scripts/build.mjs（本腳本不會自己建置）`);
    process.exit(2);
  }
  const { chromium } = await import('playwright');
  const { AxeBuilder } = await import('@axe-core/playwright');
  const { server, port } = await serve();
  const origin = `http://127.0.0.1:${port}${BASE}`;
  const browser = await chromium.launch({ executablePath: chromePath(), args: ['--no-sandbox'] });
  const findings = []; // { page, vp, rule, impact, help, helpUrl, nodes:[{target, summary}] }
  const overflow = []; // { page, vp, scrollWidth, clientWidth }
  const skipped = [];
  // 第五十六輪：同站資源回 404（CSS、JS、索引、答案資料）＝掃到的畫面和民眾看到的不同（最常見是 BASE_PATH 與建置不一致）→ 列為阻擋。
  // /api/ 是動態端點（例如電子報頁探測 /api/health，靜態主機本來就沒有，頁面會退回模擬模式），不算靜態資源
  const missing = []; // { page, vp, url }
  // 第七十五輪：焦點遮蔽（2.4.11）——完全遮蔽是阻擋；第七十六輪（2.4.12，AAA 選做）部分遮蔽也是阻擋
  const focusFull = []; // { page, vp, el }
  const focusPart = []; // { page, vp, el }
  // 第一百零九輪（#255）：後台功能頁覆蓋
  const covered = []; // { page, vp, task, as }
  const uncovered = []; // { page, vp, why }
  const denyChecked = []; // { page, as, ok, why }
  let runs = 0;
  // 第九十七輪：平行掃描。每一格（視窗 × 頁面）彼此獨立（各開一個分頁；Playwright 對每個分頁都模擬「有焦點」，焦點走查互不干擾），
  // 以 A11Y_CONCURRENCY 個工作者從同一佇列取格子；結果先放進各格自己的位置，最後依原本「視窗 → 頁面」的順序攤平，報告順序與逐一掃描時相同。
  // 實測（第九十七輪）：逐一掃描時 CPU 只用到約三分之一，其餘是等 networkidle、等答案渲染、逐鍵 Tab 的來回；4 個工作者把等待重疊掉。
  const CONC = Math.max(1, Number(process.env.A11Y_CONCURRENCY) || Math.min(4, os.availableParallelism()));
  const cells = [];
  const contexts = [];
  try {
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      contexts.push(ctx);
      for (const p of PAGES_RUN) cells.push({ vp, p, ctx });
    }
    const results = new Array(cells.length);
    const scanCell = async ({ vp, p, ctx }) => {
      const out = { ran: 0, skipped: null, findings: [], overflow: [], missing: [], focusFull: [], focusPart: [], covered: [], uncovered: [] };
      // 全文搜尋的「有結果」畫面要 Pagefind 索引；用 PAGEFIND=off 建置的 dist（本機快速檢查）沒有索引，列為略過而不是逾時失敗。CI 的 dist 一定有索引。
      const noIndex = p.includes('/search/?q=') && !fs.existsSync(path.join(DIST, 'pagefind'));
      if (noIndex || !exists(p)) { out.skipped = p; return out; }
      // 後台功能頁：每格獨立 context（平行掃描時不互相改寫 localStorage 的角色或示範資料），先寫入示範角色
      const task = isAdminTask(p) ? ADMIN_TASKS[p.split('?')[0]] : null;
      let own = null;
      if (task && !task.public) {
        own = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
        const seed = await adminSession(task.as);
        await own.addInitScript((kv) => { for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, JSON.stringify(v)); }, seed);
      }
      const page = await (own ?? ctx).newPage();
      page.on('response', (r) => {
        const u = r.url();
        const rel = u.slice(`http://127.0.0.1:${port}`.length).split('?')[0];
        if (r.status() === 404 && u.startsWith(`http://127.0.0.1:${port}/`) && !rel.startsWith(`${BASE}/api/`)) out.missing.push({ page: p, vp: vp.name, url: u.slice(`http://127.0.0.1:${port}`.length) });
      });
      try {
        const resp = await page.goto(`${origin}${p}`, { waitUntil: 'networkidle' });
        // 第五十六輪：BASE_PATH 對不上時伺服器回 404.html，axe 會掃到錯誤頁卻顯示通過；主文件不是 2xx 就當整個檢測失敗
        if (!resp || resp.status() >= 400) throw new Error(`${p}：HTTP ${resp ? resp.status() : '無回應'}（BASE_PATH「${BASE}」與 DIST_DIR 的建置是否一致？）`);
        if (vp.fontScale) await page.evaluate((pct) => { document.documentElement.style.fontSize = `${pct}%`; }, vp.fontScale);
        if (p.includes('/ask/?q=')) await page.waitForSelector('#answer[aria-busy="false"]', { timeout: 15000 }); // 答案由前端引擎渲染，等到有內容才掃（逾時 ⇒ 失敗，比掃到空畫面誠實）
        if (p.includes('/search/?q=')) await page.waitForSelector('#search-results li', { timeout: 15000 }); // 全文搜尋：等 Pagefind 載入並畫出結果才掃（逾時 ⇒ 例外 ⇒ 整個檢測失敗，比掃到空畫面誠實）
        // 第九十七輪：後台頁沒登入時，前端會 location.replace 到登入頁。逐一掃描時這個轉址幾乎都在 networkidle 前做完；
        // 平行掃描讓 CPU 變忙，轉址可能晚到 axe 執行中（「Execution context was destroyed」）。遇到時等新頁面安定後重掃，最多 3 次。
        // 只在真的遇到轉址時才多等（等新頁面 load 再停 500 ms）；平常路徑與逐一掃描完全相同，不另加 networkidle 等待
        // （第一版每次都再等一次 networkidle，在 /diseases/ 逾時——有些頁面載入後還會陸續抓資料）。
        let res;
        await page.waitForTimeout(300);
        if (task) {
          const why = await verifyTask(page, p, task);
          if (why) { out.uncovered.push({ page: p, vp: vp.name, why }); return out; }
          if (task.act) await ACTS[task.act](page);
          out.covered.push({ page: p, vp: vp.name, task: task.task, as: task.as ?? '（不用登入）' });
        }
        for (let attempt = 1; ; attempt++) {
          try {
            res = await new AxeBuilder({ page }).withTags(TAGS).analyze();
            break;
          } catch (e) {
            if (attempt >= 3 || !/Execution context was destroyed|navigat/i.test(String(e?.message))) throw e;
            await page.waitForLoadState('load').catch(() => {});
            await page.waitForTimeout(500);
          }
        }
        out.ran = 1;
        for (const v of res.violations) {
          out.findings.push({ page: p, vp: vp.name, rule: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl, nodes: v.nodes.map((n) => ({ target: n.target.join(' '), html: short(n.html) })) });
        }
        const fw = await focusWalk(page);
        const bw = await focusWalk(page, FOCUS_BACK_TABS, { back: true });
        for (const el of new Set([...fw.fully, ...bw.fully])) out.focusFull.push({ page: p, vp: vp.name, el });
        for (const el of new Set([...fw.partly, ...bw.partly])) out.focusPart.push({ page: p, vp: vp.name, el });
        if (vp.width <= 390) {
          const w = await page.evaluate(/* eslint-disable-line no-undef -- 在瀏覽器裡執行 */() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
          if (w.s > w.c) out.overflow.push({ page: p, vp: vp.name, scrollWidth: w.s, clientWidth: w.c });
        }
      } finally { await page.close(); await own?.close(); }
      return out;
    };
    let next = 0;
    let failed = null;
    const worker = async () => {
      while (!failed && next < cells.length) {
        const i = next++;
        try { results[i] = await scanCell(cells[i]); } catch (e) { failed ??= new Error(`${cells[i].p}（${cells[i].vp.name}）：${e?.message ?? e}`, { cause: e }); }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONC, cells.length) }, worker));
    // 權限：限角色的頁用不允許的角色開一次（桌機），要看到「沒有權限」卡、任務內容隱藏；只驗權限，不算覆蓋
    for (const [p, t] of Object.entries(ADMIN_TASKS)) {
      if (!t.deny || !PAGES_RUN.includes(p) || !exists(p)) continue;
      const c = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      try {
        await c.addInitScript((kv) => { for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, JSON.stringify(v)); }, await adminSession(t.deny));
        const pg = await c.newPage();
        await pg.goto(`${origin}${p}`, { waitUntil: 'networkidle' });
        const r = await pg.evaluate(() => ({ denied: document.body.dataset.denied === '1', card: !!document.querySelector('#dn-h'), mainHidden: !!document.getElementById('main')?.hidden }));
        const ok = r.denied && r.card && r.mainHidden;
        denyChecked.push({ page: p, as: t.deny, ok, why: ok ? '' : JSON.stringify(r) });
      } finally { await c.close(); }
    }
    if (failed) throw failed; // 與逐一掃描相同：任一格例外 ⇒ 整個檢測失敗（exit 2）
    for (const r of results) {
      runs += r.ran;
      if (r.skipped && !skipped.includes(r.skipped)) skipped.push(r.skipped);
      findings.push(...r.findings); overflow.push(...r.overflow); missing.push(...r.missing); focusFull.push(...r.focusFull); focusPart.push(...r.focusPart);
      covered.push(...r.covered); uncovered.push(...r.uncovered);
    }
  } finally { for (const c of contexts) await c.close().catch(() => {}); await browser.close(); server.close(); }

  const blocking = findings.filter((f) => BLOCKING.has(f.impact));
  const denyFail = denyChecked.filter((d) => !d.ok);
  const nBlock = blocking.length + overflow.length + missing.length + focusFull.length + focusPart.length + uncovered.length + denyFail.length;
  const warn = findings.filter((f) => !BLOCKING.has(f.impact));
  const nWarn = warn.length;
  const md = [];
  md.push('## 無障礙檢測（axe-core）', '');
  md.push(`- 掃描：${runs} 次，${CONC} 個平行工作者（${PAGES_RUN.length - skipped.length} 頁 × ${VIEWPORTS.map((v) => v.name).join('、')}）；規則集：${TAGS.join(', ')}`);
  if (skipped.length) md.push(`- 略過（dist 內沒有）：${skipped.join('、')}`);
  md.push(`- 焦點遮蔽走查（WCAG 2.4.11 AA＋2.4.12 AAA 選做）：每頁每視窗 Tab 最多 ${FOCUS_TABS} 下、從頁尾 Shift+Tab 最多 ${FOCUS_BACK_TABS} 下；完全遮蔽 ${focusFull.length}、部分遮蔽 ${focusPart.length}（兩者都擋）`);
  // 第一百零九輪（#255）：分列登入、功能頁、尚未自動化——頁數不等於完整任務或正式檢測結果
  const loginRuns = PAGES_RUN.filter((p) => p.startsWith('/admin/login/')).length ? VIEWPORTS.length : 0;
  const taskPages = [...new Set(covered.map((c) => c.page))];
  md.push(`- 後台登入頁：未登入狀態掃 ${loginRuns} 次（${VIEWPORTS.length} 種視窗）`);
  md.push(`- 後台功能頁：確認已進入任務畫面 ${covered.length} 次（${taskPages.length} 頁）${uncovered.length ? `；**未覆蓋 ${uncovered.length} 次（阻擋）**` : ''}；權限拒絕驗證 ${denyChecked.length} 頁${denyFail.length ? `（**${denyFail.length} 頁沒擋住**）` : '（都擋住）'}`);
  md.push(`- 尚未自動化（不在本報表內）：${NOT_AUTOMATED.join('；')}`);
  md.push(`- 結果：**${nBlock} 項阻擋**（serious／critical${overflow.length ? '＋橫向捲動' : ''}${missing.length ? '＋同站資源 404' : ''}${focusFull.length ? '＋焦點被完全遮蔽' : ''}${focusPart.length ? '＋焦點部分遮蔽' : ''}）、${nWarn} 項警告（moderate／minor）`);
  // 警告依規則別統計（同一規則在不同頁、不同視窗各算一筆，與下方表格列數一致）
  const warningRules = {};
  for (const f of warn) warningRules[f.rule] = (warningRules[f.rule] ?? 0) + 1;
  if (nWarn) md.push(`- 警告不擋合併，但請排進待辦：${Object.entries(warningRules).map(([r, n]) => `${r}×${n}`).join('、')}`);
  md.push('');
  const table = (rows, title) => {
    if (!rows.length) return;
    md.push(`### ${title}`, '', '| 影響 | 規則 | 頁面 | 視窗 | 節點數 | 範例節點 |', '|---|---|---|---|---|---|');
    for (const f of rows) md.push(`| ${f.impact} | [${f.rule}](${f.helpUrl}) ${f.help} | \`${f.page}\` | ${f.vp} | ${f.nodes.length} | \`${f.nodes[0].target.replace(/\|/g, '\\|')}\` |`);
    md.push('');
  };
  table(blocking, '阻擋（serious／critical）');
  if (uncovered.length || denyFail.length) {
    md.push('### 阻擋：後台功能頁沒有真的進到任務畫面（或權限沒擋住）', '', '| 頁面 | 視窗 | 原因 |', '|---|---|---|');
    for (const u of uncovered) md.push(`| \`${u.page}\` | ${u.vp} | ${u.why.replace(/\|/g, '\\|')} |`);
    for (const d of denyFail) md.push(`| \`${d.page}\` | 桌機 1280（角色 ${d.as}，應被拒） | 沒有出現權限拒絕畫面：${d.why.replace(/\|/g, '\\|')} |`);
    md.push('');
  }
  if (taskPages.length) {
    md.push('### 後台功能頁覆蓋（已確認最終網址、任務控制項可見、沒有權限拒絕）', '', '| 頁面 | 任務與代表狀態 | 示範角色 | 視窗 |', '|---|---|---|---|');
    for (const p of taskPages) { const c = covered.filter((x) => x.page === p); md.push(`| \`${p}\` | ${c[0].task} | ${c[0].as} | ${c.map((x) => x.vp).join('、')} |`); }
    md.push('');
  }
  if (missing.length) {
    md.push('### 阻擋：同站資源 404（掃到的畫面不完整；先確認 BASE_PATH 與 DIST_DIR 的建置一致）', '', '| 頁面 | 視窗 | 404 的網址 |', '|---|---|---|');
    for (const m of missing.slice(0, 50)) md.push(`| \`${m.page}\` | ${m.vp} | \`${m.url}\` |`);
    if (missing.length > 50) md.push(`| … | | 另有 ${missing.length - 50} 筆 |`);
    md.push('');
  }
  if (overflow.length) {
    md.push('### 阻擋：橫向捲動（320 px／文字 200%＋390 px；WCAG 1.4.10）', '', '| 頁面 | 視窗 | scrollWidth | clientWidth |', '|---|---|---|---|');
    for (const o of overflow) md.push(`| \`${o.page}\` | ${o.vp} | ${o.scrollWidth} | ${o.clientWidth} |`);
    md.push('');
  }
  if (focusFull.length) {
    md.push('### 阻擋：2.4.11 焦點被固定元件完全遮蔽（先看 html 的 scroll-padding 是否涵蓋固定／黏性元件的高度）', '', '| 頁面 | 視窗 | 取得焦點的元件 |', '|---|---|---|');
    for (const f of focusFull) md.push(`| \`${f.page}\` | ${f.vp} | ${f.el.replace(/\|/g, '\\|')} |`);
    md.push('');
  }
  if (focusPart.length) {
    md.push('### 阻擋：2.4.12 焦點部分被固定元件遮蔽（AAA 選做；同樣先看 scroll-padding）', '', '| 頁面 | 視窗 | 取得焦點的元件 |', '|---|---|---|');
    for (const f of focusPart.slice(0, 50)) md.push(`| \`${f.page}\` | ${f.vp} | ${f.el.replace(/\|/g, '\\|')} |`);
    if (focusPart.length > 50) md.push(`| … | | 另有 ${focusPart.length - 50} 筆 |`);
    md.push('');
  }
  table(warn, '警告（moderate／minor，不擋合併）');
  if (!findings.length && !overflow.length && !missing.length && !focusFull.length && !focusPart.length && !uncovered.length && !denyFail.length) md.push('沒有任何違規。', '');
  const report = md.join('\n');
  console.log(report);
  for (const f of blocking) console.log(`\n[${f.impact}] ${f.rule} @ ${f.page} (${f.vp})\n` + f.nodes.slice(0, 4).map((n) => `  - ${n.target}\n    ${n.html}`).join('\n'));
  for (const f of focusFull) console.log(`\n[2.4.11 焦點被固定元件完全遮蔽] ${f.page} (${f.vp})\n  - ${f.el}`);
  for (const f of focusPart) console.log(`\n[2.4.12 焦點被固定元件部分遮蔽] ${f.page} (${f.vp})\n  - ${f.el}`);
  for (const u of uncovered) console.log(`\n[後台功能頁未覆蓋] ${u.page} (${u.vp})\n  - ${u.why}`);
  for (const d of denyFail) console.log(`\n[權限沒擋住] ${d.page}（角色 ${d.as}）\n  - ${d.why}`);
  console.log(`\n[a11y] 阻擋 ${nBlock}、警告 ${nWarn}（moderate／minor，不擋合併）${nWarn ? `：${Object.entries(warningRules).map(([r, n]) => `${r}×${n}`).join('、')}` : ''}`);
  if (process.env.A11Y_JSON) {
    const summary = { runs, blocking: nBlock, warnings: nWarn, warningRules, focusObscured: { fully: focusFull.length, partly: focusPart.length }, admin: { covered: covered.length, pages: taskPages.length, uncovered: uncovered.length, denyChecked: denyChecked.length, denyFailed: denyFail.length } };
    try { fs.writeFileSync(process.env.A11Y_JSON, `${JSON.stringify(summary)}\n`); } catch { /* 摘要寫不出去不影響結果 */ }
  }
  if (process.env.A11Y_REPORT) fs.writeFileSync(process.env.A11Y_REPORT, `${report}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) { try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`); } catch { /* 摘要寫不進去不影響結果 */ } }
  process.exit(nBlock ? 1 : 0);
}

// 直接執行才跑（第七十五輪：讓 focusWalk 可被其他腳本 import）
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(e); process.exit(2); });
