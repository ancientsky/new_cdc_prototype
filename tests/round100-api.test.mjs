// 第一百輪（ChatGPT Dot 複審 #225／#228）：OpenAPI 要描述答案引擎的精簡投影，並用實際產出檔驗證；
// 開發者文件要分清楚 HTTP ETag（標頭）與 meta.etag（資料指紋）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { emitApi, etagOf } from '../scripts/lib/emit-api.mjs';
import { ANSWER_PROJECTIONS } from '../scripts/lib/openapi.mjs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import * as developers from '../src/templates/public/developers.mjs';
import { govern, memWriter } from './helpers.mjs';

const site = govern();
const { files, write } = memWriter();
emitApi(site, write);
const openapi = JSON.parse(files.get('openapi.json'));
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ $id: 'oa', components: openapi.components });
const validatorFor = (p) => ajv.compile(JSON.parse(JSON.stringify(openapi.paths[p].get.responses[200].content['application/json'].schema).replace(/"#\/components/g, '"oa#/components')));
const check = (file) => {
  const v = validatorFor(`/${file}`);
  const body = JSON.parse(files.get(file));
  const ok = v(body);
  return { ok, n: Array.isArray(body.data) ? body.data.length : 0, errors: [...new Set((v.errors ?? []).map((e) => `${e.instancePath.replace(/\/data\/\d+/, '/data/N')} ${e.message}`))].slice(0, 5) };
};

const COMPACT = ['datasets', 'services', 'media', 'vaccines', 'faq', 'clarifications'];

test('#225 五個精簡路徑（＋澄清）的實際產出檔都通過 OpenAPI 回應 schema', () => {
  for (const name of COMPACT) {
    const r = check(`v1/answer/${name}.json`);
    assert.ok(r.n > 0, `${name} 要有資料才算驗到`);
    assert.ok(r.ok, `/v1/answer/${name}.json：${r.errors.join('；')}`);
  }
});

test('#225 對照組：完整端點也通過（精簡 schema 沒有放寬完整版的 languages 必填）', () => {
  for (const name of COMPACT) {
    const r = check(`v1/${name}.json`);
    assert.ok(r.ok, `/v1/${name}.json：${r.errors.join('；')}`);
  }
  assert.ok(openapi.components.schemas.ContentCommon.required.includes('languages'));
  assert.ok(!openapi.components.schemas.ContentCommonAnswer.required.includes('languages'));
});

test('#225 精簡 schema 是真的契約：拿完整版的資料（含 languages／i18n）套精簡 schema 會失敗、拿精簡資料套完整 schema 也會失敗', () => {
  for (const name of ANSWER_PROJECTIONS) assert.ok(openapi.components.schemas[`Answer${name}`], `Answer${name}`);
  const full = JSON.parse(files.get('v1/faq.json'));
  const compact = JSON.parse(files.get('v1/answer/faq.json'));
  assert.equal(validatorFor('/v1/answer/faq.json')(full), false, '完整版有 languages，不符合精簡投影');
  assert.equal(validatorFor('/v1/faq.json')(compact), false, '精簡版沒有 languages，不符合完整契約（所以才要分開描述）');
});

test('#228 meta.etag 是只對 data 算的資料指紋：只改外層 meta（例如產生時間）不會變', () => {
  const data = [{ id: 'x', v: 1 }];
  assert.equal(etagOf(data), etagOf(JSON.parse(JSON.stringify(data))));
  assert.notEqual(etagOf(data), etagOf([{ id: 'x', v: 2 }]));
  const situation = JSON.parse(files.get('v1/situation.json'));
  assert.equal(situation.meta.etag, etagOf(situation.data));
  assert.match(situation.meta.etag, /^[0-9a-f]{12}$/, '沒有引號、不是 HTTP ETag 的格式');
  assert.match(openapi.components.schemas.Meta.properties.etag.description, /不是 HTTP ETag/);
  assert.doesNotMatch(openapi.info.description, /無法送 ETag/, '靜態主機（GitHub Pages）其實會送 ETag 標頭，不能再這樣寫');
});

test('#228 開發者頁：If-None-Match 搭配回應標頭 ETag；說明無 ETag 時退回 Last-Modified、只變中繼資料時 meta.etag 不變', () => {
  const h = String(developers.render(makeCtx(site, 'zh-TW', { path: '/developers/' })));
  const cache = h.slice(h.indexOf('id="cache"'), h.indexOf('id="endpoints"'));
  assert.ok(cache.length > 200, '要有「快取與條件式請求」一節');
  assert.match(cache, /If-None-Match/);
  assert.match(cache, /headers\.get\(&#39;ETag&#39;\)|headers\.get\('ETag'\)/, '範例從回應標頭取 ETag');
  assert.match(cache, /If-Modified-Since/, '沒有 ETag 標頭的退路');
  assert.match(cache, /只改外層中繼資料/);
  assert.doesNotMatch(cache, /If-None-Match[^\n]*meta\.etag/, '範例不得把 meta.etag 放進 If-None-Match');
  const metaRow = h.slice(h.indexOf('<code>meta.etag</code></th>'), h.indexOf('<code>meta.lastModified</code></th>'));
  assert.match(metaRow, /資料指紋/);
  assert.match(metaRow, /不是/);
  assert.ok(h.includes('href="#cache"'), '目錄有連到這一節');
});
