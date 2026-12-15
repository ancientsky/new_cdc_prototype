// 第八十輪：「我的縣市」在登革熱小卡、既有地圖連結、答案引擎的三個落點（docs/map-integration.md §2）。
//   一、問句抽縣市：名稱、別名、台／臺、「高雄」→高雄市；嘉義、新竹這類縣市同名者不猜；兩個縣市同時出現不猜。
//   二、連結改寫：疫苗地圖 city=、登革熱地圖 county=（只限 map／vector／trends）、冪等、不覆寫既有值、清除縣市會還原。
//   三、縣市小卡：ok 才有資料島；stale／missing 沒有任何縣市數字；client 一行文字與七語字串。
//   四、答案引擎：疫苗意圖帶 city=、登革熱地圖鈕帶 county=、歧義給全國；引擎預算沒有被擠破。
import './helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../site.config.mjs';
import { loadSite } from '../scripts/lib/load.mjs';
import { applyGovernance } from '../scripts/lib/governance.mjs';
import { buildSearchIndex } from '../scripts/lib/index-builder.mjs';
import { applyConsistency } from '../scripts/lib/consistency.mjs';
import { makeCtx } from '../scripts/lib/pages.mjs';
import { buildSnapshot } from '../scripts/lib/denguemap.mjs';
import { denguemapCard } from '../src/templates/public/_denguemap.mjs';
import { STRINGS } from '../src/client/i18n.js';
import { engineFromSite } from '../eval/run-eval.mjs';
import { countyOf, withCity, withCounty } from '../src/client/answer/route-county.js';
import { VAXMAP_URL, DENGUEMAP_URL } from '../src/client/answer/structured.js';

globalThis.__cdcCountyLinksNoAuto = true;
globalThis.__cdcCountyCardNoAuto = true;
const { countyHref, rewriteLinks, VAXMAP_BASE, DENGUEMAP_BASE } = await import('../src/client/county-links.js');
const { countyLine } = await import('../src/client/county-card.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COUNTIES = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/master/counties.json'), 'utf8')).counties;
const KAO = COUNTIES.find((c) => c.code === '64000');
const TPE = COUNTIES.find((c) => c.code === '63000');
const VAX = 'https://ancientsky.github.io/vaxmap-next/';
const DM = 'https://ancientsky.github.io/denguemap/';

// ───────── 一、問句抽縣市 ─────────
test('縣市抽取：名稱、別名、台／臺、簡稱；最長優先', () => {
  assert.equal(countyOf('高雄登革熱疫情', COUNTIES)?.code, '64000');
  assert.equal(countyOf('台北哪裡可以打流感疫苗', COUNTIES)?.code, '63000');
  assert.equal(countyOf('臺北市哪裡打疫苗', COUNTIES)?.code, '63000');
  assert.equal(countyOf('台中市有登革熱嗎', COUNTIES)?.code, '66000');
  assert.equal(countyOf('新北哪裡打新冠疫苗', COUNTIES)?.code, '65000', '「新北」不被「北」之類的短別名搶走');
  assert.equal(countyOf('桃園', COUNTIES)?.code, '68000');
  assert.equal(countyOf('嘉義市哪裡打疫苗', COUNTIES)?.code, '10020');
  assert.equal(countyOf('新竹縣流感疫苗', COUNTIES)?.name, '新竹縣');
});

test('縣市抽取：嘉義、新竹（市縣同名）不猜；沒有縣市、兩個縣市都不猜', () => {
  assert.equal(countyOf('嘉義哪裡打疫苗', COUNTIES), null);
  assert.equal(countyOf('新竹登革熱', COUNTIES), null);
  assert.equal(countyOf('哪裡可以打流感疫苗', COUNTIES), null);
  assert.equal(countyOf('', COUNTIES), null);
  assert.equal(countyOf('從臺北到高雄要打什麼疫苗', COUNTIES), null);
  assert.equal(countyOf('高雄', []), null, '沒有縣市表就不抽');
});

test('縣市主檔：每個縣市都抽得出自己；同名縣市的裸名都沒被當成有效別名', () => {
  for (const c of COUNTIES) {
    const got = countyOf(`${c.name}哪裡打疫苗`, COUNTIES);
    assert.equal(got?.code, c.code, `${c.name} 抽得出自己`);
  }
  const bare = new Map();
  for (const c of COUNTIES) bare.set(c.name.replace(/[市縣]$/, ''), (bare.get(c.name.replace(/[市縣]$/, '')) ?? 0) + 1);
  const dup = [...bare].filter(([, n]) => n > 1).map(([b]) => b);
  assert.ok(dup.includes('嘉義') && dup.includes('新竹'));
  for (const b of dup) assert.equal(countyOf(`${b}怎麼走`, COUNTIES), null, `${b} 不猜`);
});

// ───────── 二、連結改寫 ─────────
test('countyHref：疫苗地圖加 city（編碼）、不覆寫、資訊頁不動', () => {
  assert.equal(countyHref(`${VAX}#g=flu`, KAO), `${VAX}#g=flu&city=${encodeURIComponent('高雄市')}`);
  assert.equal(countyHref(VAX, KAO), `${VAX}#city=${encodeURIComponent('高雄市')}`);
  assert.equal(countyHref(`${VAX}#g=flu&city=${encodeURIComponent('臺北市')}`, KAO), `${VAX}#g=flu&city=${encodeURIComponent('臺北市')}`);
  assert.equal(countyHref(`${VAX}info.html#where`, KAO), `${VAX}info.html#where`);
  assert.equal(countyHref(`${VAX}#g=flu`, null), `${VAX}#g=flu`);
});

test('countyHref：登革熱地圖只有 map／vector／trends 加 county；已有 county 不動', () => {
  assert.equal(countyHref(`${DM}#/map?lang=en`, KAO), `${DM}#/map?lang=en&county=64000`);
  assert.equal(countyHref(`${DM}#/vector`, KAO), `${DM}#/vector?county=64000`);
  assert.equal(countyHref(`${DM}#/trends?lang=en`, TPE), `${DM}#/trends?lang=en&county=63000`);
  assert.equal(countyHref(`${DM}#/clusters`, KAO), `${DM}#/clusters`);
  assert.equal(countyHref(`${DM}#/imported?country=vn`, KAO), `${DM}#/imported?country=vn`);
  assert.equal(countyHref(`${DM}#/map?county=10013&type=local`, KAO), `${DM}#/map?county=10013&type=local`);
  assert.equal(countyHref('https://example.com/#/map', KAO), 'https://example.com/#/map');
});

test('client 常數與 structured.js、站台設定同值', () => {
  assert.equal(VAXMAP_BASE, VAXMAP_URL);
  assert.equal(DENGUEMAP_BASE, DENGUEMAP_URL);
  assert.equal(VAXMAP_BASE, config.vaxmapUrl);
  assert.equal(DENGUEMAP_BASE, config.denguemapUrl);
});

function fakeRoot(hrefs) {
  const links = hrefs.map((h) => {
    const attrs = { href: h };
    const a = {
      dataset: {},
      getAttribute: (k) => attrs[k] ?? null,
      setAttribute: (k, v) => { attrs[k] = v; },
      removeAttribute: (k) => { if (k === 'data-county-orig') delete a.dataset.countyOrig; else delete attrs[k]; },
    };
    return a;
  });
  return { links, querySelectorAll: () => links };
}

test('rewriteLinks：冪等、換縣市從原始 href 重算、清除縣市還原', () => {
  const root = fakeRoot([`${VAX}#g=flu`, `${DM}#/map?lang=en`, `${DM}#/clusters`, '/diseases/', `${VAX}#city=${encodeURIComponent('基隆市')}`]);
  const hrefs = () => root.links.map((a) => a.getAttribute('href'));
  const orig = hrefs();
  assert.equal(rewriteLinks(root, KAO), 2);
  const once = hrefs();
  assert.equal(rewriteLinks(root, KAO), 0, '同一縣市再跑一次：沒有再改任何連結（冪等）');
  assert.deepEqual(hrefs(), once);
  assert.match(once[0], /&city=%E9%AB%98%E9%9B%84%E5%B8%82$/);
  assert.match(once[1], /&county=64000$/);
  assert.equal(once[2], orig[2]);
  assert.equal(once[3], orig[3]);
  assert.equal(once[4], orig[4], '本來就帶 city 的連結不被覆寫');
  rewriteLinks(root, TPE);
  assert.match(hrefs()[0], /g=flu&city=%E8%87%BA%E5%8C%97%E5%B8%82$/, '換縣市：不疊加、重新計算');
  assert.match(hrefs()[1], /lang=en&county=63000$/);
  rewriteLinks(root, null);
  assert.deepEqual(hrefs(), orig, '清除縣市：全部還原');
});

test('withCity／withCounty 是純字串函式，不改傳入值', () => {
  assert.equal(withCity('https://x/#g=flu', null), 'https://x/#g=flu');
  assert.equal(withCounty('https://x/#/map', null), 'https://x/#/map');
});

// ───────── 三、縣市小卡 ─────────
const SUMMARY = {
  asOf: '2026-12-13',
  latestOnset: '2026-12-10',
  year: 2026,
  ytd: { local: 27, imported: 80 },
  last7: { local: 0, imported: 2 },
  last14: { local: 2, imported: 9 },
  last30: { local: 3, imported: 20 },
  prevYtd: { local: 23, imported: 175 },
  byCounty: { 64000: { local: 27, imported: 43 }, 63000: { local: 0, imported: 37 } },
  topTowns14: [['64000050', 2, 0]],
};
const MANIFEST = {
  schema: 1,
  generatedAt: '2026-12-14T01:00:00Z',
  latestOnset: '2026-12-10',
  years: [2025, 2026],
  sources: { cases: { ok: true, stale: false, fetchedAt: '2026-12-14T01:00:00Z', records: 1 }, vector: { ok: true, stale: false, fetchedAt: '2026-12-14T01:00:00Z', records: 1 } },
  warnings: [],
  files: { 'summary.json': 'a1b2c3d4' },
};
const NOW = Date.parse('2026-12-14T03:00:00Z');
const snap = (m = MANIFEST) => buildSnapshot({ manifest: m, summary: SUMMARY, sourceUrl: `${DM}data/summary.json`, fetchedAt: '2026-12-14T02:00:00.000Z' });
const H = (x) => x.toString().replace(/\s*\n\s*/g, ' ').replace(/ >/g, '>').replace(/> </g, '><');

let _site;
function site() {
  if (!_site) {
    _site = loadSite(config);
    _site.today = '2026-12-14';
    applyGovernance(_site);
    _site.searchIndex = buildSearchIndex(_site);
    applyConsistency(_site);
  }
  return _site;
}
const card = (lang, snapshot, now = NOW) => H(denguemapCard(makeCtx({ ...site(), now, snapshots: { ...site().snapshots, denguemap: snapshot } }, lang)));

test('縣市小卡：ok 有資料島（每縣市 [本土, 境外移入]）、預設 hidden、地圖連結帶 type=local', () => {
  const h = card('zh-TW', snap());
  assert.match(h, /data-dm-county[^>]*hidden/);
  const m = h.match(/<script type="application\/json" data-dm-county-data>\s*(\{.*?\})\s*<\/script>/);
  assert.ok(m, '有資料島');
  const data = JSON.parse(m[1]);
  assert.deepEqual({ y: data.y, c: data.c }, { y: 2026, c: { 64000: [27, 43], 63000: [0, 37] } });
  assert.match(h, /data-href="https:\/\/ancientsky\.github\.io\/denguemap\/#\/map\?type=local"/);
});

test('縣市小卡：資料過期、缺失、病例來源 stale ⇒ 沒有資料島、沒有任何縣市數字', () => {
  const stale = card('zh-TW', snap(), Date.parse('2026-12-20T00:00:00Z'));
  assert.match(stale, /data-denguemap-state="stale"/);
  assert.doesNotMatch(stale, /data-dm-county/);
  const miss = card('zh-TW', null);
  assert.match(miss, /data-denguemap-state="missing"/);
  assert.doesNotMatch(miss, /data-dm-county/);
  // 病例來源 stale 但快照仍在 48 小時內：全國數字照舊顯示並註明資料時間（denguemapState 的既有設計），縣市數字取自同一份快照、規則相同
  const m = structuredClone(MANIFEST);
  m.sources.cases.stale = true;
  const cs = card('zh-TW', snap(m));
  assert.equal(/data-dm-county-data/.test(cs), /c-dmcard__stats/.test(cs), '縣市數字與全國數字同進退');
});

const island = (lang) => JSON.parse(card(lang, snap()).match(/data-dm-county-data>\s*(\{.*?\})\s*<\/script>/)[1]);

test('縣市小卡：一行文字（有資料、零病例、七語；字串由伺服器端依語言寫進資料島）', () => {
  const zh = island('zh-TW');
  assert.equal(countyLine(zh, KAO, (c) => c.name), '高雄市：今年本土 27 例、境外移入 43 例');
  assert.equal(countyLine(zh, COUNTIES.find((c) => c.code === '10017'), (c) => c.name), '基隆市：今年尚無登革熱通報病例');
  assert.equal(countyLine(island('en'), KAO, (c) => c.nameEn), 'Kaohsiung City: 27 local and 43 imported cases so far in 2026');
  for (const l of ['zh-TW', 'en', 'ja', 'tl', 'vi', 'id', 'th']) {
    const d = island(l);
    for (const k of ['line', 'none', 'open', 'pick', 'change', 'choose', 'label']) assert.ok(d.s[k], `${l} ${k}`);
    assert.match(countyLine(d, KAO, (c) => c.nameEn), /27/);
    assert.doesNotMatch(countyLine(d, KAO, (c) => c.nameEn), /\{\w+\}/, `${l} 佔位都被代入`);
    for (const k of Object.keys(STRINGS['zh-TW']).filter((x) => x.startsWith('county.dm.'))) assert.ok(STRINGS[l][k], `${l} ${k}`);
  }
});

test('縣市小卡的字串不進 client 語言檔（每頁都載入；答案引擎頁預算很緊）', () => {
  const client = fs.readFileSync(path.join(ROOT, 'src/client/county-card.js'), 'utf8');
  assert.ok(!/county\.dm\./.test(client));
});

// ───────── 四、答案引擎 ─────────
let _engine;
const engine = () => (_engine ??= engineFromSite(site(), { random: () => 0.5 }));
const hrefs = (q) => (engine().answer(q).actions ?? []).map((a) => a.href);

test('答案引擎：疫苗問句帶縣市 ⇒ 接種點連結帶 city；歧義或沒縣市 ⇒ 全國', () => {
  const tpe = hrefs('臺北哪裡可以打流感疫苗').filter((h) => h.startsWith(VAX));
  assert.ok(tpe.length && tpe.every((h) => h.includes(`city=${encodeURIComponent('臺北市')}`)), tpe.join());
  assert.ok(hrefs('台北哪裡可以打流感疫苗').some((h) => h.includes(`city=${encodeURIComponent('臺北市')}`)), '台→臺');
  for (const q of ['嘉義哪裡打疫苗', '新竹哪裡可以打流感疫苗', '哪裡可以打流感疫苗']) {
    const v = hrefs(q).filter((h) => h.startsWith(VAX));
    assert.ok(v.length, q);
    assert.ok(v.every((h) => !h.includes('city=')), `${q} 不帶 city：${v.join()}`);
  }
  assert.ok(hrefs('嘉義市哪裡可以打流感疫苗').some((h) => h.includes(`city=${encodeURIComponent('嘉義市')}`)));
});

test('答案引擎：登革熱地圖鈕帶 county；沒縣市不帶', () => {
  assert.ok(hrefs('高雄登革熱疫情').some((h) => h.startsWith(DM) && h.includes('county=64000')));
  const nat = hrefs('登革熱疫情').filter((h) => h.startsWith(DM));
  assert.ok(nat.length && nat.every((h) => !h.includes('county=')));
});

test('答案引擎：縣市抽取是 route（問到才載入），core.js 不靜態 import、預算仍過', () => {
  const core = fs.readFileSync(path.join(ROOT, 'src/client/answer/core.js'), 'utf8');
  assert.ok(!/from '\.\/route-county/.test(core));
  assert.match(core, /county: \(\) => import\('\.\/route-county\.js'\)/);
  assert.ok(fs.statSync(path.join(ROOT, 'src/client/answer/route-county.js')).size < 5120, '縣市分支保持小檔（原始碼含註解；壓縮後約 1–2 KB）');
});
