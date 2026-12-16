// 第一百輪（#226）：全文搜尋不把可能敏感的查詢留在網址、歷史紀錄與跨功能連結。
// 說明：docs/ask-search-llm.md §25；ARCHITECTURE.md 101.2。測試字串都是合成的，不含真實個資。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { urlSafeQuery, URL_Q_MAX } from '../src/client/url-query.js';
import { t } from '../src/client/i18n.js';
import { resolveAll } from '../scripts/lib/i18n-split.mjs';

test('#226 一般關鍵字照舊放進網址（可存書籤、分享）', () => {
  for (const q of [
    '登革熱',
    '流感疫苗 接種',
    '麻疹疫苗接種時程',
    '孕婦可以打流感疫苗嗎',
    'H5N1',
    'COVID-19 疫苗',
    'measles vaccine schedule',
    'vắc xin sởi',
    'demam berdarah',
    'วัคซีน',
  ]) {
    const r = urlSafeQuery(q);
    assert.equal(r.keep, true, q);
    assert.equal(r.q, q.trim());
  }
  assert.deepEqual(urlSafeQuery('  '), { q: '', keep: true });
});

test('#226 描述句、第一人稱、遮蔽到個資、長串數字 ⇒ 不進網址（只留頁內）', () => {
  const bad = [
    '我女兒發燒三天要去哪裡看醫生',
    '小孩發燒',
    'my son has a fever',
    'I have a rash',
    '私は熱があります',
    'tôi bị sốt',
    'anak saya demam',
    'ako ay may lagnat',
    'A123456789 結核',
    '電話 0912345678 疫苗',
    '案號 1234567',
    '漢他病毒症狀是什麼東西請問一下好嗎好嗎',
  ];
  for (const q of bad) assert.equal(urlSafeQuery(q).keep, false, q);
  // 回傳的 q 一定是遮蔽後的（給「複製連結」用）
  assert.doesNotMatch(urlSafeQuery('A123456789 結核').q, /A123456789/);
  assert.ok(URL_Q_MAX >= 24, '英文三個字的關鍵字要放得下');
});

test('#226 search.js：網址、語言切換、中文版連結、改用智慧查詢連結都只用最小化後的查詢；不適合的只留頁內記憶體', () => {
  const src = fs.readFileSync('src/client/search.js', 'utf8');
  assert.match(src, /import \{ urlSafeQuery \} from '\.\/url-query\.js';/);
  const w = src.slice(src.indexOf('function writeUrl('), src.indexOf('function applyToForm('));
  assert.doesNotMatch(
    w.replace('urlSafeQuery(st.q)', '').replace('memo.set(state.sq, st.q)', ''),
    /st\.q\)/,
    'writeUrl 除了交給 urlSafeQuery，不直接把 st.q 放進網址或連結',
  );
  assert.doesNotMatch(w, /encodeURIComponent\(st\.q\)/);
  assert.match(w, /memo\.set\(state\.sq, st\.q\)/, '查詢原文只進記憶體');
  assert.match(w, /a\[data-lang-path\]\[data-same="1"\]/, '語言切換連結跟著換');
  assert.match(src, /memo\.get\(history\.state\?\.sq\)/, '上一頁／下一頁靠代號找回');
  // 分享是明確動作，而且複製的是遮蔽後的文字
  assert.match(src, /share\?\.addEventListener\('click'/);
  assert.match(src, /maskPII\(share\.dataset\.q/);
});

test('#226 規則不進答案引擎（引擎頁 JS 預算）；pii-mask.js 不變胖', () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  for (const f of walk('src/client/answer').filter((f) => f.endsWith('.js'))) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /url-query\.js/, f);
  assert.doesNotMatch(fs.readFileSync('src/client/pii-mask.js', 'utf8'), /urlSafeQuery/);
});

test('#226 提示字串七語齊全，只在模板用（不進每頁都載的前端語言檔）', () => {
  for (const lang of ['zh-TW', 'en', 'ja', 'tl', 'vi', 'id', 'th'])
    for (const k of ['srchpriv.note', 'srchpriv.copy', 'srchpriv.done']) assert.notEqual(t(lang, k), k, `${lang} ${k}`);
  assert.notEqual(t('vi', 'srchpriv.copy'), t('en', 'srchpriv.copy'));
  assert.equal(resolveAll('zh-TW')['srchpriv.note'], undefined);
  const tpl = fs.readFileSync('src/templates/public/search.mjs', 'utf8');
  assert.match(tpl, /data-search-private hidden/);
  assert.match(tpl, /data-search-share/);
});
