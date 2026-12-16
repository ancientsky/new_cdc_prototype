// 第一百輪（ChatGPT Dot 複審，ARCHITECTURE 101.3）：#229 通報時限表與疾管署公告逐列核對、#223 NIDRS 異常與無帳號診所的備援路徑。
// 官方依據：疾管署「傳染病或疑似傳染病報告時限表」（依法傳分類，2026/4/2 修訂）https://www.cdc.gov.tw/File/Get/Kr81vvRsJv6TALQHoI9Bpg
//           疾管署 NIDRS 專區 https://www.cdc.gov.tw/Category/MPage/g2B1VbUeuu_gEgdYmNiiKw（系統異常作業流程 2025-07-16 修訂）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx } from '../scripts/lib/pages.mjs';
import * as report from '../src/templates/public/report.mjs';
import { config } from '../site.config.mjs';
import { loadSite } from '../scripts/lib/load.mjs';
import { applyGovernance } from '../scripts/lib/governance.mjs';
import { buildSearchIndex } from '../scripts/lib/index-builder.mjs';
import { applyConsistency } from '../scripts/lib/consistency.mjs';
import { DEMO_TODAY } from '../scripts/lib/demo-clock.mjs';
import { engineFromSite } from '../eval/run-eval.mjs';
import { govern } from './helpers.mjs';

const site = govern();
const byId = new Map(site.master.diseases.map((d) => [d.id, d]));
const html = (lang = 'zh-TW') => String(report.render(makeCtx(site, lang, { path: '/report/', alternates: ['zh-TW', 'en'] })));

// 官方表逐列（主檔 id → [類別, 時限小時]）。官方表改版時：先改主檔，再改這裡與 report.mjs 的 NOTIFY_TABLE_SOURCE.revised
const W = 168;
const OFFICIAL = {
  1: { 24: ['plague', 'smallpox', 'rabies', 'sars'] },
  2: { 24: ['cholera', 'typhoid-fever', 'paratyphoid-fever', 'shigellosis', 'amoebic-dysentery', 'ehec', 'anthrax', 'diphtheria', 'meningococcal-meningitis', 'polio-afp', 'measles', 'rubella', 'dengue', 'west-nile-fever', 'hepatitis-a', 'epidemic-typhus', 'malaria', 'chikungunya', 'hantavirus', 'zika', 'mdr-tb', 'mpox'] },
  3: {
    24: ['hiv', 'aids'],
    [W]: ['tuberculosis', 'leprosy', 'pertussis', 'tetanus', 'japanese-encephalitis', 'hepatitis-b', 'hepatitis-c', 'hepatitis-d', 'hepatitis-e', 'hepatitis-unspecified', 'mumps', 'enterovirus', 'syphilis', 'congenital-syphilis', 'gonorrhea', 'hib', 'legionellosis', 'congenital-rubella-syndrome', 'neonatal-tetanus'],
  },
  4: {
    24: ['herpes-b', 'leptospirosis', 'melioidosis', 'botulism', 'sfts'],
    72: ['listeriosis'],
    [W]: ['ipd', 'q-fever', 'endemic-typhus', 'lyme-disease', 'tularemia', 'scrub-typhus', 'varicella', 'toxoplasmosis', 'influenza', 'brucellosis', 'covid-19'],
    720: ['cjd'],
  },
  5: { 24: ['rift-valley-fever', 'marburg', 'yellow-fever', 'ebola', 'lassa-fever', 'novel-influenza-a', 'mers', 'nipah'] },
};

test('#229 主檔與官方報告時限表逐列一致（73 種法定傳染病；類別與時限）', () => {
  const seen = new Set();
  for (const [cat, byHours] of Object.entries(OFFICIAL)) {
    for (const [h, slugs] of Object.entries(byHours)) {
      for (const slug of slugs) {
        const d = byId.get(`disease.${slug}`);
        assert.ok(d, `主檔缺 ${slug}`);
        assert.equal(d.legalCategory, Number(cat), `${d.name} 類別`);
        assert.equal(d.notifyWithinHours, Number(h), `${d.name} 時限`);
        seen.add(d.id);
      }
    }
  }
  const legal = site.master.diseases.filter((d) => d.legalCategory != null);
  assert.equal(seen.size, 73);
  assert.deepEqual(legal.map((d) => d.id).filter((id) => !seen.has(id)), [], '主檔不可有官方表沒有的法定傳染病');
});

test('#229 issue 點名的四列：AIDS、鉤端螺旋體病、類鼻疽 24 小時；李斯特菌症 72 小時（不再是「1 週內」）', () => {
  for (const slug of ['aids', 'leptospirosis', 'melioidosis']) assert.equal(byId.get(`disease.${slug}`).notifyWithinHours, 24, slug);
  assert.equal(byId.get('disease.listeriosis').notifyWithinHours, 72);
  const h = html();
  for (const slug of ['aids', 'leptospirosis', 'melioidosis', 'sfts']) assert.match(h, new RegExp(`<tr id="n-${slug}">[\\s\\S]*?<td>24 小時內</td>`), slug);
  assert.match(h, /<tr id="n-listeriosis">[\s\S]*?<td>72 小時內<\/td>/);
});

test('#229 只有重症才通報的項目顯示法定通報名稱（腸病毒、流感），新冠名稱本來就是法定名稱不重複', () => {
  const h = html();
  assert.match(h, /<tr id="n-enterovirus"><th scope="row">腸病毒<br><span class="muted c-notifytable__legal">法定通報項目：腸病毒感染併發重症<\/span>/);
  assert.match(h, /<tr id="n-influenza"><th scope="row">流感<br><span class="muted c-notifytable__legal">法定通報項目：流感併發重症<\/span>/);
  assert.doesNotMatch(h, /<tr id="n-covid-19"><th scope="row">新冠併發重症<br>/);
  assert.match(html('en'), /Notifiable as: Influenza with severe complications/);
});

test('#229 表上方連到官方報告時限表並寫明修訂日；智慧問答用同一份主檔與法定名稱', () => {
  const h = html();
  assert.equal(report.NOTIFY_TABLE_SOURCE.url, 'https://www.cdc.gov.tw/File/Get/Kr81vvRsJv6TALQHoI9Bpg');
  assert.match(h, /data-notify-source>本表已依疾管署「傳染病或疑似傳染病報告時限表」（2026-04-02 修訂）逐列核對/);
  assert.ok(h.includes(`href="${report.NOTIFY_TABLE_SOURCE.url}"`));
  const s = loadSite(config); s.today = DEMO_TODAY; applyGovernance(s); s.searchIndex = buildSearchIndex(s); applyConsistency(s);
  const e = engineFromSite(s);
  assert.equal(e.answer('腸病毒要幾小時內通報').sentences[0].text, '腸病毒感染併發重症為第三類法定傳染病，應於一週（168 小時）內通報。');
  assert.match(e.answer('李斯特菌症通報時限').sentences[0].text, /第四類法定傳染病，應於 3 日（72 小時）內通報/);
  assert.match(e.answer('類鼻疽要多久通報').sentences[0].text, /應於 24 小時內通報/);
});

test('#223 通報專區有 NIDRS 備援：健保 VPN 免帳號入口、資訊室值班、緊急個案報告單送衛生局；沒有 JS 也看得到', () => {
  for (const lang of ['zh-TW', 'en']) {
    const h = html(lang);
    const i = h.indexOf('id="nidrs-fallback"');
    assert.ok(i > 0, lang);
    const sec = h.slice(i, h.indexOf('</section>', i));
    for (const u of [report.NIDRS_FALLBACK.vpn, report.NIDRS_FALLBACK.form, report.NIDRS_FALLBACK.flow, report.NIDRS_FALLBACK.page]) assert.ok(sec.includes(`href="${u}"`), `${lang} ${u}`);
    assert.ok(sec.includes('02-2351-0982'), lang);
    assert.doesNotMatch(sec, /<script|<form|<input/, '備援區塊是純 HTML，不收任何資料');
    assert.ok(h.includes('href="#nidrs-fallback"'), 'NIDRS 卡片連到備援區塊');
  }
  assert.match(html(), /民眾不使用這個系統：發現疑似群聚請撥防疫專線 1922。請不要在本站或智慧問答輸入病人資料。/);
});

test('#223 服務頁的備援表單改成官方報告單與流程（不再指向待補頁），並標示待疫情中心確認', () => {
  const svc = site.byId.get('service.notifiable-disease-report');
  assert.ok(svc.forms.every((f) => /^https:\/\/(www\.cdc\.gov\.tw|nidrsvpn\.cdc\.gov\.tw)\//.test(f.href)), JSON.stringify(svc.forms));
  assert.ok(!svc.forms.some((f) => f.href.startsWith('/pending/')));
  assert.equal(svc.verification.status, 'pending');
  assert.match(svc.introMarkdown, /\/report\/#nidrs-fallback/);
  assert.ok(svc.faq.some((f) => /沒有 NIDRS 帳號/.test(f.q)));
});
