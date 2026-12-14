// 第七十八輪（2026-12-14）：短網址 at.cdc.gov.tw——碼的格式與產生、重複／退役／只差大小寫的衝突、contentId 解析與失效版跟到現行版、站外白名單、
// legacy 碼經 legacy-map 一跳到位、治理待辦、302／410 對照檔、QR code、v1/shortlinks.json、匯入工具報告、前台與後台頁面、車道（docs/shortlinks.md、ARCHITECTURE §79）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import { config, govern, memWriter, addItem, mk } from './helpers.mjs';
import { loadSite, ROOT } from '../scripts/lib/load.mjs';
import { validateSite } from '../scripts/lib/validate.mjs';
import { TODO_KIND_LABELS, pathOf } from '../scripts/lib/governance.mjs';
import { emitApi, shortlinkState, applyShortlinks, legacyLookup } from '../scripts/lib/emit-api.mjs';
import { resolveShortlinks, shortlinkTodos, toAtNginxMap, toAtIisRewriteMap, toAtRedirectsFile, qrSvg, goneHtml } from '../scripts/lib/shortlinks.mjs';
import { planImport, formatImportReport } from '../scripts/lib/import-shortlinks.mjs';
import { classifyFile } from '../scripts/lib/lanes.mjs';
import { matchRule } from '../scripts/lib/dist-profile.mjs';
import { ENDPOINTS } from '../scripts/lib/openapi.mjs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import {
  SAFE_ALPHABET,
  NEW_TOKEN_RE,
  TOKEN_RE,
  generateToken,
  shortlinkIdOf,
  hostAllowed,
  shortlinkProblems,
  tokenConflicts,
  parseShortlinkCsv,
  caseKey,
} from '../src/client/shortlink-rules.js';
import * as gonePage from '../src/templates/public/shortlink-gone.mjs';
import * as diseasePage from '../src/templates/public/disease.mjs';
import * as adminPage from '../src/templates/admin/shortlinks.mjs';
import { NAV } from '../src/templates/admin/_partials.mjs';

const str = (x) => String(x);
const render = (site, mod, pathStr, props = {}) => str(mod.render(makeCtx(site, 'zh-TW', { path: pathStr, alternates: ['zh-TW'] }), props));
const mkSl = (token, over = {}) => ({
  id: shortlinkIdOf(token),
  type: 'shortlink',
  token,
  title: `測試 ${token}`,
  owner: 'unit.acute-infectious',
  status: 'published',
  purpose: 'qr',
  createdAt: '2026-10-01',
  target: { contentId: 'disease.dengue' },
  __file: `test/${token}.json`,
  ...over,
});
/** 治理後的站台＋額外短網址；回傳解析結果（不快取，測試各自獨立） */
function withShortlinks(extra = [], mutate) {
  const site = govern('2026-10-01', (s) => {
    s.shortlinks.items.push(...extra);
    mutate?.(s);
  });
  return { site, st: shortlinkState(site) };
}
const byToken = (st, t) => st.items.find((r) => r.token === t);

test('碼的字元集：新碼排除 0 O o 1 l I（56 個字元）；舊碼任何 6 碼英數都收', () => {
  assert.equal(SAFE_ALPHABET.length, 56);
  for (const c of '0Oo1lI') assert.ok(!SAFE_ALPHABET.includes(c), c);
  assert.ok(NEW_TOKEN_RE.test('Dg7Kpw'));
  for (const bad of ['Dg7Kp0', 'DgOKpw', 'Dg1Kpw', 'Dglkpw', 'DgIKpw', 'Dgokpw', 'Dg7Kp', 'Dg7Kpw7', 'Dg7-pw']) assert.ok(!NEW_TOKEN_RE.test(bad), bad);
  assert.ok(TOKEN_RE.test('Av0Sn8') && !TOKEN_RE.test('Av0Sn') && !TOKEN_RE.test('Av0Sn8/'));
  // 舊站匯入的碼可以含易混淆字；新碼不行
  assert.deepEqual(shortlinkProblems(mkSl('Av0Sn8', { legacy: { oldTarget: 'https://www.cdc.gov.tw/x', importedAt: '2026-12-14' } })), []);
  assert.match(shortlinkProblems(mkSl('Av0Sn8')).join(), /易混淆/);
});

test('id 由碼推出：大小寫不同的碼 → 不同的全小寫 id（Windows／macOS 檔名不撞）；id 不符擋建置', () => {
  assert.equal(shortlinkIdOf('Ab3xYz'), 'shortlink.ab3xyz-11');
  assert.equal(shortlinkIdOf('ab3xyz'), 'shortlink.ab3xyz-00');
  assert.notEqual(shortlinkIdOf('Ab3xYz'), shortlinkIdOf('AB3XYZ'));
  for (const t of ['Ab3xYz', 'ab3xyz', 'AB3XYZ']) assert.match(shortlinkIdOf(t), /^shortlink\.[a-z0-9]{6}-[0-9a-f]{2}$/);
  assert.match(shortlinkProblems(mkSl('Dg7Kpw', { id: 'shortlink.dg7kpw-00' })).join(), /id 必須是 shortlink\.dg7kpw-09/);
});

test('generateToken：只用安全字元，避開既有碼、退役碼、只差大小寫的碼；拒絕取樣不偏', () => {
  for (let i = 0; i < 200; i++) assert.ok(NEW_TOKEN_RE.test(generateToken([])));
  // 注入的亂數：第一次產生 "AAAAAA"（與既有 aaaaaa 只差大小寫）⇒ 必須重抽
  let call = 0;
  const random = (n) => (call++ === 0 ? new Array(n).fill(0) : new Array(n).fill(1));
  const t = generateToken(['aaaaaa'], { random });
  assert.equal(t, 'BBBBBB');
  // 位元組 ≥ 224 一律丟掉（56×4＝224）
  let c2 = 0;
  const t2 = generateToken([], { random: (n) => (c2++ === 0 ? new Array(n).fill(250) : new Array(n).fill(55)) });
  assert.equal(t2, SAFE_ALPHABET[55].repeat(6));
  assert.throws(() => generateToken(['BBBBBB'], { random: () => new Array(12).fill(1), maxTries: 3 }), /衝突/);
});

test('站外白名單：https＋cdc.gov.tw／*.gov.tw；其他網域、http、帳號密碼、怪埠、假冒網域都不行', () => {
  const ok = ['https://www.cdc.gov.tw/x', 'https://cdc.gov.tw/', 'https://www.mohw.gov.tw/', 'https://a.b.gov.tw/path?q=1'];
  const bad = [
    'http://www.mohw.gov.tw/',
    'https://gov.tw/',
    'https://evilgov.tw/',
    'https://www.cdc.gov.tw.evil.com/',
    'https://user:pw@www.cdc.gov.tw/',
    'https://www.cdc.gov.tw:8443/',
    'javascript:alert(1)',
    'not a url',
    'https://example.com/',
  ];
  for (const u of ok) assert.ok(hostAllowed(u), u);
  for (const u of bad) assert.ok(!hostAllowed(u), u);
});

test('示範資料與退役清單通過建置檢查；五筆示範（疾病頁、印刷品、legacy 經 legacy-map、legacy 有 contentId、站外 gov.tw）', () => {
  const site = loadSite(config);
  assert.deepEqual(
    validateSite(site).filter((e) => e.includes('content/shortlinks/') || e.includes('[短網址]')),
    [],
  );
  const items = site.shortlinks.items;
  assert.ok(items.length >= 3 && items.length <= 5, `${items.length} 筆`);
  assert.ok(items.some((x) => x.target?.contentId === 'disease.dengue'));
  assert.ok(items.some((x) => x.target?.contentId === 'disease.tuberculosis' && x.purpose === 'print' && !x.expiresAt));
  assert.ok(items.some((x) => x.legacy && !x.target));
  assert.ok(items.some((x) => x.target?.url && /\.gov\.tw\//.test(x.target.url)));
  assert.ok(site.shortlinks.retired.tokens.length >= 1 && site.shortlinks.retired.tokens.length <= 2);
  for (const x of items) assert.equal(path.basename(x.__file), `${x.id.replace(/^shortlink\./, '')}.json`);
});

test('擋建置：重複碼、新碼只差大小寫、與退役碼衝突、格式錯誤、owner 不存在；兩個舊碼只差大小寫可以並存', () => {
  const errs = (extra, retired) => {
    const site = loadSite(config);
    site.today = '2026-10-01';
    site.shortlinks.items.push(...extra);
    if (retired) site.shortlinks.retired = { tokens: retired, __file: 'test/_retired.json' };
    return validateSite(site).filter((e) => e.startsWith('test/'));
  };
  assert.match(errs([mkSl('Dg7Kpw', { title: '重複' })]).join('\n'), /token Dg7Kpw 重複/);
  assert.match(errs([mkSl('dG7kPW')]).join('\n'), /只差大小寫/);
  assert.match(errs([mkSl('Zx9Lo0', { legacy: { oldTarget: 'https://www.cdc.gov.tw/x', importedAt: '2026-12-14' } })]).join('\n'), /在退役清單/);
  assert.match(errs([{ ...mkSl('Ab3xYz'), token: 'Ab3xY' }]).join('\n'), /pattern|6 碼/);
  assert.match(errs([mkSl('Ab3xYz', { owner: 'unit.nope' })]).join('\n'), /owner unit\.nope 不在 units/);
  assert.match(errs([mkSl('Ab3xYz', { target: { contentId: 'disease.dengue', url: 'https://www.cdc.gov.tw/' } })]).join('\n'), /oneOf|只能填/);
  assert.match(
    errs(
      [],
      [
        { token: 'Pq9Rs3', retiredAt: '2026-12-14', reason: 'withdrawn' },
        { token: 'Pq9Rs3', retiredAt: '2026-12-14', reason: 'withdrawn' },
      ],
    ).join('\n'),
    /退役清單 token Pq9Rs3 重複/,
  );
  const lg = (t) => mkSl(t, { purpose: 'legacy', target: undefined, legacy: { oldTarget: 'https://www.cdc.gov.tw/x', importedAt: '2026-12-14' } });
  assert.deepEqual(errs([lg('Hq0aZ1'), lg('hQ0Az1')]), []);
  assert.equal(tokenConflicts([mkSl('Abcdef'), mkSl('abcdef')]).length, 1);
  // 目標不存在、站外網址不在白名單：不擋建置（只開待辦）
  assert.deepEqual(errs([mkSl('Ab3xYz', { target: { contentId: 'disease.nope' } }), mkSl('Bc4yZa', { target: { url: 'https://phish.invalid/' } })]), []);
});

test('解析：contentId → 現行網址；失效版自動跟到現行版（不算失效、不開待辦）', () => {
  const { st } = withShortlinks([mkSl('Ab3xYz', { target: { contentId: 'doc.mmr-recommendation.2019-05-14' } })]);
  const dg = byToken(st, 'Dg7Kpw');
  assert.equal(dg.status, 'active');
  assert.equal(dg.path, '/diseases/dengue/');
  assert.equal(dg.redirect, `${config.siteUrl}${config.basePath}/diseases/dengue/`);
  const mmr = byToken(st, 'Ab3xYz');
  assert.equal(mmr.status, 'active');
  assert.equal(mmr.via, 'content-current');
  assert.equal(mmr.contentId, 'doc.mmr-recommendation.2025-04-16');
  assert.equal(mmr.problem, null);
  assert.ok(st.byTarget.get('doc.mmr-recommendation.2025-04-16').some((r) => r.token === 'Ab3xYz'));
});

test('解析：目標不存在／非公開 ⇒ 410＋待辦（不洩漏非公開內容的 id）；排程中 ⇒ 不開待辦；過期、非 published ⇒ 410', () => {
  const draft = mk({ type: 'faq', id: 'faq.test-draft-secret', status: 'draft' });
  const sched = mk({ type: 'faq', id: 'faq.test-scheduled', publishAt: '2099-01-01T00:00:00+08:00' });
  const { site, st } = withShortlinks(
    [
      mkSl('Ab3xYz', { target: { contentId: 'disease.nope' } }),
      mkSl('Bc4yZa', { target: { contentId: draft.id }, purpose: 'print' }),
      mkSl('Cd5zAb', { target: { contentId: sched.id } }),
      mkSl('De6aBc', { expiresAt: '2026-09-30' }),
      mkSl('Ef7bCd', { status: 'draft' }),
    ],
    (s) => {
      addItem(s, draft);
      addItem(s, sched);
    },
  );
  assert.equal(byToken(st, 'Ab3xYz').status, 'broken');
  assert.equal(byToken(st, 'Bc4yZa').status, 'broken');
  assert.equal(byToken(st, 'Cd5zAb').status, 'scheduled');
  assert.equal(byToken(st, 'De6aBc').status, 'expired');
  assert.equal(byToken(st, 'Ef7bCd').status, 'inactive');
  for (const t of ['Ab3xYz', 'Bc4yZa', 'Cd5zAb', 'De6aBc', 'Ef7bCd']) assert.ok(!st.active.some((r) => r.token === t), t);
  const todos = shortlinkTodos(st, site);
  assert.deepEqual(todos.map((t) => t.token).sort(), ['Ab3xYz', 'Bc4yZa']);
  const tb = todos.find((t) => t.token === 'Bc4yZa');
  assert.equal(tb.kind, 'shortlink-broken');
  assert.equal(tb.severity, 'high'); // 印刷品
  assert.ok(!tb.text.includes('test-draft-secret'), tb.text);
  assert.ok(TODO_KIND_LABELS['shortlink-broken'] && TODO_KIND_LABELS['shortlink-unmapped']);
  // 待辦併進治理待辦（不擋建置），v1/governance/todos.json 看得到
  applyShortlinks(site);
  assert.ok(site.gov.todos.some((t) => t.id === 'shortlink-broken:Ab3xYz' && t.owner === 'unit.acute-infectious'));
});

test('解析：站外網址白名單（防開放轉址）；legacy 碼經 legacy-map 一跳到位、對不到先轉回舊站並開待辦、移轉清單不移轉 ⇒ 410', () => {
  const lg = (t, oldTarget) => mkSl(t, { purpose: 'legacy', target: undefined, legacy: { oldTarget, importedAt: '2026-12-14' } });
  const { site, st } = withShortlinks([
    mkSl('Ab3xYz', { target: { url: 'https://phish.invalid/login' } }),
    lg('Bc4yZa', 'https://www.cdc.gov.tw/Category/Page/NotInTheMap00000000'),
    lg('Cd5zAb', 'https://phish.invalid/'),
    lg('De6aBc', 'https://www.mohw.gov.tw/'),
  ]);
  assert.equal(byToken(st, 'Nh3Wfc').redirect, 'https://www.mohw.gov.tw/');
  assert.equal(byToken(st, 'Ab3xYz').status, 'broken');
  assert.equal(byToken(st, 'Cd5zAb').status, 'broken');
  assert.equal(byToken(st, 'De6aBc').redirect, 'https://www.mohw.gov.tw/');
  // 示範的 legacy 碼：沒有 contentId，用 legacy-map 直接換成新路徑（不是舊網址）
  const av = byToken(st, 'Av0Sn8');
  assert.equal(av.via, 'legacy-map');
  assert.equal(av.path, '/travel/');
  assert.ok(!/www\.cdc\.gov\.tw/.test(av.redirect));
  const un = byToken(st, 'Bc4yZa');
  assert.equal(un.via, 'legacy-fallback');
  assert.equal(un.redirect, 'https://www.cdc.gov.tw/Category/Page/NotInTheMap00000000');
  assert.equal(un.problem.kind, 'shortlink-unmapped');
  // legacy-map 的 lookup 與伺服器對照檔同一份規則（不分大小寫）
  const look = legacyLookup(site);
  assert.equal(look('https://www.cdc.gov.tw/category/list/3gjwz0etfmdgzis7h0jucg').to, '/travel/');
  assert.equal(look('https://www.mohw.gov.tw/'), null);
  // 移轉清單標 dropped（gone）⇒ 失效
  const goneSt = resolveShortlinks(site, { lookup: () => ({ gone: true }) });
  assert.equal(byToken(goneSt, 'Av0Sn8').status, 'broken');
});

test('對照檔：at 專用、302、分大小寫（nginx 用 ~ 正規表示式、IIS ignoreCase=false）、退役與未知碼 410、檔頭寫 Front Door 與用法', () => {
  const { site, st } = withShortlinks();
  const nginx = toAtNginxMap(st, site);
  assert.match(nginx, /Front Door/);
  assert.match(nginx, /return 302 \$cdc_at/);
  assert.match(nginx, /default "410"/);
  assert.match(nginx, /"~\^\/Dg7Kpw\/\?\$" "https:\/\/[^"]+\/diseases\/dengue\/";/);
  assert.ok(!nginx.includes('~*'), 'nginx 不可用不分大小寫的 ~*');
  assert.match(nginx, /"~\^\/Zx9Lo0\/\?\$" "410";/);
  const iis = toAtIisRewriteMap(st, site);
  assert.match(iis, /ignoreCase="false"/);
  assert.match(iis, /defaultValue="410"/);
  assert.match(iis, /redirectType="Found"/);
  assert.ok(!iis.includes('Permanent'));
  assert.match(iis, /<add key="\/Tb4hRx" value="https:\/\/[^"]+\/diseases\/tuberculosis\/" \/>/);
  const nf = toAtRedirectsFile(st, site);
  assert.match(nf, /^\/Dg7Kpw {2}\S+ {2}302$/m);
  assert.match(nf, /^\/Pw5Rtq {2}\/gone\.html {2}410$/m);
  assert.match(nf, /^\/\* {2}\/gone\.html {2}410$/m);
  const gone = goneHtml();
  assert.match(gone, /這個短網址已失效/);
  assert.match(gone, /\/shortlink-gone\//);
  assert.match(gone, /<html lang="zh-TW">/);
});

test('emitApi：redirects/at/*、gone.html、每個轉址中的碼一個 QR SVG（內容＝https://at.cdc.gov.tw/{碼}）、v1/shortlinks.json（不含內部備註）、openapi 與端點清單', () => {
  const site = govern('2026-10-01');
  site.searchIndex = { public: [], pro: [] };
  site.evalReport = { total: 1, passed: 1, byCategory: { version: { total: 1, passed: 1 } } };
  const { files, write } = memWriter();
  emitApi(site, write);
  for (const f of [
    'redirects/at/nginx.map',
    'redirects/at/web.config.rewritemap.xml',
    'redirects/at/_redirects',
    'redirects/at/gone.html',
    'v1/shortlinks.json',
  ])
    assert.ok(files.has(f), f);
  const api = JSON.parse(files.get('v1/shortlinks.json'));
  assert.equal(api.meta.host, 'at.cdc.gov.tw');
  assert.deepEqual(api.meta.retired.sort(), ['Pw5Rtq', 'Zx9Lo0']);
  for (const r of api.data) {
    assert.ok(files.has(`qr/${r.token}.svg`), r.token);
    assert.ok(!('note' in r) && !('title' in r), '不輸出內部備註');
    assert.equal(r.shortUrl, `https://at.cdc.gov.tw/${r.token}`);
  }
  assert.ok(!files.get('v1/shortlinks.json').includes('示範資料'), '內部備註不外流');
  const svg = files.get('qr/Dg7Kpw.svg');
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /aria-label="QR code：https:\/\/at\.cdc\.gov\.tw\/Dg7Kpw"/);
  // 同一段文字重新編碼，模組數一致（糾錯等級 Q、四格白邊）
  const n = QRCode.create('https://at.cdc.gov.tw/Dg7Kpw', { errorCorrectionLevel: 'Q' }).modules.size;
  assert.match(svg, new RegExp(`viewBox="0 0 ${n + 8} ${n + 8}"`));
  assert.equal(qrSvg('https://at.cdc.gov.tw/Dg7Kpw'), svg, '同樣輸入同樣輸出（建置可重現）');
  const idx = JSON.parse(files.get('v1/index.json')).data.map((e) => e.path);
  for (const p of ['/v1/shortlinks.json', '/redirects/at/nginx.map']) assert.ok(idx.includes(p), p);
  assert.ok(ENDPOINTS.some((e) => e[0] === '/v1/shortlinks.json'));
  assert.ok(JSON.parse(files.get('openapi.json')).paths['/v1/shortlinks.json']);
});

test('公開產物白名單：redirects/at/nginx.map 不是 source map、_redirects 准公開', () => {
  assert.equal(matchRule('redirects/at/nginx.map'), null);
  assert.equal(matchRule('other/x.map')?.pattern, '**/*.map');
  const src = fs.readFileSync(path.join(ROOT, 'scripts/lib/dist-profile.mjs'), 'utf8');
  assert.match(src, /'redirects\/at\/_redirects':/);
});

test('匯入工具：CSV 交換格式 → 已對到（能對到內容就存 contentId）／對不到／已退役／不匯入；報告依權責單位列出對不到的碼', () => {
  const csv = fs.readFileSync(path.join(ROOT, 'data/samples/shortlinks-legacy.sample.csv'), 'utf8');
  const rows = parseShortlinkCsv(csv);
  assert.deepEqual(Object.keys(rows[0]), ['token', 'url', 'startAt', 'endAt', 'deleted']);
  assert.throws(() => parseShortlinkCsv('token,url\nAb3xYz,https://x'), /缺少欄位/);
  const site = govern('2026-10-01');
  const lists = new Map(site.migration.lists.map((l) => [l.id, l]));
  const plan = planImport({
    rows,
    existing: site.shortlinks.items.map((x) => x.token),
    retired: site.shortlinks.retired.tokens.map((t) => t.token),
    lookup: legacyLookup(site),
    byId: site.byId,
    listOwner: (id) => lists.get(id)?.owner ?? null,
    today: '2026-12-14',
  });
  const r = plan.report;
  assert.deepEqual([r.mapped.length, r.unmapped.length, r.retired.length, r.rejected.length], [3, 2, 2, 2]);
  const qa = plan.drafts.find((d) => d.token === 'Qa3Wx7');
  assert.deepEqual(qa.target, { contentId: 'faq.dengue-fever-when-to-see-doctor' });
  assert.equal(qa.owner, 'unit.acute-infectious');
  const ls = plan.drafts.find((d) => d.token === 'Ls0Kd2');
  assert.equal(ls.target, undefined, '系統頁只有路徑：只存 legacy，建置時用 legacy-map 換');
  assert.equal(ls.owner, 'unit.quarantine', '權責單位取移轉清單的');
  assert.deepEqual(plan.drafts.find((d) => d.token === 'Vb2Nc5').target, { url: 'https://www.mohw.gov.tw/' });
  assert.deepEqual(
    plan.retired.map((t) => [t.token, t.reason]),
    [
      ['Hy6Bn2', 'legacy-deleted'],
      ['Pq9Rs3', 'expired'],
    ],
  );
  assert.ok(r.rejected.some((x) => x.token === 'Dg7Kpw' && /已有/.test(x.reason)));
  // 草稿本身通過建置檢查（放進站台資料再跑 validateSite）
  const s2 = loadSite(config);
  s2.today = '2026-12-14';
  s2.shortlinks.items.push(...plan.drafts.map((d) => ({ ...d, __file: `test/${d.token}.json` })));
  s2.shortlinks.retired = { ...s2.shortlinks.retired, tokens: [...s2.shortlinks.retired.tokens, ...plan.retired] };
  assert.deepEqual(
    validateSite(s2).filter((e) => e.startsWith('test/') || e.includes('_retired')),
    [],
  );
  const md = formatImportReport(plan, { today: '2026-12-14' });
  assert.match(md, /## 對不到的碼（依權責單位）/);
  assert.match(md, /`Mz8Tp4`/);
  assert.match(md, /\| 已退役（進 _retired\.json） \| 2 \|/);
});

test('前台：有短網址的內容頁在「本頁的資料」顯示短網址與 QR 下載（純 HTML、沒有分享按鈕）；/shortlink-gone/ 有搜尋框與首頁連結', () => {
  const site = govern('2026-10-01');
  applyShortlinks(site);
  const dengue = site.byId.get('disease.dengue');
  const h = render(site, diseasePage, pathOf(dengue), { item: dengue, slug: dengue.slug });
  assert.match(h, /短網址：<code translate="no">at\.cdc\.gov\.tw\/Dg7Kpw<\/code>/);
  assert.match(h, /href="[^"]*\/qr\/Dg7Kpw\.svg" download="qr-Dg7Kpw\.svg"/);
  assert.ok(!/取得短網址|line\.me\/R\/share|facebook\.com\/sharer/.test(h));
  const g = render(site, gonePage, '/shortlink-gone/');
  assert.match(g, /<form[^>]+action="[^"]*\/search\/"[^>]*method="get"/);
  assert.match(g, /name="q"/);
  assert.match(g, /回到首頁/);
  assert.ok(!/<script/.test(g));
  assert.equal(gonePage.pages()[0].noindex, true);
});

test('後台 /admin/shortlinks/：清單（碼、目標、權責單位、狀態、QR）、搜尋、產生表單、送審面板；導覽列有入口；QR 套件不進前端', () => {
  const site = govern('2026-10-01');
  applyShortlinks(site);
  const h = render(site, adminPage, '/admin/shortlinks/');
  for (const t of ['Dg7Kpw', 'Tb4hRx', 'Av0Sn8', 'Re7Uk1', 'Nh3Wfc', 'Zx9Lo0']) assert.ok(h.includes(`at.cdc.gov.tw/${t}`), t);
  assert.match(h, /id="sl-search"/);
  assert.match(h, /id="sl-form"/);
  assert.match(h, /id="gw-panel"/);
  assert.match(h, /<datalist id="sl-content-list">/);
  const data = JSON.parse(/<script type="application\/json" id="adm-sl-data">([\s\S]*?)<\/script>/.exec(h)[1]);
  assert.ok(data.taken.includes('Zx9Lo0') && data.taken.includes('Dg7Kpw'), '產生新碼時避開退役碼與既有碼');
  assert.ok(data.contents.some((c) => c.id === 'disease.dengue'));
  assert.ok(NAV.some((n) => n.href === '/admin/shortlinks/'));
  assert.equal(adminPage.pages()[0].path, '/admin/shortlinks/');
  const client = fs.readFileSync(path.join(ROOT, 'src/client/admin/shortlinks.js'), 'utf8');
  assert.ok(!/from ['"]qrcode['"]|vendor\/qrcode/.test(client), 'QR code 只在建置端產生');
  assert.match(client, /initPublishGateway/);
});

test('車道：短網址快車道（只是指向已上線內容）；退役清單走一般車道；lanes.json 有登記', () => {
  const lanes = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/governance/lanes.json'), 'utf8'));
  assert.ok(lanes.lanes.fast.types.includes('shortlink'));
  assert.equal(classifyFile('content/shortlinks/dg7kpw-09.json').lane, 'fast');
  const r = classifyFile('content/shortlinks/_retired.json');
  assert.equal(r.lane, 'standard');
  assert.match(r.reason, /退役/);
  // 閘道型別目錄（TYPE_DIR）的登記不在這裡讀：本檔在 test:content 子集，不能碰閘道程式（deploy.md §28.4）。
  assert.equal(caseKey('AbC'), 'abc');
});
