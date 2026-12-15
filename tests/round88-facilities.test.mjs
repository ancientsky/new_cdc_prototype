// 第八十八輪：院所名單型別（規格 FE-31、FE-36、MIG-07）——CSV 上傳檢查、匯出、篩選、建置輸出
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFacilityCsv, facilityCsv, filterFacilities, facilityListProblems, rowProblems, csvRecords, countyOf } from '../src/client/facility-rules.js';
import { emitApi } from '../scripts/lib/emit-api.mjs';
import { govern, memWriter } from './helpers.mjs';

const site = govern('2026-12-15');
const counties = site.counties;
const list = site.byId.get('facilities.travel-medicine');
const services = { 'mpox-selfpay': 'M痘疫苗自費接種服務' };

test('示範名單：33 家、通過建置檢查、8 家有 M 痘疫苗服務、標待核對', () => {
  assert.equal(list.rows.length, 33);
  assert.deepEqual(facilityListProblems(list, { counties }), []);
  assert.equal(filterFacilities(list.rows, { services: ['mpox-selfpay'] }).length, 8);
  assert.equal(list.verification.status, 'pending');
  assert.equal(filterFacilities(list.rows, { county: '花蓮縣' }).length, 2);
});

test('下載的 CSV 原封不動再上傳：檢查通過、內容相同（承辦人「下載、改、上傳」不會壞）', () => {
  const csv = facilityCsv(list);
  assert.ok(csv.startsWith('﻿院所名稱,縣市'), 'BOM＋中文欄名，Excel 直接開');
  const r = parseFacilityCsv(csv, { counties, services: list.services });
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.rows, list.rows);
});

test('上傳檢查：缺欄、縣市錯、電話錯、未知服務都指出第幾列；台→臺、英文欄名也收', () => {
  const missing = parseFacilityCsv('院所名稱,縣市\nA醫院,臺北市\n', { counties, services });
  assert.match(missing.problems.join('\n'), /缺少欄位「電話」/);
  const bad = parseFacilityCsv('name,county,phone,address,services\nA醫院,台北市,02-2395-9825,臺北市中正區,M痘疫苗自費接種服務\nB醫院,火星市,123,某處,\nC醫院,花蓮縣,03-835-8141,花蓮市,不存在的服務\n', { counties, services });
  assert.equal(bad.rows[0].county, '臺北市', '台北市 → 主檔名稱');
  assert.deepEqual(bad.rows[0].services, ['mpox-selfpay'], '服務名稱 → 代碼');
  const msg = bad.problems.join('\n');
  assert.match(msg, /第 3 列：縣市「火星市」/);
  assert.match(msg, /第 3 列：電話「123」/);
  assert.match(msg, /第 4 列：服務「不存在的服務」/);
  assert.doesNotMatch(msg, /第 2 列/);
});

test('電話：市話、分機、0800、+886、離島短號都可', () => {
  for (const ok of ['02-2395-9825', '02-2429-2525 #5610、5618', '0800-001922', '+886-2-2395-9825', '0836-23995', '089-324-112', '037-261-920']) assert.deepEqual(rowProblems({ name: 'x', county: '臺北市', phone: ok, address: 'y' }), [], ok);
  for (const bad of ['123', 'abc', '02']) assert.ok(rowProblems({ name: 'x', county: '臺北市', phone: bad, address: 'y' }).length, bad);
});

test('CSV 解析：引號、換行、BOM；超過上限丟錯；公式注入前置單引號', () => {
  assert.deepEqual(csvRecords('﻿a,b\r\n"x, ""y""","多\n行"\r\n'), [['a', 'b'], ['x, "y"', '多\n行']]);
  assert.throws(() => csvRecords('a\n'.repeat(10), { rows: 3 }), /列數太多/);
  const csv = facilityCsv({ services: {}, rows: [{ name: '=HYPERLINK("x")', county: '臺北市', phone: '02-2395-9825', address: 'x' }] });
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  assert.equal(countyOf('台中市', counties)?.name, '臺中市');
});

test('建置輸出：/v1/facilities.json、/v1/facilities/{slug}.json、/facilities/{slug}.csv', () => {
  site.searchIndex = { public: [], pro: [] };
  const { files, write } = memWriter();
  emitApi(site, write);
  const idx = JSON.parse(files.get('v1/facilities.json')).data;
  assert.equal(idx[0].count, 33);
  assert.equal(idx[0].verification, 'pending');
  assert.equal(JSON.parse(files.get('v1/facilities/travel-medicine.json')).data.rows.length, 33);
  assert.ok(files.get('facilities/travel-medicine.csv').includes('衛生福利部花蓮醫院'));
});
