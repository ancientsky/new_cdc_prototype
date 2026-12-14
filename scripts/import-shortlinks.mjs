#!/usr/bin/env node
// 第七十八輪：舊站短網址匯入（docs/shortlinks.md 第 6 節）。規則在 scripts/lib/import-shortlinks.mjs。
// 用法：
//   node scripts/import-shortlinks.mjs --csv data/samples/shortlinks-legacy.csv [--out 目錄] [--owner unit.oasis] [--today YYYY-MM-DD] [--write]
//   --csv     交換格式 CSV（欄位 token,url,startAt,endAt,deleted；UTF-8）
//   --out     草稿與報告寫到哪裡；不填＝.local/shortlinks-import/<日期>/（不進版控）。內容：shortlinks/*.json、_retired.json（合併後的整份）、report.md、report.json
//   --owner   對不到內容、也對不到移轉清單的碼，暫定的權責單位（預設 unit.oasis：由 OASIS 分派）
//   --write   直接寫進 content/shortlinks/（新碼的檔＋合併後的 _retired.json）；不加＝只寫到 --out，先給權責單位看報告
// 寫進 content/ 之後照常開 PR：短網址走快車道，但 _retired.json 有變動 ⇒ 整個 PR 走一般車道（從退役清單拿掉碼要有人審）。
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../site.config.mjs';
import { loadSite, ROOT } from './lib/load.mjs';
import { applyGovernance } from './lib/governance.mjs';
import { legacyLookup } from './lib/emit-api.mjs';
import { planImport, formatImportReport } from './lib/import-shortlinks.mjs';
import { parseShortlinkCsv } from '../src/client/shortlink-rules.js';

const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(`--${name}`);
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1];
  const eq = argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : undefined;
};
const csvPath = opt('csv');
if (!csvPath) {
  console.error('用法：node scripts/import-shortlinks.mjs --csv <檔案> [--out 目錄] [--owner unit.x] [--today YYYY-MM-DD] [--write]');
  process.exit(2);
}
const today = opt('today') ?? new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const site = loadSite(config);
site.today = today;
applyGovernance(site);
let rows;
try {
  rows = parseShortlinkCsv(fs.readFileSync(path.resolve(csvPath), 'utf8'));
} catch (e) {
  console.error(`❌ 讀不了 CSV：${e.message}`);
  process.exit(1);
}
const owner = opt('owner') ?? 'unit.oasis';
if (!site.unitById.has(owner)) {
  console.error(`❌ --owner ${owner} 不在單位主檔`);
  process.exit(1);
}
const lists = new Map((site.migration?.lists ?? []).map((l) => [l.id, l]));
const plan = planImport({
  rows,
  existing: site.shortlinks.items.map((x) => x.token),
  retired: (site.shortlinks.retired.tokens ?? []).map((t) => t.token),
  lookup: legacyLookup(site),
  byId: site.byId,
  listOwner: (id) => lists.get(id)?.owner ?? null,
  today,
  defaultOwner: owner,
  allowedHosts: config.shortlinks?.allowedHosts,
});
const write = argv.includes('--write');
const outDir = write ? path.join(ROOT, 'content/shortlinks') : path.resolve(opt('out') ?? path.join(ROOT, '.local/shortlinks-import', today));
const draftDir = write ? outDir : path.join(outDir, 'shortlinks');
fs.mkdirSync(draftDir, { recursive: true });
for (const d of plan.drafts) fs.writeFileSync(path.join(draftDir, `${d.id.replace(/^shortlink\./, '')}.json`), `${JSON.stringify(d, null, 2)}\n`);
const retiredOld = site.shortlinks.retired;
const { __file: _f, ...retiredBase } = retiredOld;
const retiredNew = { ...retiredBase, tokens: [...(retiredOld.tokens ?? []), ...plan.retired] };
if (plan.retired.length || !write) fs.writeFileSync(path.join(draftDir, '_retired.json'), `${JSON.stringify(retiredNew, null, 2)}\n`);
const reportDir = write ? path.join(ROOT, '.local/shortlinks-import', today) : outDir;
fs.mkdirSync(reportDir, { recursive: true });
fs.writeFileSync(path.join(reportDir, 'report.md'), formatImportReport(plan, { today, source: path.relative(ROOT, path.resolve(csvPath)) }));
fs.writeFileSync(
  path.join(reportDir, 'report.json'),
  `${JSON.stringify({ today, source: path.relative(ROOT, path.resolve(csvPath)), ...plan.report }, null, 2)}\n`,
);
const r = plan.report;
console.log(
  `[import-shortlinks] ${rows.length} 列：已對到 ${r.mapped.length}、對不到 ${r.unmapped.length}、已退役 ${r.retired.length}、不匯入 ${r.rejected.length}`,
);
console.log(
  `  草稿 → ${path.relative(process.cwd(), draftDir) || draftDir}${write ? '（已寫進 content/，請跑 npm run check 後開 PR）' : '（確認後加 --write 寫進 content/shortlinks/）'}`,
);
console.log(`  報告 → ${path.relative(process.cwd(), path.join(reportDir, 'report.md'))}`);
