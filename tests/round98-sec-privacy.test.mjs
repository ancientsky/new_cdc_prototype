// 第九十八輪（#206）：隱私權政策跟上功能——線上申請與查詢、本機儲存一覽（由登記簿產生，不會漂移）、問答紀錄保存期限與設定一致、WebMCP；
// 每一個 site.config.mjs forms.* 表單都必須寫進政策。說明：docs/online-apply.md §8；ARCHITECTURE.md 99.1。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../site.config.mjs';
import { loadSite } from '../scripts/lib/load.mjs';
import { STORAGE_KEYS, FORM_POLICY_TERMS, storageKeysMarkdown, expandPrivacyText } from '../scripts/lib/privacy-registry.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const site = loadSite(config);
const page = site.byId.get('page.privacy');
// 佔位符在頁面輸出時展開（page.mjs）；content 檔與 v1 API 保留原文
const zh = expandPrivacyText(page.bodyMarkdown, { lang: 'zh-TW', config });
const en = expandPrivacyText(page.i18n.en.bodyMarkdown, { lang: 'en', config });
const DIST = path.join(ROOT, 'dist');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}
const SRC = walk(path.join(ROOT, 'src/client')).map((f) => ({ f: path.relative(ROOT, f), code: fs.readFileSync(f, 'utf8') }));
/** 不是儲存鍵、但長得像 cdc.xxx 的字串 */
const NOT_STORAGE = new Set(['cdc.gov.tw']);
const registered = (k) =>
  STORAGE_KEYS.some((r) => {
    if (r.key === k) return true;
    const pre = r.key.endsWith('.*') ? r.key.slice(0, -1) : r.key.includes('{') ? r.key.slice(0, r.key.indexOf('{')) : null;
    return pre != null && k.startsWith(pre);
  });

test('#206 本機儲存登記簿不漂移：程式裡每個 cdc.* 鍵都有登記；登記的鍵程式裡都還在用', () => {
  const found = new Map();
  for (const { f, code } of SRC) {
    for (const m of code.matchAll(/['"`](cdc\.[A-Za-z][A-Za-z0-9._-]*)['"`]/g)) if (!NOT_STORAGE.has(m[1])) found.set(m[1], f);
    for (const m of code.matchAll(/`(cdc\.[A-Za-z0-9._-]*)\$\{/g)) found.set(`${m[1]}…`, f); // 樣板字串組出來的鍵：前綴要被登記涵蓋
  }
  assert.ok(found.size > 15, `掃到的鍵太少（${found.size}），掃描規則可能壞了`);
  for (const [k, f] of found) assert.ok(registered(k.replace(/…$/, '')), `${f} 用到 ${k}，但 src/data/storage-keys.json 沒有登記（隱私權政策會漏列）`);
  const all = SRC.map((x) => x.code).join('\n');
  for (const r of STORAGE_KEYS) {
    if (r.key.startsWith('_ga')) continue; // Google 寫的 Cookie，不在本站程式裡
    const lit = r.key.endsWith('.*') ? r.key.slice(0, -1) : r.key.includes('{') ? r.key.slice(0, r.key.indexOf('{')) : r.key;
    assert.ok(all.includes(lit), `登記的 ${r.key} 在 src/client 已找不到，請從登記簿移除`);
  }
  for (const r of STORAGE_KEYS) {
    assert.ok(['localStorage', 'sessionStorage', 'cookie'].includes(r.storage), r.key);
    assert.ok(['public', 'staff', 'dev'].includes(r.who), r.key);
    for (const L of ['zh', 'en']) assert.ok(r[L]?.purpose && r[L]?.until, `${r.key} 缺 ${L} 說明`);
  }
});

test('#206 政策的本機儲存表格由登記簿產生（中英兩版），沒有殘留佔位符', () => {
  assert.ok(!zh.includes('{{') && !en.includes('{{'), '佔位符都已展開');
  assert.ok(zh.includes(storageKeysMarkdown('zh-TW')));
  assert.ok(en.includes(storageKeysMarkdown('en')));
  for (const r of STORAGE_KEYS) assert.ok(zh.includes(`\`${r.key}\``), r.key);
  assert.ok(zh.includes('`cdc.consent.analytics`'), 'GA4 同意紀錄（issue 點名）');
  // 原始 JSON 與載入後的內容仍是佔位符：同仁改政策文字時不會誤改表格，後台「原樣存回」也與檔案相同
  const rawJson = JSON.parse(read('content/pages/privacy.json'));
  assert.ok(rawJson.bodyMarkdown.includes('{{storage-keys}}') && rawJson.i18n.en.bodyMarkdown.includes('{{storage-keys}}'));
  assert.equal(page.bodyMarkdown, rawJson.bodyMarkdown);
  assert.match(read('src/templates/public/page.mjs'), /expandPrivacyText\(/, '頁面輸出時展開');
  // 以前寫「本機儲存記住語言」，實際沒有任何語言鍵（語言由網址決定）
  assert.ok(!/本機儲存（localStorage）記住語言/.test(zh) && !/Language and view preferences are stored/.test(en));
});

test('#206 建置結果：中英政策頁都有展開後的表格與天數，沒有殘留佔位符（dist 存在時）', (tc) => {
  if (!fs.existsSync(path.join(DIST, 'policy/privacy/index.html'))) return tc.skip('dist 尚未建置');
  for (const f of ['policy/privacy/index.html', 'en/policy/privacy/index.html', 'policy/privacy.md']) {
    const p = path.join(DIST, f);
    if (!fs.existsSync(p)) continue;
    const h = fs.readFileSync(p, 'utf8');
    assert.ok(!h.includes('{{'), `${f} 殘留佔位符`);
    assert.ok(h.includes('cdc.consent.analytics'), `${f} 缺本機儲存表格`);
    assert.ok(h.includes(String(config.askLog.retentionDays)), f);
  }
});

test('#206 每個 forms.* 表單都寫進政策（新增表單沒寫就紅）；救濟申請說明健康資料', () => {
  for (const key of Object.keys(config.forms)) {
    const term = FORM_POLICY_TERMS[key];
    assert.ok(term, `site.config.mjs forms.${key} 沒有在 scripts/lib/privacy-registry.mjs FORM_POLICY_TERMS 登記政策用語`);
    assert.ok(zh.includes(term.zh), `隱私權政策（中文）沒有提到 forms.${key}「${term.zh}」`);
    assert.ok(en.includes(term.en), `隱私權政策（英文）沒有提到 forms.${key}「${term.en}」`);
  }
  assert.match(zh, /## 三、線上申請與查詢/);
  assert.match(zh, /健康資料（預防接種受害救濟）/);
  assert.match(zh, /個人資料保護法第 6 條/);
  assert.match(zh, /查詢密碼/);
  assert.match(en, /Article 6 of the Personal Data Protection Act/);
});

test('#206 問答紀錄保存期限與設定一致（ASK_LOG_RETENTION_DAYS）；不再寫 12 個月', () => {
  const days = config.askLog.retentionDays;
  assert.ok(zh.includes(`原始紀錄保存 **${days} 天**`), `政策應寫原始紀錄 ${days} 天`);
  assert.ok(en.includes(`after **${days} days**`));
  assert.ok(!/12 個月/.test(zh) && !/12 months/.test(en), '舊的「去識別化後保存 12 個月」已移除');
  assert.equal(expandPrivacyText('{{ask-log-retention-days}}', { config: { askLog: { retentionDays: 30 } } }), '30', '跟著設定變');
  const doc = read('docs/ask-log.md');
  assert.ok(doc.includes('ASK_LOG_RETENTION_DAYS') && doc.includes('隱私權政策'), 'docs/ask-log.md 說明政策與設定同步');
});

test('#206 GA4 同意、WebMCP 都有說明；新增段落標示待權責單位確認', () => {
  assert.match(zh, /按「同意統計」之前不載入 Google 的程式/);
  assert.match(zh, /WebMCP/);
  assert.match(en, /WebMCP/);
  assert.equal(page.verification?.status, 'pending');
  assert.equal(page.owner, 'unit.it');
  assert.match(page.verification.note, /資訊室/);
  assert.ok(page.verification.pendingItems.some((s) => s.includes('特定目的代號')));
  assert.ok(page.reviewedAt <= '2026-12-15', '審閱日不得晚於示範日');
  assert.equal(page.languages.en.status, 'machine', '英文是機器初稿');
});
