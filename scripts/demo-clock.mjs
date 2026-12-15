#!/usr/bin/env node
// 示範時鐘換日（第八十一輪，docs/demo-clock.md）。
//
// 用法：
//   npm run demo:clock                         列出目前示範日（DEMO_TODAY）與真實日期
//   npm run demo:clock -- --to=2027-03-01      列出「示範日改成 --to 之後」會改變狀態的示範案例（不寫檔）
//   npm run demo:clock -- --to=2027-03-01 --write
//                                              依規則搬動治理日期、改寫 scripts/lib/demo-clock.mjs 的 DEMO_TODAY，再列一次剩下要人工處理的案例
//   加 --json 輸出機器可讀的結果；--from=YYYY-MM-DD 可指定比較的起點（預設 DEMO_TODAY）。
//   npm run demo:clock -- --shift=content/jobs/x.json[,…] --days=77 [--write]
//                                              人工清單的輔助：把一筆職缺／採購／公告的欄位與內文日期一起往後搬（天數用 7 的倍數，星期幾才對得上）
//
// 規則（為什麼這樣分，見 docs/demo-clock.md §3）：
//   自動：①舊示範日沒逾期、新示範日會逾期的內容 ⇒ 模擬權責單位在到期日當天重新審閱（reviewedAt＝原本的下次審閱日）；
//         ②移轉清單（content/migration）的待移轉期限 ⇒ 模擬重新排程（reviewedAt 與 items[].dueAt 往後搬 delta 天）。
//         這些是「模擬審查」的流程資料，不是健康事實；只在「處理完狀態和舊示範日一樣」時才採用，否則列為人工。
//         審閱日晚於舊示範日的紀錄不處理：它在舊示範日根本還不存在，新示範日的狀態（例：待確認逾期）才是真的。
//         只是進入「到期前 30 天」的也不處理：每次換日自然會有一批即將到期的內容，正好示範提醒。
//   人工：職缺、採購、宣導 Banner、專區期間、公告截止、文件生效日、資料集更新日、國際疫情匯入紀錄。
//         這些日期會出現在內文（例：「報名期間」「投標截止」）或來自真實資料，機械搬動會造成內文與欄位不一致或捏造資料。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../site.config.mjs';
import { loadSite } from './lib/load.mjs';
import { applyGovernance, addDays } from './lib/governance.mjs';
import { DEMO_TODAY } from './lib/demo-clock.mjs';
import { todayISO } from './lib/render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLOCK_FILE = path.join(ROOT, 'scripts/lib/demo-clock.mjs');
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** 兩個 ISO 日期相差幾天（b − a） */
export function dayDelta(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

/** 往後搬 delta 天，但不超過 cap（審閱日不能晚於今天） */
export function shiftCapped(iso, delta, cap) {
  if (!ISO.test(String(iso ?? ''))) return iso;
  const n = addDays(iso, delta);
  return n > cap ? cap : n;
}

const STATE_KEYS = ['overdue', 'dueSoon', 'lifecycle', 'jobStage', 'jobTab', 'resultOverdue', 'tenderStage', 'awardOverdue', 'closed', 'closingSoon',
  'campaignStatus', 'upcoming', 'ended', 'scheduled', 'superseded', 'interactiveStatus', 'themeStatus'];

/** 每筆內容（與每份移轉清單）在某個「今天」的日期相關狀態：粗粒度、不含天數，只看會讓畫面或待辦改變的旗標 */
export function demoStates(site) {
  const out = new Map();
  const todosBy = new Map();
  for (const t of site.gov.todos ?? []) {
    const k = t.itemId ?? t.id;
    if (!todosBy.has(k)) todosBy.set(k, {});
    todosBy.get(k)[t.id] = t.overdue ? 'overdue' : 'open';
  }
  for (const i of site.all) {
    const g = i.gov ?? {};
    const s = {};
    for (const k of STATE_KEYS) if (g[k] !== undefined && g[k] !== null && g[k] !== false) s[k] = g[k];
    s.whitelist = g.whitelist?.effective ? g.whitelist.tier ?? 'yes' : 'no';
    if (g.basisRevisions?.length) s.basis = g.basisRevisions.map((r) => (r.resolved ? 'resolved' : 'open')).join(',');
    s.todos = todosBy.get(i.id) ?? {};
    out.set(i.id, s);
  }
  for (const l of site.migration?.lists ?? []) out.set(l.id, { todos: todosBy.get(l.id) ?? {} });
  for (const [k, v] of todosBy) if (!out.has(k)) out.set(k, { todos: v });
  return out;
}

function governAt(today, mutate) {
  const site = loadSite(config);
  site.today = today;
  if (mutate) mutate(site);
  applyGovernance(site);
  return site;
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** 人工處理的提示（依型別） */
function manualHint(site, id) {
  const item = site.byId.get(id);
  const t = item?.type ?? (String(id).startsWith('migration.') ? 'migration' : 'other');
  return {
    job: '職缺：applyStart／deadlineAt／examPlan／resultPlannedAt／result 與內文的報名期間要一起改（docs/demo-clock.md §4）',
    tender: '採購：announcedAt／deadlineAt／openingAt／award 與內文一起改',
    banner: 'Banner：startAt／endAt 與 summary 的檔期文字一起改；過季的就讓它結束',
    topic: '專區：startAt／endAt',
    news: '公告：deadlineAt 與內文；真實新聞不改日期',
    letter: '公告：deadlineAt 與內文',
    document: '文件：effectiveAt 是真實生效日，不搬；需要「排程中版本」示範時另找一筆',
    dataset: '資料集：lastUpdated 由 npm run fetch 從開放資料平臺寫回，不手動搬',
    migration: '移轉清單：items[].dueAt 已過或清單形狀特殊，請人工確認',
  }[t] ?? '請人工確認（多半是來自真實資料或匯入紀錄的日期，例如國際疫情匯入）';
}

/**
 * 規劃換日：回傳 { from, to, delta, changed, auto, manual, accepted }。
 * auto：[{ kind: 'item'|'migration', id, file, field, from, to }]；manual：[{ id, before, after, hint }]；accepted：[{ id, before, after, why }]
 */
export function planDemoClock({ from = DEMO_TODAY, to }) {
  const delta = dayDelta(from, to);
  const A = governAt(from);
  const B = governAt(to);
  const sa = demoStates(A), sb = demoStates(B);
  const changed = [...sb.keys()].filter((k) => !same(sa.get(k), sb.get(k))).sort();

  // 候選：有 reviewedAt 的內容、有檔案的移轉清單或模板
  const rawMig = (site) => [...(site.migrationLists ?? []), ...(site.migrationTemplates ?? [])];
  const migFileOf = new Map();
  for (const l of B.migration?.lists ?? []) {
    const raw = l.curated ? (B.migrationLists ?? []).find((r) => r.id === l.id) : (B.migrationTemplates ?? []).find((r) => r.id === l.templateId);
    if (raw?.__file) migFileOf.set(l.id, raw);
  }
  // 只處理「舊示範日當天已經存在」的紀錄（reviewedAt ≤ from）。審閱日晚於舊示範日的內容，在舊示範日看到的是時間錯亂的狀態
  // （還沒寫出來的內容已經上架），新示範日看到的才是它真正的狀態（例：待確認超過 14 天就逾期），不去「保留」錯亂。
  const existed = (d) => !!d && d <= from;
  // 內容：只處理「舊示範日沒逾期、新示範日逾期」的。模擬權責單位在到期日當天重新審閱（reviewedAt＝舊的 nextReviewAt，
  // 落在兩個示範日之間，和閘道核准重新審閱時寫的日期同一種意義）。不改寫更早的審閱歷史：模擬匯出（data/legacy-export）
  // 記的是當時的審閱日，改寫歷史會讓快照對不上。只是「進入到期前 30 天」的不處理（每次換日都會自然有一批「即將到期」）。
  const reviewCands = changed.filter((id) => {
    const a = A.byId.get(id), b = B.byId.get(id);
    return delta > 0 && existed(a?.reviewedAt) && b?.gov?.overdue && !a.gov.overdue && a.gov.nextReviewAt > from && a.gov.nextReviewAt <= to;
  });
  // 移轉清單：待移轉期限由清單審閱日起算，模擬「清單重新排程」——審閱日與 items[].dueAt 一起往後搬 delta 天
  const migCands = changed.filter((id) => !A.byId.has(id) && migFileOf.has(id) && existed(migFileOf.get(id).reviewedAt));
  let candidates = [...reviewCands, ...migCands];
  const newReviewedAt = (id) => A.byId.get(id).gov.nextReviewAt;
  const shiftsFor = (ids) => {
    const items = new Set(), raws = new Set();
    for (const id of ids) {
      if (A.byId.has(id)) items.add(id);
      else if (migFileOf.has(id)) raws.add(migFileOf.get(id).id);
    }
    return { items, raws };
  };
  const simulate = (ids) => {
    const { items, raws } = shiftsFor(ids);
    return governAt(to, (site) => {
      for (const id of items) site.byId.get(id).reviewedAt = newReviewedAt(id);
      for (const r of rawMig(site)) {
        if (!raws.has(r.id)) continue;
        r.reviewedAt = shiftCapped(r.reviewedAt, delta, to);
        for (const it of r.items ?? []) if (it.dueAt) it.dueAt = addDays(it.dueAt, delta);
      }
    });
  };
  // 比審閱相關的狀態（逾期、白名單、生命週期、依據修訂、逾期待辦）；「即將到期」不算（重新審閱後自然不在到期前 30 天內），
  // 與審閱日無關的待辦（資料集逾期未更新等）另外分類
  const reviewSig = (st) => st && { overdue: !!st.overdue, whitelist: st.whitelist, lifecycle: st.lifecycle, basis: st.basis ?? null,
    todos: Object.fromEntries(Object.entries(st.todos ?? {}).filter(([k]) => k.startsWith('overdue:'))) };
  const keeps = (id, sc) => (A.byId.has(id) ? same(reviewSig(sc.get(id)), reviewSig(sa.get(id))) : same(sc.get(id), sa.get(id)));
  // 最多三輪：處理後狀態仍和舊示範日不同的，退回人工
  for (let round = 0; round < 3 && candidates.length; round++) {
    const sc = demoStates(simulate(candidates));
    const bad = candidates.filter((id) => !keeps(id, sc));
    if (!bad.length) break;
    candidates = candidates.filter((id) => !bad.includes(id));
  }
  // 模板共用：同一個模板只要有一份清單需要搬就整份搬，所以再驗一次所有改變的 key
  const finalSite = candidates.length ? simulate(candidates) : B;
  const sf = demoStates(finalSite);
  const { items, raws } = shiftsFor(candidates);
  const auto = [];
  for (const id of items) { const it = A.byId.get(id); auto.push({ kind: 'item', id, file: it.__file, field: 'reviewedAt', from: it.reviewedAt, to: newReviewedAt(id) }); }
  for (const r of rawMig(A)) if (raws.has(r.id)) auto.push({ kind: 'migration', id: r.id, file: r.__file, field: 'reviewedAt＋items[].dueAt', from: r.reviewedAt, to: shiftCapped(r.reviewedAt, delta, to) });
  // 不必處理（新示範日的狀態就是真的）：舊示範日之後才寫的內容與清單、由抓取寫回的資料集更新日、匯入紀錄
  const WINDOWED = new Set(['job', 'tender', 'banner', 'topic', 'news', 'letter', 'document']);
  const acceptedWhy = (id) => {
    const it = A.byId.get(id);
    const fin = finalSite.byId.get(id);
    if (items.has(id)) return `模擬在到期日 ${fin.reviewedAt} 重新審閱，所以不再是「即將到期」`;
    if (it?.type === 'dataset' && keeps(id, sf)) return `資料集更新日 ${it.lastUpdated} 來自開放資料平臺（npm run fetch 寫回），不手動搬`;
    if (it && keeps(id, sf) && sf.get(id)?.dueSoon && !sa.get(id)?.dueSoon) return `進入審閱期限前 30 天（下次審閱 ${fin.gov.nextReviewAt}）：示範「即將到期」`;
    if (it && !WINDOWED.has(it.type) && it.reviewedAt > from) return `審閱日 ${it.reviewedAt} 晚於舊示範日，新示範日的狀態才是真的`;
    if (it?.type === 'topic' && it.reviewedAt > from && !it.startAt && !it.endAt) return `審閱日 ${it.reviewedAt} 晚於舊示範日，新示範日的狀態才是真的`;
    const raw = migFileOf.get(id);
    if (raw && !existed(raw.reviewedAt)) return `清單審閱日 ${raw.reviewedAt} 晚於舊示範日，新示範日的狀態才是真的`;
    if (!it && !raw && !String(id).startsWith('migration')) return '來自匯入或抓取紀錄（國際疫情、旅遊快照），由各自的流程更新';
    return null;
  };
  const rows = [...sf.keys()].filter((k) => !same(sa.get(k), sf.get(k))).sort()
    .map((id) => ({ id, before: sa.get(id) ?? null, after: sf.get(id) ?? null, why: acceptedWhy(id), hint: manualHint(A, id) }));
  const accepted = rows.filter((r) => r.why).map(({ hint, ...r }) => r);
  const manual = rows.filter((r) => !r.why).map(({ why, ...r }) => r);
  return { from, to, delta, changed: changed.length, auto: auto.sort((a, b) => a.id.localeCompare(b.id)), manual, accepted };
}

// ── 有日期寫在內文裡的示範內容（職缺、採購、公告、Banner）：欄位與內文一起搬 ──
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON_RE = MONTHS_EN.join('|');
// 一次比對所有寫法，避免同一個日期被搬兩次。順序：ISO、西元年月日、民國年月日、月日、英文「日 月 年」、英文「月 日, 年」
const DATE_TEXT_RE = new RegExp([
  String.raw`(?<iso>\b20\d\d-\d\d-\d\d)(?![\d-])`,
  String.raw`(?<cy>20\d\d)(?<s1> ?)年 ?(?<cm>\d{1,2}) ?月 ?(?<cd>\d{1,2}) ?日`,
  String.raw`(?<ry>1\d\d)(?<s2> ?)年 ?(?<rm>\d{1,2}) ?月 ?(?<rd>\d{1,2}) ?日`,
  String.raw`(?<![\d年] ?)(?<pm>\d{1,2})(?<s3> ?)月 ?(?<pd>\d{1,2}) ?日`,
  String.raw`\b(?<ed>\d{1,2}) (?<emo>${MON_RE})(?: (?<ey>20\d\d))?\b`,
  String.raw`\b(?<fmo>${MON_RE}) (?<fd>\d{1,2})(?:, (?<fy>20\d\d))?\b`,
].join('|'), 'g');
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const partsOf = (iso) => iso.split('-').map(Number);
// 識別字與網址裡的日期（id、slug、ref=job.2026-…）不是日期，不搬
const SKIP_KEYS = new Set(['id', 'slug', 'url', 'href', 'refNo', 'applyUrl', 'image', 'imageWide', 'pdfUrl', 'externalUrl', 'videoUrl', 'sourceUrl']);

/**
 * 把一段文字裡的日期都往後搬 days 天（ISO、「2026 年 10 月 12 日」、民國「115 年 10 月 12 日」、「10 月 26 日」、英文日期）。
 * 沒寫年份的日期，年份沿用同一段文字裡前一個有年份的日期（沒有就用 baseYear）；搬完跨年時補上年份，避免「1 月 11 日」被讀成今年。
 * days 不是 7 的倍數而文字裡有星期幾時，呼叫端會被警告（星期會對不上）。
 */
export function shiftDatesInText(text, days, { baseYear = 2026 } = {}) {
  let ctxYear = baseYear, ctxNewYear = baseYear;
  return text.replace(DATE_TEXT_RE, (m, ...rest) => {
    const g = rest.at(-1);
    if (g.iso) { const n = addDays(g.iso, days); ctxYear = Number(g.iso.slice(0, 4)); ctxNewYear = Number(n.slice(0, 4)); return n; }
    if (g.cy) {
      const [y, mo, d] = partsOf(addDays(isoOf(g.cy, g.cm, g.cd), days)); ctxYear = Number(g.cy); ctxNewYear = y;
      return `${y}${g.s1}年${g.s1}${mo}${g.s1}月${g.s1}${d}${g.s1}日`;
    }
    if (g.ry) {
      const [y, mo, d] = partsOf(addDays(isoOf(Number(g.ry) + 1911, g.rm, g.rd), days)); ctxYear = Number(g.ry) + 1911; ctxNewYear = y;
      return `${y - 1911}${g.s2}年${g.s2}${mo}${g.s2}月${g.s2}${d}${g.s2}日`;
    }
    if (g.pm) {
      const [y, mo, d] = partsOf(addDays(isoOf(ctxYear, g.pm, g.pd), days));
      return `${y !== ctxNewYear ? `${y}${g.s3}年${g.s3}` : ''}${mo}${g.s3}月${g.s3}${d}${g.s3}日`;
    }
    if (g.emo || g.fmo) {
      const mo0 = MONTHS_EN.indexOf(g.emo ?? g.fmo) + 1, d0 = Number(g.ed ?? g.fd), y0 = g.ey ?? g.fy;
      const [y, mo, d] = partsOf(addDays(isoOf(y0 ? Number(y0) : ctxYear, mo0, d0), days));
      const withYear = !!y0 || y !== ctxNewYear;
      if (y0) { ctxYear = Number(y0); ctxNewYear = y; }
      return g.emo ? `${d} ${MONTHS_EN[mo - 1]}${withYear ? ` ${y}` : ''}` : `${MONTHS_EN[mo - 1]} ${d}${withYear ? `, ${y}` : ''}`;
    }
    return m;
  });
}

// 「已經發生的事」的日期（審閱、核准、翻譯、上線複核）搬完不能晚於今天
const PAST_KEYS = new Set(['reviewedAt', 'approvedAt', 'machineTranslatedAt', 'translatedAt', 'extractedAt']);

/** 整份內容（物件）裡的日期往後搬；略過識別字、網址欄位與「看起來像內容 id」的字串；opts.cap：PAST_KEYS 的上限（今天） */
export function shiftDatesInItem(obj, days, opts = {}) {
  const walk = (v, key) => {
    if (typeof v === 'string' && opts.cap && PAST_KEYS.has(key) && ISO.test(v)) return shiftCapped(v, days, opts.cap);
    if (typeof v === 'string') return SKIP_KEYS.has(key) || /^[a-z-]+\.\d{4}-\d\d-\d\d/.test(v) ? v : shiftDatesInText(v, days, opts);
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(obj, null);
}

/** 只改那一個欄位的值，保留檔案原本的排版（有些內容檔不是 JSON.stringify 的格式） */
function replaceTopLevel(text, field, oldVal, newVal) {
  const re = new RegExp(`^(  "${field}": )"${oldVal}"`, 'm');
  if (!re.test(text)) throw new Error(`找不到頂層 ${field}: ${oldVal}`);
  return text.replace(re, `$1"${newVal}"`);
}

export function applyDemoClock(plan) {
  const written = [];
  for (const a of plan.auto) {
    const file = path.isAbsolute(a.file) ? a.file : path.join(ROOT, a.file);
    let text = fs.readFileSync(file, 'utf8');
    if (a.kind === 'item') text = replaceTopLevel(text, 'reviewedAt', a.from, a.to);
    else {
      const obj = JSON.parse(text);
      obj.reviewedAt = a.to;
      for (const it of obj.items ?? []) if (it.dueAt) it.dueAt = addDays(it.dueAt, plan.delta);
      text = JSON.stringify(obj, null, 2) + '\n';
    }
    fs.writeFileSync(file, text);
    written.push(path.relative(ROOT, file));
  }
  const clock = fs.readFileSync(CLOCK_FILE, 'utf8');
  const next = clock.replace(/export const DEMO_TODAY = '\d{4}-\d{2}-\d{2}';/, `export const DEMO_TODAY = '${plan.to}';`);
  if (next === clock && !clock.includes(`'${plan.to}'`)) throw new Error('改寫 DEMO_TODAY 失敗');
  fs.writeFileSync(CLOCK_FILE, next);
  return written;
}

const fmtState = (s) => {
  if (!s) return '（無）';
  const { todos = {}, ...rest } = s;
  const t = Object.entries(todos).map(([k, v]) => `${k.split(':')[0]}=${v}`);
  return [...Object.entries(rest).map(([k, v]) => `${k}=${v}`), ...t].join(' ');
};

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
  if (typeof args.shift === 'string') {
    // 人工清單的輔助：npm run demo:clock -- --shift=content/jobs/a.json,content/tenders/b.json --days=77 [--write]
    const days = Number(args.days);
    if (!Number.isInteger(days) || days <= 0) { console.error('--days 必須是正整數'); process.exit(2); }
    for (const rel of args.shift.split(',').filter(Boolean)) {
      const file = path.resolve(ROOT, rel);
      const before = fs.readFileSync(file, 'utf8');
      const obj = JSON.parse(before);
      const next = JSON.stringify(shiftDatesInItem(obj, days, { cap: typeof args.cap === 'string' ? args.cap : DEMO_TODAY }), null, 2) + '\n';
      const weekday = /星期[一二三四五六日]|（[一二三四五六日]）|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday/.test(before);
      console.log(`${rel}：${before === next ? '沒有日期' : '已搬'} ${days} 天${weekday && days % 7 ? '　⚠ 內文有星期幾，但天數不是 7 的倍數' : ''}`);
      if (args.write) fs.writeFileSync(file, next);
    }
    if (!args.write) console.log('（預覽，加 --write 才寫檔；寫完請用 git diff 逐筆看過：合約期間等不該搬的日期要手動改回）');
    return;
  }
  if (!args.to) {
    console.log(`示範日 DEMO_TODAY=${DEMO_TODAY}（scripts/lib/demo-clock.mjs）；真實日期 ${todayISO()}。換日：npm run demo:clock -- --to=YYYY-MM-DD [--write]`);
    return;
  }
  const from = typeof args.from === 'string' ? args.from : DEMO_TODAY;
  if (!ISO.test(args.to) || !ISO.test(from)) { console.error('--to／--from 必須是 YYYY-MM-DD'); process.exit(2); }
  if (args.to < from) { console.error('示範時鐘只往後撥（往回撥會讓審閱日落在「今天」之後）'); process.exit(2); }
  const plan = planDemoClock({ from, to: args.to });
  if (args.json) { console.log(JSON.stringify(plan, null, 2)); if (!args.write) return; }
  else {
    console.log(`示範時鐘 ${plan.from} → ${plan.to}（+${plan.delta} 天）：${plan.changed} 筆狀態會改變`);
    console.log(`\n自動搬動（${plan.auto.length} 筆，搬完狀態與 ${plan.from} 相同）：`);
    for (const a of plan.auto) console.log(`  ${a.id}  ${a.field} ${a.from} → ${a.to}`);
    console.log(`\n不必處理（${plan.accepted.length} 筆，新示範日的狀態就是真的）：`);
    for (const m of plan.accepted) console.log(`  ${m.id}：${m.why}\n    ${plan.to}：${fmtState(m.after)}`);
    console.log(`\n要人工處理（${plan.manual.length} 筆）：`);
    for (const m of plan.manual) console.log(`  ${m.id}\n    ${plan.from}：${fmtState(m.before)}\n    ${plan.to}：${fmtState(m.after)}\n    → ${m.hint}`);
  }
  if (args.write) {
    const written = applyDemoClock(plan);
    console.log(`\n已寫入 ${written.length} 個內容檔，DEMO_TODAY 改為 ${plan.to}。接著：人工處理上面的清單 → npm test → BUILD_TODAY=demo npm run check；並更新 docs/demo-clock.md 的案例表。`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
