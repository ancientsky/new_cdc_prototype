// 旅遊疫情建議等級表（country-epid-level.json）的寫入路徑（第七十七輪）：疫情中心同仁（之後也包括代本人操作的 AI 代理人，經 MCP）
// 可以把某國某疾病的等級調升／調降／解除／重發。閘道 POST /api/gateway/travel-levels 呼叫這裡。
//
// 形狀仿照 scripts/lib/intl-epidemic-publish.mjs 的 publishFeed：plan（純計算）→ gate（機器把關）→ apply（寫 data/snapshots/ 三個檔）
// → 有 Git 供應者就提交到目標分支 → 稽核。
//
// 為什麼不另做一套聚合：寫入後一律重跑 scripts/fetch-data.mjs 的 reaggregateSnapshots（與 `--reaggregate` 同一段），
// Level／Targeted*／Background／meta.stats／changeSummary30／各國 RecentChanges 才會跟排程抓取的結果一致，不會長成兩套規則。
// 為什麼不再加一道人審：與國際疫情匯入同理（docs/intl-epidemic.md 第 2、5 節），疫情中心的決定就是正本，網站做的是機器把關＋事後可見。
// 唯一例外是第三級（警告）：這是最高等級、牽動旅遊業與外交，必須走疫情中心的正式程序，這條路一律退回。
import fs from 'node:fs';
import path from 'node:path';
import { SERVICE_IDENTITY } from './gateway/git-local.mjs';
import { ROOT, loadMasters, taipeiToday, REJECT_HOLD_SHARE } from './intl-epidemic.mjs';
import { mapDisease } from '../../src/client/intl-epidemic-rules.js';
import { LEVEL_TEXT, normalizeLevel, toISODate } from './travel-normalize.mjs';
import { loadAllowlist, scanText } from './pii-scan.mjs';
import { reaggregateSnapshots, eventKind, LEVEL_DEFINITIONS, TRAVEL_LEVEL_PAGE, EVENTS_FILE } from '../fetch-data.mjs';

export const LEVEL_FILE = 'country-epid-level.json';
export { EVENTS_FILE };
/**
 * 調整紀錄另開一個檔，不併進 intl-epidemic-import.json。
 * 為什麼：那個檔的 lastRun／history 是「一批國際疫情消息」的形狀（新增／更新／撤下、對不上主檔），
 * 治理引擎與 /admin/intl-epidemic/ 狀態框都照這個形狀讀；混進等級調整會讓兩邊的計數與待辦都失真。
 */
export const LEVEL_RECORD_FILE = 'travel-level-changes.json';
export const DEFAULT_SNAPSHOTS_DIR = path.join(ROOT, 'data', 'snapshots');
export const REPO_PATHS = {
  level: `data/snapshots/${LEVEL_FILE}`,
  events: `data/snapshots/${EVENTS_FILE}`,
  record: `data/snapshots/${LEVEL_RECORD_FILE}`,
};
/** 一次最多幾國實際改變（超過整批保留）。為什麼：正常的等級調整一次是一國到幾國；一口氣動三十國以上多半是貼錯資料或代理人誤解指令 */
export const MAX_COUNTRIES_PER_CALL = 30;
/** 一次最多收幾筆（超過直接 400）。為什麼：擋掉把整張表貼進來的誤用，也讓回應與提交訊息維持看得完的長度 */
export const MAX_CHANGES = 200;
export const HISTORY_MAX = 30;
const SUMMARY_MAX = 300;
const REASON_MAX = 300;
const KIND_LABEL = { new: '新增', raised: '調升', lowered: '調降', lifted: '解除', renewed: '重發' };
const levelName = (n) => (n > 0 ? LEVEL_TEXT[n] : '無建議');
const EVENTS_NOTE_MIXED =
  '離線反推的事件（由等級表現況反推，只有 new）另含後台調整的實際事件（調升／調降／解除／重發，帶 provenance）；連網執行 npm run fetch 後改為 live。';

export class LevelPublishError extends Error {
  /** @param {number} status @param {string} code @param {string} message */
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const readJSON = (p, fallback = null) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
};
const oneLine = (s, n = 200) =>
  String(s ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, n);

/** 調整紀錄（給後台狀態與 GET /travel-levels/status）：lastRun ＋ 近 30 次 */
export function readLevelRecord(snapshotsDir = DEFAULT_SNAPSHOTS_DIR) {
  const rec = readJSON(path.join(snapshotsDir, LEVEL_RECORD_FILE), null);
  return { lastRun: rec?.lastRun ?? null, history: Array.isArray(rec?.history) ? rec.history.slice(0, HISTORY_MAX) : [] };
}

/* ───────── plan ───────── */
/**
 * 規劃一批等級調整（純計算，不寫檔）。
 * @param {{ level: {meta:object,data:object[]}, events?: {meta:object,data:object[]}|null, changes: any[],
 *           countries?: object[], diseases?: object[], today?: string, now?: string, by?: string|null, allowlist?: object, regions?: any }} opt
 */
export function planLevelChanges(opt) {
  if (!opt.level || !Array.isArray(opt.level.data)) throw new LevelPublishError(500, 'no_snapshot', `找不到旅遊疫情建議等級表（${LEVEL_FILE}）`);
  if (!Array.isArray(opt.changes) || !opt.changes.length)
    throw new LevelPublishError(400, 'bad_changes', '沒有收到要調整的項目（changes 要是一個陣列，至少一筆）');
  if (opt.changes.length > MAX_CHANGES) throw new LevelPublishError(400, 'too_many', `一次最多 ${MAX_CHANGES} 筆；請分批送`);
  const now = opt.now ?? new Date().toISOString();
  const today = opt.today ?? taipeiToday(now);
  const masters =
    opt.countries && opt.diseases
      ? { countries: opt.countries, diseases: opt.diseases }
      : { ...loadMasters(), ...(opt.countries ? { countries: opt.countries } : {}), ...(opt.diseases ? { diseases: opt.diseases } : {}) };
  const allow = opt.allowlist ?? loadAllowlist(ROOT);
  const regions = opt.regions ?? readJSON(path.join(ROOT, 'content', 'master', 'travel-regions.json'), { subdivisions: {} });
  const defs = Array.isArray(opt.level.meta?.levelDefinitions) && opt.level.meta.levelDefinitions.length ? opt.level.meta.levelDefinitions : LEVEL_DEFINITIONS;
  const defSummary = (n) => defs.find((d) => Number(d.code) === n)?.description ?? null;
  const defSummaryEn = (n) => defs.find((d) => Number(d.code) === n)?.descriptionEn ?? null;

  // 快照裡同一疾病可能用與主檔不同的寫法（例：「小兒麻痺症/急性無力肢體麻痺」vs 主檔的全形斜線）；新項目沿用快照慣用寫法，
  // 為什麼：背景提醒（Background）以疾病名稱分組，名稱寫法不同會被當成兩種病
  const rowsBefore = opt.level.data.map((r) => structuredClone(r));
  const nameInSnapshot = new Map();
  for (const r of rowsBefore)
    for (const d of r.Diseases ?? []) {
      const m = mapDisease(d.Disease, masters.diseases);
      if (m && !nameInSnapshot.has(m.id)) nameInSnapshot.set(m.id, d.Disease);
    }

  const items = [];
  const seen = new Set();
  opt.changes.forEach((c, index) => {
    const errors = [];
    const o = c && typeof c === 'object' && !Array.isArray(c) ? c : {};
    if (o !== c) errors.push('這一筆不是物件');
    const isoRaw = typeof o.iso2 === 'string' ? o.iso2.trim().toUpperCase() : '';
    const country = isoRaw ? (masters.countries.find((x) => String(x.iso2 ?? '').toUpperCase() === isoRaw) ?? null) : null;
    if (!isoRaw) errors.push('缺少國家代碼（iso2，例：JP）');
    else if (!country) errors.push(`國家代碼 ${isoRaw} 不在國家主檔裡`);
    const diseaseRaw = typeof o.disease === 'string' ? o.disease.trim() : '';
    const dm = diseaseRaw ? mapDisease(diseaseRaw, masters.diseases) : null;
    if (!diseaseRaw) errors.push('缺少疾病名稱（disease）');
    else if (!dm) errors.push(`疾病「${oneLine(diseaseRaw, 40)}」對不上疾病主檔（名稱、英文名或別名都找不到）`);
    const to = typeof o.level === 'boolean' ? null : normalizeLevel(o.level);
    if (to == null) errors.push('等級（level）只能是 0（解除）、1、2、3');
    // 第三級不經這條路：最高等級（避免所有非必要旅遊），要走疫情中心的正式程序；逐筆退回，不連累同批其他調整
    else if (to === 3) errors.push('第三級（警告）是最高等級，不能從這裡調整；請依疫情中心的正式程序辦理（核定後由正式流程更新等級表）');
    let startDate = null;
    if (o.startDate != null && o.startDate !== '') {
      const s = String(o.startDate).trim();
      startDate = /^\d{4}-\d{2}-\d{2}$/.test(s) || /^\d{2,4}[/.\-年]\d{1,2}[/.\-月]\d{1,2}/.test(s) ? toISODate(s) : null;
      if (!startDate || Number.isNaN(Date.parse(`${startDate}T00:00:00Z`))) errors.push('生效日（startDate）看不懂，請用 YYYY-MM-DD');
      else if (startDate > today) errors.push(`生效日 ${startDate} 在明天以後；等級表只放已生效的建議`);
    }
    let summary = null;
    if (o.summary != null && o.summary !== '') {
      if (typeof o.summary !== 'string') errors.push('說明（summary）要是文字');
      else {
        summary = o.summary.trim().slice(0, SUMMARY_MAX + 1);
        if (summary.length > SUMMARY_MAX) errors.push(`說明（summary）超過 ${SUMMARY_MAX} 字`);
        // 說明會公開（/v1/country-levels.json），沿用個資掃描規則
        const hits = scanText(summary, allow, `data/snapshots/${LEVEL_FILE}`);
        if (hits.length) errors.push(`說明疑似含個資（${hits.map((h) => `${h.label} ${h.masked}`).join('、')}）：等級表不應出現個人資料，請刪除後再送`);
      }
    }
    // 第九十一輪（規格 BE-01「中英同編」）：英文說明與中文說明同一筆送，英文頁優先顯示；同樣公開、同樣掃個資
    let summaryEn = null;
    if (o.summaryEn != null && o.summaryEn !== '') {
      if (typeof o.summaryEn !== 'string') errors.push('英文說明（summaryEn）要是文字');
      else {
        summaryEn = o.summaryEn.trim().slice(0, SUMMARY_MAX + 1);
        if (summaryEn.length > SUMMARY_MAX) errors.push(`英文說明（summaryEn）超過 ${SUMMARY_MAX} 字`);
        else if (/[\u3400-\u9fff]/.test(summaryEn)) errors.push('英文說明（summaryEn）裡有中文字；請只放英文');
        const hits = scanText(summaryEn, allow, `data/snapshots/${LEVEL_FILE}`);
        if (hits.length) errors.push(`英文說明疑似含個資（${hits.map((h) => `${h.label} ${h.masked}`).join('、')}）`);
      }
    }
    // 第九十一輪（MIG-11）：分區建議（例：美國內布拉斯加州）。分區要在行政區主檔（content/master/travel-regions.json）裡，
    // 用名稱或代碼都可以；寫進等級表一律用主檔的中文名稱，與現行等級表的 Area 寫法一致
    let areaName = null;
    if (o.area != null && o.area !== '') {
      const subs = country ? (regions.subdivisions?.[country.iso2] ?? []) : [];
      const a = typeof o.area === 'string' ? o.area.trim() : '';
      const hit = subs.find((x) => x.name === a || x.code === a.toUpperCase() || (x.nameEn && x.nameEn.toLowerCase() === a.toLowerCase()));
      if (!a) errors.push('分區（area）要是文字');
      else if (!subs.length) errors.push(`${country?.name ?? isoRaw} 在行政區主檔裡沒有分區；請不要帶 area，或先請資訊室補主檔`);
      else if (!hit) errors.push(`分區「${oneLine(a, 30)}」不在 ${country?.name ?? isoRaw} 的行政區主檔裡`);
      else areaName = hit.name;
    }
    const reason = typeof o.reason === 'string' && o.reason.trim() ? oneLine(o.reason, REASON_MAX) : null;
    if (o.reason != null && typeof o.reason !== 'string') errors.push('調整理由（reason）要是文字');

    const key = country && dm ? `${country.iso2}\u0000${dm.id}\u0000${areaName ?? ''}` : null;
    if (key && seen.has(key)) errors.push('同一國同一疾病在這一批出現不只一次；請合併成一筆');
    if (key) seen.add(key);

    const row = country ? rowsBefore.find((r) => r.ISO2 === country.iso2) : null;
    const sameDisease = (d) => d.Disease === diseaseRaw || mapDisease(d.Disease, masters.diseases)?.id === dm?.id;
    const entry =
      row && dm && areaName
        ? ((row.Diseases ?? []).find((d) => sameDisease(d) && d.Area === areaName) ?? null)
        : row && dm
          ? ((row.Diseases ?? []).find((d) => d.Disease === diseaseRaw) ??
            (row.Diseases ?? []).find((d) => mapDisease(d.Disease, masters.diseases)?.id === dm.id) ??
            null)
          : null;
    const from = entry ? Number(entry.LevelCode) || 0 : 0;
    const base = {
      index,
      iso2: country?.iso2 ?? (isoRaw || null),
      country: country?.name ?? null,
      disease: entry?.Disease ?? (dm ? (nameInSnapshot.get(dm.id) ?? dm.name) : diseaseRaw || null),
      diseaseId: dm?.id ?? null,
      ...(areaName ? { area: areaName } : entry?.Area ? { area: entry.Area } : {}),
      from,
      to,
      reason,
    };
    // 從第三級調降或解除同樣是正式決策（第七十七輪審查補上）：只擋「調到第三級」會讓 AI 或單人可以把警告悄悄拿掉
    if (!errors.length && from === 3 && to !== 3) errors.push('現行是第三級（警告）：調降或解除也要依疫情中心的正式程序辦理，不能從這裡調整');
    // 等級表的模型是「同國同病一筆」（重算時同病多區取最高，scripts/fetch-data.mjs aggregateCountryLevels）；
    // 另一區的同病建議若直接加進去，重算時會把原本那筆蓋掉，所以退回、請先調整原本那筆
    if (!errors.length && areaName && !entry && row && dm) {
      const other = (row.Diseases ?? []).find((d) => sameDisease(d));
      if (other) errors.push(`${country.name}的${other.Disease}已經有一筆建議（${other.Area ?? '全國'}）；同一國同一疾病只能有一筆，請直接調整那一筆或先解除`);
    }
    if (!errors.length && country && !row) errors.push(`等級表裡沒有 ${country.name}（${country.iso2}）這一列；請先確認等級表是最新的`);
    if (!errors.length && entry?.StartDate && startDate && startDate < entry.StartDate)
      errors.push(`生效日 ${startDate} 早於現行建議的發布日 ${entry.StartDate}；看起來是舊資料`);
    if (errors.length) {
      items.push({ ...base, status: 'rejected', errors });
      return;
    }
    // 沒有變化 ⇒ unchanged（不產生事件、不寫檔）。為什麼「同等級、沒帶生效日」算不變而不是重發：
    // 代理人或同仁把同一批再送一次時，不應該每送一次就多一則「重發」事件；真要重發請帶新的生效日
    const sameSummary = (summary == null || summary === (entry?.Summary ?? null)) && (summaryEn == null || summaryEn === (entry?.SummaryEn ?? null));
    if (to === 0 && !entry) {
      items.push({ ...base, status: 'unchanged', note: '本來就沒有這項建議' });
      return;
    }
    if (entry && to === from && (startDate == null || startDate === entry.StartDate) && sameSummary) {
      items.push({ ...base, status: 'unchanged', note: startDate == null ? '等級相同；若要重發請帶新的生效日（startDate）' : '與現行建議完全相同' });
      return;
    }
    const date = startDate ?? today;
    // 說明預設：換等級用該等級的定義文字（meta.levelDefinitions）；同等級重發沿用原說明
    items.push({
      ...base,
      status: 'change',
      kind: eventKind(entry ? from : null, to),
      date,
      summary: to > 0 ? (summary ?? (entry && to === from ? entry.Summary : null) ?? defSummary(to) ?? null) : null,
      // 英文說明：有送用送的；同等級沿用原英文；換等級沒送英文就用等級定義的英文（不讓英文頁停在舊等級的說明）
      summaryEn: to > 0 ? (summaryEn ?? (entry && to === from ? (entry.SummaryEn ?? null) : null) ?? defSummaryEn(to) ?? null) : null,
      _entry: entry,
    });
  });

  const rejected = items.filter((i) => i.status === 'rejected');
  const changes = items.filter((i) => i.status === 'change');
  const unchanged = items.filter((i) => i.status === 'unchanged');
  const reasons = [];
  const received = opt.changes.length;
  if (rejected.length && rejected.length / received > REJECT_HOLD_SHARE)
    reasons.push(`退回 ${rejected.length}／${received} 筆（${Math.round((rejected.length / received) * 100)}%），超過 ${Math.round(REJECT_HOLD_SHARE * 100)}%`);
  const countriesTouched = new Set(changes.map((c) => c.iso2));
  if (countriesTouched.size > MAX_COUNTRIES_PER_CALL)
    reasons.push(`這一批會改到 ${countriesTouched.size} 個國家，超過一次 ${MAX_COUNTRIES_PER_CALL} 國的上限；請分批或確認資料`);
  const held = reasons.length > 0;
  const noop = !held && !changes.length;

  // 計算調整後的整張表（held／noop 時也算 before，給摘要用）
  let next = null;
  const beforeLevel = new Map(rowsBefore.map((r) => [r.ISO2 ?? r.Country, Number(r.LevelCode) || 0]));
  if (!held && !noop) {
    const rows = rowsBefore.map((r) => structuredClone(r));
    const events = [];
    for (const ch of changes) {
      const row = rows.find((r) => r.ISO2 === ch.iso2);
      const list = Array.isArray(row.Diseases) ? row.Diseases : (row.Diseases = []);
      const at = ch._entry ? list.indexOf(list.find((d) => d.Disease === ch._entry.Disease && (d.Area ?? null) === (ch._entry.Area ?? null)) ?? null) : -1;
      const url = ch._entry?.Url ?? TRAVEL_LEVEL_PAGE;
      if (ch.to === 0) {
        if (at >= 0) list.splice(at, 1);
      } else {
        const d = {
          Disease: ch.disease,
          Level: LEVEL_TEXT[ch.to],
          LevelCode: ch.to,
          StartDate: ch.date,
          ...(ch.area ? { Area: ch.area } : {}),
          Summary: ch.summary,
          ...(ch.summaryEn ? { SummaryEn: ch.summaryEn } : {}),
          Url: url,
        };
        if (at >= 0) list[at] = d;
        else list.push(d);
      }
      const c = masters.countries.find((x) => x.iso2 === ch.iso2);
      events.push({
        date: ch.date,
        ISO2: ch.iso2,
        Country: row.Country ?? c?.name ?? ch.iso2,
        ...(row.CountryEn ? { CountryEn: row.CountryEn } : {}),
        Disease: ch.disease,
        Area: ch.area ?? null,
        LevelCode: ch.to,
        Level: ch.to > 0 ? LEVEL_TEXT[ch.to] : '解除',
        ...(ch.summary && ch.to > 0 ? { Summary: ch.summary } : {}),
        Url: url,
        kind: ch.kind,
        from: ch._entry ? ch.from : null,
        to: ch.to,
        // 公開欄位只記帳號（與國際疫情快照的 provenance.by 一致）；姓名只進版本紀錄與稽核
        provenance: { source: 'manual', by: opt.by ?? null, at: now },
      });
    }
    // 等級表的「今天」往前推到調整日：RecentChanges／changeSummary30 以 meta.dataDate 為基準，不推的話今天的事件會落在窗外
    const meta = { ...opt.level.meta, dataDate: [opt.level.meta?.dataDate, today].filter(Boolean).sort().at(-1) };
    let ev = opt.events && Array.isArray(opt.events.data) ? structuredClone(opt.events) : null;
    if (!ev || ev.meta?.mode === 'derived') {
      // 沒有官方事件流（離線反推）時，先把反推的事件固定下來再接上真的事件，並改標 mixed；
      // 為什麼：reaggregateSnapshots 看到 derived 會整份重推，剛寫進去的調升／解除事件會被洗掉
      const base0 = reaggregateSnapshots({ level: { meta, data: rowsBefore }, events: ev, countries: masters.countries, now });
      ev = { meta: { ...base0.events.meta, mode: 'mixed', note: EVENTS_NOTE_MIXED }, data: base0.events.data };
    }
    const evData = [...events, ...ev.data]
      .map((e, i) => ({ e, i }))
      .sort((a, b) => b.e.date.localeCompare(a.e.date) || a.i - b.i)
      .map((x) => x.e);
    const r = reaggregateSnapshots({
      level: { meta, data: rows },
      events: { meta: { ...ev.meta, updatedAt: now }, data: evData },
      countries: masters.countries,
      now,
    });
    r.level.meta.manualChange = { at: now, by: opt.by ?? null, count: changes.length };
    next = { level: r.level, events: r.events };
  }
  const afterLevel = next ? new Map(next.level.data.map((r) => [r.ISO2 ?? r.Country, Number(r.LevelCode) || 0])) : beforeLevel;
  for (const ch of changes) {
    ch.countryLevelFrom = beforeLevel.get(ch.iso2) ?? 0;
    ch.countryLevelTo = afterLevel.get(ch.iso2) ?? 0;
    delete ch._entry;
  }
  const counts = { new: 0, raised: 0, lowered: 0, lifted: 0, renewed: 0, unchanged: unchanged.length, rejected: rejected.length };
  for (const ch of changes) counts[ch.kind]++;
  return { held, heldReasons: reasons, noop, received, items, changes, rejected, unchanged, counts, next, now, today, by: opt.by ?? null };
}

/** 一行白話摘要（回應、提交訊息、紀錄共用） */
export function describeLevelPlan(plan) {
  const c = plan.counts;
  const head = plan.held ? '整批保留不動（等級表不改）' : plan.noop ? '沒有需要調整的項目' : '可以更新等級表';
  const parts = [
    `收到 ${plan.received} 筆`,
    `新增 ${c.new}`,
    `調升 ${c.raised}`,
    `調降 ${c.lowered}`,
    `解除 ${c.lifted}`,
    `重發 ${c.renewed}`,
    `不變 ${c.unchanged}`,
    `退回 ${c.rejected}`,
  ];
  return `${head}：${parts.join('、')}${plan.held ? `。原因：${plan.heldReasons.join('；')}` : ''}`;
}

const changeLine = (ch) =>
  `${ch.country}（${ch.iso2}）${ch.disease}${ch.area ? `（${ch.area}）` : ''}：${levelName(ch.from)} → ${levelName(ch.to)}（${KIND_LABEL[ch.kind]}，${ch.date} 生效）` +
  (ch.countryLevelFrom !== ch.countryLevelTo ? `；國家整體 ${levelName(ch.countryLevelFrom)} → ${levelName(ch.countryLevelTo)}` : '');

/** 規劃 → 回應用的摘要（白話中文） */
export function summarizeLevels(plan) {
  const lines = [describeLevelPlan(plan)];
  if (!plan.held) for (const ch of plan.changes) lines.push(`・${changeLine(ch)}`);
  for (const r of plan.rejected) lines.push(`・退回第 ${r.index + 1} 筆（${r.country ?? r.iso2 ?? '?'} ${r.disease ?? ''}）：${r.errors.join('；')}`);
  return {
    ok: !plan.held,
    held: plan.held,
    noop: plan.noop,
    heldReasons: plan.heldReasons,
    counts: plan.counts,
    // 整批保留時不列「會改的項目」：沒有算調整後的表，國家整體等級前後無從得知，列出來反而像是已經改了
    changes: (plan.held ? [] : plan.changes).map((ch) => ({
      iso2: ch.iso2,
      country: ch.country,
      disease: ch.disease,
      ...(ch.area ? { area: ch.area } : {}),
      from: ch.from,
      to: ch.to,
      kind: ch.kind,
      date: ch.date,
      countryLevelFrom: ch.countryLevelFrom,
      countryLevelTo: ch.countryLevelTo,
      ...(ch.summary ? { summary: ch.summary } : {}),
      ...(ch.summaryEn ? { summaryEn: ch.summaryEn } : {}),
      ...(ch.reason ? { reason: ch.reason } : {}),
    })),
    rejected: plan.rejected.map((r) => ({ index: r.index, iso2: r.iso2, country: r.country, disease: r.disease, reasons: r.errors })),
    unchanged: plan.unchanged.map((u) => ({ index: u.index, iso2: u.iso2, country: u.country, disease: u.disease, level: u.from, note: u.note })),
    message: lines.join('\n'),
  };
}

/* ───────── apply ───────── */
/** 寫檔：等級表與事件快照（held／noop 不寫）＋調整紀錄（noop 不寫）。回傳寫了哪些檔 */
export function applyLevelChanges(plan, { snapshotsDir = DEFAULT_SNAPSHOTS_DIR, dry = false } = {}) {
  const wrote = [];
  const recPath = path.join(snapshotsDir, LEVEL_RECORD_FILE);
  if (plan.noop) return { wrote, record: null };
  const prev = readJSON(recPath, null);
  const run = {
    at: plan.now,
    source: 'manual',
    by: plan.by,
    received: plan.received,
    counts: plan.counts,
    held: plan.held ? plan.heldReasons : null,
    changes: plan.held
      ? []
      : plan.changes.map((ch) => ({
          iso2: ch.iso2,
          disease: ch.disease,
          ...(ch.area ? { area: ch.area } : {}),
          from: ch.from,
          to: ch.to,
          kind: ch.kind,
          date: ch.date,
          countryLevelFrom: ch.countryLevelFrom,
          countryLevelTo: ch.countryLevelTo,
          ...(ch.reason ? { reason: ch.reason } : {}),
        })),
    rejected: plan.rejected.map((r) => ({ index: r.index, iso2: r.iso2, disease: r.disease, reasons: r.errors })),
    wroteSnapshot: !plan.held,
  };
  const record = { version: 1, lastRun: run, history: [run, ...(Array.isArray(prev?.history) ? prev.history : [])].slice(0, HISTORY_MAX) };
  if (dry) return { wrote, record };
  fs.mkdirSync(snapshotsDir, { recursive: true });
  if (!plan.held && plan.next) {
    const lp = path.join(snapshotsDir, LEVEL_FILE);
    const ep = path.join(snapshotsDir, EVENTS_FILE);
    fs.writeFileSync(lp, JSON.stringify(plan.next.level, null, 2) + '\n');
    fs.writeFileSync(ep, JSON.stringify(plan.next.events, null, 2) + '\n');
    wrote.push(lp, ep);
  }
  fs.writeFileSync(recPath, JSON.stringify(record, null, 2) + '\n');
  wrote.push(recPath);
  return { wrote, record };
}

function versionMessage(plan, { actor, agent }) {
  const c = plan.counts;
  const head = plan.held
    ? 'data: 旅遊疫情建議等級（後台調整）整批保留，只更新調整紀錄'
    : `data: 旅遊疫情建議等級（後台調整）新增 ${c.new}、調升 ${c.raised}、調降 ${c.lowered}、解除 ${c.lifted}、重發 ${c.renewed}`;
  const lines = [head, '', describeLevelPlan(plan)];
  if (!plan.held) for (const ch of plan.changes) lines.push(`- ${changeLine(ch)}${ch.reason ? `；理由：${oneLine(ch.reason, 120)}` : ''}`);
  lines.push('', 'Source: manual');
  if (agent) lines.push(`AI-Assisted: ${oneLine(agent, 60)}`);
  if (actor)
    lines.push(
      `Changed-by: ${oneLine(actor.name, 60)} (AD: ${actor.account})`,
      `Gateway-Actor: ${oneLine(actor.name, 60)} (AD: ${actor.account})`,
      `Gateway-Auth: ${actor.authMode ?? ''}`,
    );
  return `${lines.join('\n')}\n`;
}

/** 同一時間只有一次寫入 */
let chain = Promise.resolve();
const serial = (fn) => {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
};

/**
 * 調整一批等級。
 * @param {{ changes: any[], dry?: boolean, by?: string|null, actor?: any, agent?: string|null, git?: any, audit?: any, author?: {name:string,email:string},
 *           snapshotsDir?: string, now?: string, today?: string, countries?: object[], diseases?: object[] }} opt
 * @returns {Promise<ReturnType<typeof summarizeLevels> & { dry: boolean, wrote: string[], version: { sha: string|null, unchanged?: boolean }|null }>}
 */
export async function publishLevelChanges(opt) {
  const dir = opt.snapshotsDir ?? DEFAULT_SNAPSHOTS_DIR;
  return serial(async () => {
    const now = opt.now ?? new Date().toISOString();
    const level = readJSON(path.join(dir, LEVEL_FILE), null);
    const events = readJSON(path.join(dir, EVENTS_FILE), null);
    const plan = planLevelChanges({
      level,
      events,
      changes: opt.changes,
      now,
      by: opt.by ?? null,
      ...(opt.today ? { today: opt.today } : {}),
      ...(opt.countries ? { countries: opt.countries } : {}),
      ...(opt.diseases ? { diseases: opt.diseases } : {}),
    });
    const out = summarizeLevels(plan);
    if (opt.dry) return { ...out, dry: true, wrote: [], version: null };

    const applied = applyLevelChanges(plan, { snapshotsDir: dir });
    let version = null;
    if (opt.git && applied.wrote.length) {
      const repoPath = { [LEVEL_FILE]: REPO_PATHS.level, [EVENTS_FILE]: REPO_PATHS.events, [LEVEL_RECORD_FILE]: REPO_PATHS.record };
      const files = applied.wrote.map((p) => ({ path: repoPath[path.basename(p)], content: fs.readFileSync(p, 'utf8') }));
      try {
        await opt.git.ensureReady?.();
        const r = await opt.git.commit({
          branch: opt.git.targetBranch ?? 'main',
          files,
          message: versionMessage(plan, { actor: opt.actor, agent: opt.agent }),
          author: opt.author ?? SERVICE_IDENTITY,
        });
        version = { sha: r?.sha ?? null, ...(r?.unchanged ? { unchanged: true } : {}) };
      } catch (e) {
        opt.audit?.write?.('travel-level-change', { actor: opt.actor ?? null, result: 'error', detail: { reason: 'version-record-failed' } });
        console.error('[travel-levels] 版本紀錄失敗：', e?.message ?? e);
        throw new LevelPublishError(
          500,
          'version_failed',
          '等級表已寫入網站的資料檔，但版本紀錄失敗；請洽資訊室確認後再送一次（同一批再送會顯示「不變」，不會重複調整）',
        );
      }
    }
    opt.audit?.write?.('travel-level-change', {
      actor: opt.actor ?? null,
      result: plan.held ? 'held' : plan.noop ? 'noop' : 'ok',
      detail: {
        ...(opt.agent ? { agent: opt.agent } : {}),
        received: plan.received,
        counts: plan.counts,
        held: plan.held ? plan.heldReasons : null,
        changes: plan.held ? [] : out.changes.map((c) => `${c.iso2}:${c.disease}:${c.from}->${c.to}`),
        version: version?.sha ?? null,
      },
    });
    return { ...out, dry: false, wrote: applied.wrote.map((p) => path.relative(ROOT, p).split(path.sep).join('/')), version };
  });
}
