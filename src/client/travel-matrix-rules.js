// @ts-check
// 旅遊疫情建議等級的「矩陣」規則（第九十一輪，規格 BE-01、INT-08、GOV-04、MIG-11）：
// 後台批次編輯（src/client/admin/travel-levels.js）、建置輸出的開放資料 CSV（scripts/lib/emit-api.mjs）、驗證（scripts/lib/validate.mjs）共用。
//
// 為什麼抽成純函式：同一張等級表有三個讀者——後台畫格子、CSV 給民眾與旅行社下載、閘道寫入前的機器把關；
// 「某國某病現在是幾級、分區是哪裡」只要有一份算法，三邊就不會各說各話。
// 寫入仍然只走 scripts/lib/travel-level-publish.mjs（plan → gate → apply），這裡不做任何寫入判斷以外的事。

export const LEVEL_SHORT = { 0: '無', 1: '第一級', 2: '第二級', 3: '第三級' };
export const LEVEL_SHORT_EN = { 0: 'None', 1: 'Level 1', 2: 'Level 2', 3: 'Level 3' };
export const KIND_LABEL = { new: '新增', raised: '調升', lowered: '調降', lifted: '解除', renewed: '重發' };

/** 等級表（country-epid-level.json 的 data）攤平成一列一項建議 */
export function levelRows(level, countries = []) {
  const byIso = new Map(countries.map((c) => [c.iso2, c]));
  const out = [];
  for (const r of level?.data ?? []) {
    const c = byIso.get(r.ISO2);
    for (const d of r.Diseases ?? []) {
      const code = Number(d.LevelCode) || 0;
      if (!code) continue;
      out.push({
        iso2: r.ISO2 ?? '', country: r.Country ?? c?.name ?? '', countryEn: r.CountryEn ?? c?.nameEn ?? '', region: r.Region ?? c?.region ?? '',
        disease: d.Disease ?? '', area: d.Area ?? '', level: code, startDate: d.StartDate ?? '', summary: d.Summary ?? '', summaryEn: d.SummaryEn ?? '',
        background: d.Background === true,
      });
    }
  }
  return out.sort((a, b) => a.iso2.localeCompare(b.iso2) || a.disease.localeCompare(b.disease, 'zh-Hant') || a.area.localeCompare(b.area, 'zh-Hant'));
}

const cell = (v) => {
  // CSV 公式注入（OWASP）：以 = + - @ tab CR 開頭的文字前置單引號；與院所名單 CSV 同規則
  const s = v == null ? '' : typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (header, rows) => `﻿${[header.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))].join('\r\n')}\r\n`;

/** 現行等級 CSV（UTF-8 BOM，Excel 直接開）。欄名中英並列，方便旅行社與國外使用者 */
export const LEVELS_CSV_HEADER = ['ISO2', '國家 Country', 'Country (EN)', '區域 Region', '疾病 Disease', '分區 Area', '等級 Level', '發布日 Start date', '說明 Summary', 'Summary (EN)', '全球背景提醒 Background'];
export function levelsCsv(rows) {
  return csv(LEVELS_CSV_HEADER, rows.map((r) => [r.iso2, r.country, r.countryEn, r.region, r.disease, r.area, r.level, r.startDate, r.summary, r.summaryEn, r.background ? 'Y' : '']));
}

/** 變化事件 CSV（近 400 天；新增／調升／調降／解除／重發） */
export const EVENTS_CSV_HEADER = ['日期 Date', 'ISO2', '國家 Country', 'Country (EN)', '疾病 Disease', '分區 Area', '變化 Change', '原等級 From', '新等級 To', '說明 Summary'];
export function eventsCsv(events) {
  return csv(EVENTS_CSV_HEADER, (events?.data ?? []).map((e) => [e.date, e.ISO2, e.Country, e.CountryEn ?? '', e.Disease, e.Area ?? '', `${KIND_LABEL[e.kind] ?? e.kind ?? ''}${e.kind ? ` ${e.kind}` : ''}`, e.from ?? '', e.to ?? e.LevelCode ?? '', e.Summary ?? '']));
}

/** 等級表裡出現過的疾病（依出現國家數多到少），後台的疾病選單用 */
export function diseasesInLevels(level) {
  const n = new Map();
  for (const r of level?.data ?? []) for (const d of r.Diseases ?? []) n.set(d.Disease, (n.get(d.Disease) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hant')).map(([name, count]) => ({ name, count }));
}

/**
 * 某疾病的現況：iso2 → [{ code, area, start, summary, summaryEn }]（同一國可能有全國＋分區多筆）
 * @param {any} level @param {string} disease @param {(a: string, b: string) => boolean} [same] 疾病名稱是否同一種（預設全等）
 */
export function matrixFor(level, disease, same = (a, b) => a === b) {
  const m = new Map();
  for (const r of level?.data ?? []) {
    const list = (r.Diseases ?? []).filter((d) => same(d.Disease, disease)).map((d) => ({ code: Number(d.LevelCode) || 0, area: d.Area ?? '', start: d.StartDate ?? '', summary: d.Summary ?? '', summaryEn: d.SummaryEn ?? '', background: d.Background === true }));
    if (list.length) m.set(r.ISO2, list);
  }
  return m;
}

/** 群組成員（不在國家主檔的忽略） */
export function groupMembers(regions, groupId, countries) {
  const g = (regions?.groups ?? []).find((x) => x.id === groupId);
  if (!g) return [];
  const iso = new Set(countries.map((c) => c.iso2));
  return g.members.filter((m) => iso.has(m));
}

/** 某國的一級行政區（沒有就空陣列） */
export const subdivisionsOf = (regions, iso2) => regions?.subdivisions?.[iso2] ?? [];

/** 主檔檢查：群組成員要在國家主檔、群組 id 不重複、行政區代碼以國碼開頭且不重複、名稱不重複 */
export function travelRegionProblems(regions, countries) {
  const out = [];
  const iso = new Set((countries ?? []).map((c) => c.iso2));
  const ids = new Set();
  for (const g of regions?.groups ?? []) {
    if (ids.has(g.id)) out.push(`群組 ${g.id} 重複`);
    ids.add(g.id);
    const miss = (g.members ?? []).filter((m) => !iso.has(m));
    if (miss.length) out.push(`群組 ${g.id} 的成員 ${miss.join('、')} 不在國家主檔`);
    const dup = (g.members ?? []).filter((m, i, a) => a.indexOf(m) !== i);
    if (dup.length) out.push(`群組 ${g.id} 的成員 ${[...new Set(dup)].join('、')} 重複`);
  }
  for (const [cc, list] of Object.entries(regions?.subdivisions ?? {})) {
    if (!iso.has(cc)) out.push(`行政區的國碼 ${cc} 不在國家主檔`);
    const codes = new Set(), names = new Set();
    for (const s of list) {
      if (!String(s.code).startsWith(`${cc}-`)) out.push(`${cc} 的行政區代碼 ${s.code} 要以「${cc}-」開頭`);
      if (codes.has(s.code)) out.push(`${cc} 的行政區代碼 ${s.code} 重複`);
      if (names.has(s.name)) out.push(`${cc} 的行政區名稱「${s.name}」重複`);
      codes.add(s.code);
      names.add(s.name);
    }
  }
  return out;
}

/**
 * 後台選好的國家＋表單 → 閘道 changes[]（POST /api/gateway/travel-levels 的格式）
 * @param {string[]} isoList @param {{ disease: string, level: number, summary?: string, summaryEn?: string, reason?: string, area?: string, startDate?: string }} f
 */
export function buildChanges(isoList, f) {
  const pick = (k) => (typeof f[k] === 'string' && f[k].trim() ? { [k]: f[k].trim() } : {});
  return [...new Set(isoList)].map((iso2) => ({ iso2, disease: f.disease, level: f.level, ...pick('area'), ...pick('summary'), ...pick('summaryEn'), ...pick('reason'), ...pick('startDate') }));
}

/**
 * 不連閘道也能先看的試算（後台送出前的即時預覽；正式判斷仍以閘道 dry run 為準）
 * @returns {{ iso2: string, from: number, to: number, kind: string|null, locked: boolean }[]}
 */
export function previewChanges(matrix, isoList, to, area = '') {
  return [...new Set(isoList)].map((iso2) => {
    const list = matrix.get(iso2) ?? [];
    const cur = list.find((x) => x.area === area) ?? (area ? null : list[0] ?? null);
    const from = cur?.code ?? 0;
    const locked = from === 3 || to === 3;
    const kind = locked ? null : from === to ? (to ? 'renewed' : null) : !from ? 'new' : !to ? 'lifted' : to > from ? 'raised' : 'lowered';
    return { iso2, from, to, kind, locked };
  });
}
