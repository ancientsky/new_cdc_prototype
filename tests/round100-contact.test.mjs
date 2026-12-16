// 第一百輪（ChatGPT Dot 複審，ARCHITECTURE 101.3）：#231 聯絡頁、外籍旅客指引與通報專區的民眾提示補上 1922 的非語音管道。
// 依據：疾管署「與我聯繫」頁 https://www.cdc.gov.tw/Category/Page/b_NCRMZiFLmXGmwIIY334w
//       （防疫專線 1922；聽語障服務免付費傳真 0800-655955 或 Email cdc1922@cdc.gov.tw）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx } from '../scripts/lib/pages.mjs';
import * as contact from '../src/templates/public/contact.mjs';
import * as report from '../src/templates/public/report.mjs';
import { nonVoiceLine } from '../src/templates/public/_partials.mjs';
import { govern } from './helpers.mjs';

const site = govern();
const ctx = (lang, path) => makeCtx(site, lang, { path, alternates: ['zh-TW', 'en'] });

test('#231 非語音管道只存在 contact.json 的 contactInfo（單一來源），且是官方頁列的號碼與信箱', () => {
  const ci = site.byId.get('page.contact').contactInfo;
  assert.equal(ci.ttyFax, '0800-655955');
  assert.equal(ci.ttyEmail, 'cdc1922@cdc.gov.tw');
});

test('#231 聯絡頁七語都有傳真與電子郵件，寫明非即時、緊急撥 119、不要寄不必要個資；與 1922 語音分開一行', () => {
  for (const lang of ['zh-TW', 'en', 'ja', 'tl', 'vi', 'id', 'th']) {
    const h = String(contact.render(ctx(lang, '/contact/')));
    const i = h.indexOf('<p class="c-nonvoice">');
    assert.ok(i > 0, lang);
    const line = h.slice(i, h.indexOf('</p>', i));
    assert.ok(line.includes('0800-655955') && line.includes('href="mailto:cdc1922@cdc.gov.tw"'), lang);
    assert.match(line, /119/, `${lang} 緊急撥 119`);
    assert.doesNotMatch(line, /<form|<input|<script/, '不做表單、本站不收這些訊息');
  }
  const zh = String(nonVoiceLine(ctx('zh-TW', '/contact/')));
  assert.match(zh, /不是即時服務/);
  assert.match(zh, /不要附身分證號、病歷等不必要的個人資料/);
  assert.match(zh, /官方頁面未說明可使用的語言/);
});

test('#231 通報專區的民眾提示與外籍旅客指引（中、英、越、印）也有非語音管道', () => {
  assert.match(String(report.render(ctx('zh-TW', '/report/'))), /c-callout--hotline[\s\S]*?<p class="c-nonvoice">/);
  const t = site.byId.get('topic.visiting-taiwan');
  const hc = (blocks) => blocks.find((b) => b.key === 'healthcare').markdown;
  for (const md of [hc(t.blocks), ...['zh-TW', 'vi', 'id'].map((l) => hc(t.i18n[l].blocks))]) {
    assert.ok(md.includes('0800-655955') && md.includes('cdc1922@cdc.gov.tw'), md.slice(0, 80));
    assert.match(md, /\*\*119\*\*/);
  }
  assert.ok(t.verification.sources.some((s) => s.url === 'https://www.cdc.gov.tw/Category/Page/b_NCRMZiFLmXGmwIIY334w' && s.verified));
});
