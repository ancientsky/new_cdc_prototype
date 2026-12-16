// 第九十九輪（Grokbot 第六批驗收後的補修，ARCHITECTURE §100）：#193 全形／小寫個資、#199 費用沒有價格、#201 清單項目自足、
// #202 低相關清單的舊聞、#208 沒有疾病頁不連 404、#206 驗收回歸（Markdown 表格包可捲動容器）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { maskPII } from '../src/client/pii-mask.js';
import { tableWrap } from '../scripts/lib/markdown.mjs';
import { config } from '../site.config.mjs';
import { loadSite } from '../scripts/lib/load.mjs';
import { applyGovernance } from '../scripts/lib/governance.mjs';
import { buildSearchIndex } from '../scripts/lib/index-builder.mjs';
import { applyConsistency } from '../scripts/lib/consistency.mjs';
import { DEMO_TODAY } from '../scripts/lib/demo-clock.mjs';
import { engineFromSite } from '../eval/run-eval.mjs';

let E = null;
const engine = () => {
  if (E) return E;
  const s = loadSite(config);
  s.today = DEMO_TODAY;
  applyGovernance(s);
  s.searchIndex = buildSearchIndex(s);
  applyConsistency(s);
  return (E = engineFromSite(s));
};

test('#193 驗收：小寫開頭的身分證字號、全形英數的身分證與手機也遮蔽；中文標點不動', () => {
  assert.equal(maskPII('我身分證a123456789'), '我身分證[身分證]');
  assert.equal(maskPII('Ａ１２３４５６７８９要查'), '[身分證]要查');
  assert.equal(maskPII('電話０９１２３４５６７８'), '電話[電話]');
  assert.equal(maskPII('０９１２－３４５－６７８'), '[電話]');
  assert.equal(maskPII('流感疫苗要打嗎？，'), '流感疫苗要打嗎？，');
});

test('#206 驗收回歸：Markdown 表格包在可聚焦、各自具名的捲動容器裡', () => {
  const h = tableWrap('<table><thead><tr><th scope="col">鍵</th><th scope="col">用途</th></tr></thead><tbody></tbody></table>');
  assert.match(h, /^<div class="c-tablewrap" role="region" tabindex="0" aria-label="表格：鍵、用途"><table>/);
  // 建置後的隱私權頁：每張表格前面緊接著捲動容器
  // CI 的 test job 不建置 dist（其他讀 dist 的測試同樣在沒有 dist 時略過這一段）；本機與預覽建置後照樣驗
  if (!fs.existsSync('dist/policy/privacy/index.html')) return;
  const page = fs.readFileSync('dist/policy/privacy/index.html', 'utf8');
  const tables = page.split('<table').length - 1;
  assert.ok(tables >= 1, '隱私權頁應有表格（本機儲存一覽）');
  assert.equal((page.match(/tabindex="0" aria-label="[^"]*"><table/g) ?? []).length, tables);
});

test('#199 驗收：費用題只答到「公費」沒有金額 ⇒ 照答但加註站內沒有價格', () => {
  const r = engine().answer('狂犬病疫苗多少錢');
  assert.ok(!r.refused);
  assert.match((r.notes ?? []).join(''), /沒有狂犬病疫苗的價格資訊/);
});

test('#201 驗收：「未滿 3 個月嬰兒發燒」抽出來單獨看也知道要立即就醫', () => {
  const r = engine().answer('小孩發燒39度要去急診嗎');
  const s = (r.sentences ?? []).find((x) => /未滿 3 個月/.test(x.text));
  if (s) assert.match(s.text, /就醫/);
});

test('#202 驗收：答案來源的新聞稿帶 old（發布逾 30 天），低相關清單才標得出「舊聞」', () => {
  const r = engine().answer('流感疫苗接種踴躍嗎');
  const news = (r.sources ?? []).filter((x) => x.type === 'news');
  assert.ok(news.length);
  for (const n of news) assert.equal(n.old, (Date.parse(DEMO_TODAY) - Date.parse(n.publishedAt)) / 864e5 > 30, n.contentId);
  assert.match(fs.readFileSync('src/client/answer/ui.js', 'utf8'), /old: x\.old/);
});

test('#208 驗收：主檔有、新站沒有疾病頁（漢他病毒）⇒ 動作不連 /diseases/hantavirus/', () => {
  for (const q of ['漢他病毒是什麼', '萊姆病會怎樣', '漢他病毒症狀']) {
    const r = engine().answer(q);
    const hrefs = [...(r.actions ?? []), ...(r.refusal?.actions ?? []), ...(r.refusal?.related ?? [])].map((a) => a.href ?? '');
    assert.ok(!hrefs.some((h) => /\/diseases\/(hantavirus|lyme-disease)\//.test(h)), `${q}：${hrefs}`);
  }
});
