// 第一百零二輪：採購公告自動同步（docs/tender-sync.md）。本檔只有純函式（無 I/O），Node 與測試共用。
//
// 來源有兩條，解析的是同一種文字——政府電子採購網招標公告的「文字列印」版（每行「[欄位名稱]值」）：
//   (1) 政府電子採購網（正式上線用）：依機關名稱查招標公告列表 → 每案的 searchTenderDetail?method=text 頁 → 去掉 HTML 標籤得到文字。
//   (2) 現行官網「採購公告」列表（過渡期與沙箱用）：秘書室把上面那一頁「列印成 PDF」貼上去；抓 PDF、抽文字，內容與 (1) 相同。
// 為什麼解析「文字列印」而不是爬一般網頁版面：文字列印頁是採購網給人列印存檔用的固定格式，欄位名稱就是法定公告欄位，
// 版面改版也最少；而且 (1)(2) 兩條來源能共用同一支解析器、同一組測試。
//
// 個資：公告裡有承辦人姓氏稱謂（沈小姐）與公務電子郵件。結構化欄位只留單位與總機分機（與手動建檔規則相同，guide-staff §17.2），
// 「附加說明」原文保留給廠商看，但把「X小姐／X先生」遮成「○小姐」、刪掉電子郵件。完整原文仍在採購網與 PDF。

/** 民國日期（115/12/16、115/12/16 17:00）→ { date: '2026-12-16', time: '17:00' | null } */
export function rocToISO(s) {
  const m = String(s ?? '').match(/(\d{2,3})\s*\/\s*(\d{1,2})\s*\/\s*(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m) return null;
  const y = Number(m[1]) + 1911;
  const pad = (n) => String(n).padStart(2, '0');
  return { date: `${y}-${pad(m[2])}-${pad(m[3])}`, time: m[4] ? `${pad(m[4])}:${m[5]}` : null };
}

// 頁首、頁尾（瀏覽器列印加上的日期時間、「文字列印」、網址與頁碼）
const NOISE_RES = [
  /^\s*\d{4}\/\d{1,2}\/\d{1,2}\s+[上下]午\s*\d{1,2}:\d{2}\s+文字列印\s*$/,
  /^\s*列印時間[:：]/,
  /^\s*https?:\/\/\S*pcc\.gov\.tw\S*.*\d+\s*\/\s*\d+\s*$/,
  /^\s*註[:：]\s*◎/,
];
// pdf.js 從這批 PDF 抽出的「⽂⽇⾦」是康熙部首（U+2F00 區）、「⺠」是部首補充（U+2E80 區），不是一般漢字；
// 不換回來的話「[預算⾦額]」對不到「預算金額」。不對整段做 NFKC：那會把全形「，（）：」也換成半形，中文排版變難看。
const RADICAL_SUPPLEMENT = { '⺠': '民', '⻄': '西', '⻑': '長', '⻝': '食', '⻘': '青', '⺟': '母', '⻣': '骨', '⻤': '鬼', '⻢': '馬', '⻆': '角', '⻌': '辶', '⺁': '厂', '⺅': '亻', '⺮': '竹', '⻊': '足' };
export function normalizeCjk(s) {
  return String(s ?? '').normalize('NFC').replace(/[\u2F00-\u2FDF]/g, (c) => c.normalize('NFKC')).replace(/[\u2E80-\u2EFF]/g, (c) => RADICAL_SUPPLEMENT[c] ?? c).replace(/\u00a0/g, ' ');
}
const LABEL_RE = /^\s*\[([^\]]+)\]\s*(.*)$/;

/**
 * 「文字列印」文字 → { kind, announcedAt, fields: Map<label, string>, pkPmsMain }。
 * 不以「[」開頭的行是上一個欄位的續行（多行的資格摘要、附加說明、受理單位清單）。
 */
export function parseTenderText(text) {
  const raw = normalizeCjk(text).replace(/\r/g, '').replace(/\f/g, '\n').replace(/\u00a0/g, ' ');
  const lines = raw.split('\n');
  const fields = new Map();
  let kind = null;
  let announcedAt = null;
  let pkPmsMain = null;
  let cur = null;
  for (const line of lines) {
    const pk = line.match(/pkPmsMain=([A-Za-z0-9%=_-]+)/);
    if (pk && !pkPmsMain) pkPmsMain = decodeURIComponent(pk[1]);
    if (NOISE_RES.some((re) => re.test(line))) continue;
    const t = line.trim();
    if (!t) continue;
    const lb = line.match(LABEL_RE);
    if (lb) {
      cur = lb[1].trim();
      const v = lb[2].trim();
      fields.set(cur, fields.has(cur) && !v ? fields.get(cur) : v);
      continue;
    }
    if (!fields.size) {
      // 欄位之前：公告種類（「公開招標公告」「公開取得報價單或企劃書公告」…）與公告日
      const ad = t.match(/^公告日\s*[:：]?\s*(\d\S*)/);
      if (ad) { announcedAt = rocToISO(ad[1])?.date ?? null; continue; }
      if (/公告$/.test(t) && t.length <= 40) { kind = t; continue; }
      continue;
    }
    if (cur) fields.set(cur, (fields.get(cur) ? `${fields.get(cur)}\n` : '') + t);
  }
  return { kind, announcedAt, fields, pkPmsMain };
}

/** 採購網招標方式 → 本站 method 列舉（原文另存 pcc.tenderWay） */
export function mapMethod(s) {
  const v = String(s ?? '');
  if (/共同供應契約/.test(v)) return '共同供應契約';
  if (/限制性招標/.test(v)) return '限制性招標';
  if (/公開取得/.test(v)) return '公開取得報價或企劃書';
  if (/公開招標/.test(v)) return '公開招標';
  return null;
}
/** 採購網決標方式 → 本站 awardRule 列舉；對不上（如「參考最有利標精神」）回 null，原文另存 pcc.awardRuleText */
export function mapAwardRule(s) {
  const v = String(s ?? '').trim();
  if (/複數決標/.test(v)) return '複數決標';
  if (/^準用最有利標/.test(v)) return '準用最有利標';
  if (/^最有利標/.test(v)) return '最有利標';
  if (/^最低標/.test(v)) return '最低標';
  return null;
}
export function mapCategory(s) {
  const m = String(s ?? '').match(/^(財物|勞務|工程)類/);
  return m ? m[1] : null;
}
const yes = (s) => (s == null ? null : /^是/.test(String(s).trim()) ? true : /^否/.test(String(s).trim()) ? false : null);
const money = (s) => { const m = String(s ?? '').replace(/,/g, '').match(/(\d+)\s*元/); return m ? Number(m[1]) : null; };

/** 遮承辦人姓氏稱謂、刪電子郵件（公告原文本來就公開，但本站結構化資料比照手動建檔規則不放承辦人姓名） */
export function maskPersonal(s) {
  return String(s ?? '')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '（電子郵件略）')
    .replace(/[\u4e00-\u9fff](小姐|先生|女士)/g, '○$1');
}

/** 單位名稱「預防醫學辦公室/秘書室」→ 需求單位 id（units 主檔名稱比對；找不到就回秘書室） */
export function requestingUnitOf(unitText, units = []) {
  const parts = String(unitText ?? '').split(/[/／]/).map((s) => s.trim()).filter(Boolean);
  const first = parts.find((p) => p !== '秘書室') ?? parts[0];
  const hit = units.find((u) => u.name === first || u.name?.['zh-TW'] === first);
  return hit?.id ?? 'unit.secretariat';
}

/** 「1. 廠商登記或設立之證明\n 投標廠商之基本資格…\n 1. 具公司登記」→ 條列（第一層編號為一項，下層併入） */
export function qualificationsOf(s) {
  const out = [];
  for (const line of String(s ?? '').split('\n').map((x) => x.trim()).filter(Boolean)) {
    const top = line.match(/^(\d+)\.\s*(.+)$/);
    if (top && (!out.length || Number(top[1]) === out.length + 1) && !(out.length && out.at(-1).nested)) out.push({ text: top[2], nested: false });
    else if (out.length) { out.at(-1).text += `${/[：:]$/.test(out.at(-1).text) ? '' : '；'}${line.replace(/^\d+\.\s*/, '')}`; out.at(-1).nested = /[：:]$/.test(line) ? true : out.at(-1).nested; }
  }
  return out.map((x) => x.text.replace(/；$/, ''));
}

/** 案號 → slug（小寫英數、連字號） */
export const slugOfTenderNo = (no) => String(no ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || null;

export const PCC_DETAIL_BASE = 'https://web.pcc.gov.tw/tps/QueryTender/query/searchTenderDetail';
export const pccDetailUrl = (pk) => (pk ? `${PCC_DETAIL_BASE}?pkPmsMain=${encodeURIComponent(pk)}` : null);

/**
 * 解析結果 → 本站 tender 項目（schemas/tender.json）。缺必要欄位（案號、案名、截止投標、預算）回 { error }。
 * @param {ReturnType<typeof parseTenderText>} parsed
 * @param {{ units?: object[], syncedFrom: 'pcc'|'cdc-pdf', syncedAt: string, pdfUrl?: string|null, sourceUrl?: string|null, listedAt?: string|null }} opts
 */
export function toTenderItem(parsed, { units = [], syncedFrom, syncedAt, pdfUrl = null, sourceUrl = null, listedAt = null } = {}) {
  const f = parsed.fields;
  const g = (k) => (f.has(k) ? f.get(k) : null);
  const tenderNo = g('標案案號')?.trim();
  const title = g('標案名稱')?.replace(/\n/g, '').trim();
  const deadline = rocToISO(g('截止投標'));
  const budget = money(g('預算金額'));
  const announced = parsed.announcedAt ?? rocToISO(g('機關自定公告日'))?.date ?? listedAt;
  const missing = [!tenderNo && '標案案號', !title && '標案名稱', !deadline && '截止投標', budget == null && '預算金額', !announced && '公告日'].filter(Boolean);
  if (missing.length) return { error: `缺欄位：${missing.join('、')}`, tenderNo: tenderNo ?? null, title: title ?? null };
  const opening = rocToISO(g('開標時間'));
  const method = mapMethod(g('招標方式'));
  const category = mapCategory(g('標的分類'));
  const slug = slugOfTenderNo(tenderNo);
  const unitText = g('單位名稱') ?? '';
  const procUnit = unitText.split(/[/／]/).map((s) => s.trim()).filter(Boolean).at(-1) ?? '秘書室';
  const phone = (g('聯絡電話') ?? '').replace(/\s+/g, ' ').trim();
  const ebid = yes(g('是否提供電子投標'));
  const deposit = g('是否須繳納押標金');
  const pccUrl = sourceUrl ?? pccDetailUrl(parsed.pkPmsMain) ?? 'https://web.pcc.gov.tw/';
  const contract = g('履約期限')?.replace(/\n/g, '').trim() || null;
  const status = g('招標狀態')?.trim() || null;
  const kind = parsed.kind ?? null;
  const facts = {
    syncedFrom, syncedAt, ...(pdfUrl ? { pdfUrl } : {}), ...(parsed.pkPmsMain ? { pkPmsMain: parsed.pkPmsMain } : {}),
    noticeKind: kind, tenderWay: g('招標方式')?.trim() || null, awardRuleText: g('決標方式')?.trim() || null, tenderStatus: status,
    subject: g('標的分類')?.trim() || null, amountLevel: g('採購金額級距')?.trim() || null, legalBasis: g('依據法條')?.trim() || null,
    agencyUnit: unitText || null, deadlineTime: deadline.time, openingTime: opening?.time ?? null,
    openingPlace: g('開標地點') ? maskPersonal(g('開標地點').replace(/\n/g, '')) : null,
    eBid: ebid, eDocs: yes(g('是否提供電子領標')), docFeeNtd: money(g('總計')),
    deposit: deposit ? deposit.replace(/\n/g, '').trim() : null, depositRequired: yes(deposit),
    performanceBond: g('是否須繳納履約保證金') ? g('是否須繳納履約保證金').replace(/\n/g, '').trim() : null,
    bidLanguage: g('投標文字')?.replace(/\n/g, '').trim() || null,
    bidDeliveryPlace: g('收受投標文件地點') ? maskPersonal(g('收受投標文件地點').replace(/\n/g, '')) : null,
    deliveryPlace: g('履約地點')?.trim() || null,
    qualifications: qualificationsOf(g('廠商資格摘要')),
    notes: g('附加說明') ? maskPersonal(g('附加說明')).split('\n').join('') : null,
    multipleAward: yes(g('是否複數決標')), englishNotice: yes(g('是否刊登英文公告')),
    // 第一百一十五輪：更正公告帶「[更正序號]」（第幾次更正）；「[新增公告傳輸次數]」是同一份公告重新傳輸的次數，更正時不一定變（LA115031 實例兩者都是 01）。
    // 同案原公告與更正公告同一天出現時，依公告日 → 更正序號 → 傳輸次數分新舊
    correctionNo: Number(g('更正序號')) || null,
    transmissionNo: Number(g('新增公告傳輸次數')) || null,
  };
  for (const k of Object.keys(facts)) if (facts[k] == null || (Array.isArray(facts[k]) && !facts[k].length)) delete facts[k];
  const item = {
    id: `tender.${announced}-${slug}`,
    type: 'tender',
    title,
    owner: 'unit.secretariat',
    steward: '秘書室採購承辦人',
    publishedAt: announced,
    reviewedAt: announced,
    reviewPeriodMonths: 0,
    status: 'published',
    audience: ['public', 'professional'],
    sensitivity: 'public',
    license: 'OGDL-1.0',
    aiWhitelist: { requested: true }, // tender 型別已在白名單 allowedTypes（治理委員會核定）；採購網法定公告可供智慧問答引用
    languages: { 'zh-TW': { status: 'source' } },
    summary: summaryOf({ title, method: facts.tenderWay ?? method, category, budget, deadline, opening }),
    keywords: ['採購公告', ...(category ? [`${category}採購`] : []), tenderNo],
    slug,
    requestingUnit: requestingUnitOf(unitText, units),
    tenderNo,
    method: method ?? '公開招標',
    ...(mapAwardRule(g('決標方式')) ? { awardRule: mapAwardRule(g('決標方式')) } : {}),
    budgetNtd: budget,
    category: category ?? '勞務',
    announcedAt: announced,
    deadlineAt: deadline.date,
    ...(opening ? { openingAt: opening.date } : {}),
    pccUrl,
    ...(contract ? { contractPeriod: contract } : {}),
    contact: `疾管署${procUnit}：${phone || '（02）2395-9825'}`,
    ...(pdfUrl ? { attachments: [{ label: '招標公告（政府電子採購網列印版 PDF）', url: pdfUrl, format: 'PDF', machineReadable: false }] } : {}),
    note: '本筆由同步程式自政府電子採購網招標公告產生（docs/tender-sync.md）；正式招標文件、投標與決標以政府電子採購網為準。',
    pcc: facts,
  };
  return { item };
}

function summaryOf({ title, method, category, budget, deadline, opening }) {
  const b = budget >= 10000 ? `${(budget / 10000).toLocaleString('zh-TW', { maximumFractionDigits: 1 })} 萬元` : `${budget.toLocaleString('zh-TW')} 元`;
  const d = deadline.date.replace(/^(\d{4})-0?(\d+)-0?(\d+)$/, '$1 年 $2 月 $3 日');
  return `${category ? `${category}採購，` : ''}${method ?? '招標'}，預算 ${b}，${d}${deadline.time ? ` ${deadline.time}` : ''} 截止投標${opening ? `，${opening.date.replace(/^\d{4}-0?(\d+)-0?(\d+)$/, '$1 月 $2 日')}${opening.time ? ` ${opening.time}` : ''} 開標` : ''}。`;
}

/* ───────── 列表頁 ───────── */

/** HTML 開始標籤的屬性 → Map（名稱小寫；值可用雙引號、單引號或不加引號；順序不限；值做 HTML entity 解碼） */
export function tagAttrs(tag) {
  const out = new Map();
  for (const m of String(tag).replace(/^<\s*[a-z0-9]+/i, '').matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    out.set(m[1].toLowerCase(), decodeEntities(m[2] ?? m[3] ?? m[4] ?? ''));
  }
  return out;
}

export const CDC_ORIGIN = 'https://www.cdc.gov.tw';
// 現行官網附件路徑：2026-12-17 是 /Uploads/files/，2026-12-24 起改成 /uploads/files/（issue #277）。只認這個目錄、只認 .pdf，大小寫都接受
const CDC_PDF_PATH = /^\/uploads\/files\/[^/?#]+\.pdf$/i;
const CORRECTION_RE = /^[（(]\s*更正公告\s*[）)]\s*/;

/**
 * 現行官網採購公告列表 → [{ pdfUrl, fileName, tenderNo, title, listedAt, correction }]
 * 第一百一十五輪（issue #277）：原本的固定 regex 寫死 `href="/Uploads/files/…" title="…"`（大小寫與屬性順序都寫死），官網把路徑改成小寫後
 * 一連四天解析 0 筆。改成逐個 `<a>` 讀屬性：不依屬性順序與大小寫、title 先解碼 HTML entity；網址保留官網實際的 href（不自行改寫），
 * 但必須是同源（www.cdc.gov.tw）`/uploads/files/*.pdf`，其他連結一律不收。
 * 檔名前綴「（更正公告）」⇒ correction:true、案號照樣取得；同案原公告與更正公告都會列出，由 latestPerTender 依公告日留新的。
 */
export function parseCdcBulletinList(html, base = CDC_ORIGIN) {
  const out = [];
  const seen = new Set();
  const src = String(html);
  for (const m of src.matchAll(/<a\b[^>]*>/gi)) {
    const attrs = tagAttrs(m[0]);
    const href = attrs.get('href');
    if (!href) continue;
    let url;
    try { url = new URL(href, base); } catch { continue; }
    if (url.origin !== CDC_ORIGIN || !CDC_PDF_PATH.test(url.pathname) || url.search || url.hash) continue;
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    const end = src.indexOf('</a>', m.index + m[0].length);
    const body = end === -1 ? '' : src.slice(m.index + m[0].length, end);
    const raw = (attrs.get('title') ?? '').replace(/\(另開新視窗\)\s*$/, '').trim();
    const correction = CORRECTION_RE.test(raw);
    const fileName = raw.replace(CORRECTION_RE, '');
    const no = fileName.match(/^([A-Za-z0-9-]+)_/)?.[1] ?? null;
    const ym = body.match(/icon-year["'][^>]*>\s*(\d{4})\s*-\s*(\d{1,2})\s*</);
    const dd = body.match(/icon-date["'][^>]*>\s*(\d{1,2})\s*</);
    const title = decodeEntities((body.match(/JQdotdotdot["'][^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    const pad = (n) => String(n).padStart(2, '0');
    out.push({ pdfUrl: url.href, fileName: raw, tenderNo: no, title, listedAt: ym && dd ? `${ym[1]}-${pad(ym[2])}-${pad(dd[1])}` : null, correction });
  }
  return out;
}

/** 政府電子採購網查詢結果頁 → 各案「文字列印」網址（pkPmsMain 去重）。版面未經實測（沙箱連不到採購網），只認網址樣式。 */
/**
 * 採購網基本查詢結果 → [{ pkPmsMain, url, tenderNo?, title?, seq?, announcedAt?, deadlineAt? }]
 * 第一百零六輪（2026-12-17 實際取得列表頁，tests/fixtures/pcc-tenders/pcc-list.html）：結果表格 table#tpam，每列連到
 * `/prkms/urlSelector/common/tpam?pk=<base64>`（不是 pkPmsMain=），案名由頁面腳本 `pageCode2Img("…")` 畫出來（純文字裡沒有）。
 * pk 與文字列印頁的 pkPmsMain 是同一個值（都是案件主鍵的 base64），所以照樣組出 searchTenderDetail?pkPmsMain=…&method=text。
 * 列表欄位（案號、傳輸次數、公告日、截止投標）留給同案去重與記錄用；完整欄位仍以文字列印頁為準。
 */
export function parsePccList(html) {
  const src = String(html);
  const seen = new Set();
  const out = [];
  const add = (pk, extra = {}) => {
    if (!pk || seen.has(pk)) return;
    seen.add(pk);
    out.push({ pkPmsMain: pk, url: `${PCC_DETAIL_BASE}?pkPmsMain=${encodeURIComponent(pk)}&method=text`, ...extra });
  };
  const table = /<table[^>]*id="tpam"[^>]*>([\s\S]*?)<\/table>/i.exec(src)?.[1];
  if (table) {
    for (const row of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const pk = /tpam\?pk=([A-Za-z0-9%=_+\/-]+)/.exec(row[1])?.[1];
      if (!pk) continue;
      const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
      const text = (c) => decodeEntities(String(c ?? '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      add(decodeURIComponent(pk), {
        tenderNo: /^\s*([A-Za-z0-9-]+)/.exec(text(cells[2]))?.[1] ?? null,
        title: /pageCode2Img\("([^"]*)"\)/.exec(cells[2] ?? '')?.[1] ?? null,
        seq: Number(text(cells[3])) || null,
        announcedAt: rocToISO(text(cells[6]))?.date ?? null,
        deadlineAt: rocToISO(text(cells[7]))?.date ?? null,
      });
    }
  }
  // 舊版／其他頁面：直接帶 pkPmsMain= 的連結
  for (const m of src.matchAll(/pkPmsMain=([A-Za-z0-9%=_-]+)/g)) add(decodeURIComponent(m[1]));
  return out;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? all));
}
/** 採購網「文字列印」HTML → 每行一段的純文字（區塊元素與 <br> 換行），給 parseTenderText */
export function htmlToText(html) {
  return decodeEntities(String(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h\d|table|section)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ')
    .replace(/<[^>]+>/g, ''))
    .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trimEnd()).join('\n');
}

/* ───────── 快照合併 ───────── */

export const KEEP_DAYS_AFTER_DEADLINE = 400; // 截止後保留天數（之後從快照移除；決標資訊仍以採購網為準）
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);

/**
 * 舊快照 + 這次抓到的 → 新快照資料。依案號比對：同案號以新的為準（採購網更正、展延會改日期）；
 * 列表上已經沒有的舊案（等標期過了，秘書室從官網列表撤下）保留，讓「已截止／已開標」頁籤還看得到，截止逾 KEEP_DAYS_AFTER_DEADLINE 天才移除。
 * 同案號的「第二次公告」（流標後重新招標）在採購網是同一案號，這裡也是覆蓋為最新一次公告。
 */
/**
 * 第一百零六輪：同一次抓取裡同案號出現多次（採購網近 30 天查詢會同時列出原公告與更正公告）⇒ 只留公告日最新的一筆；
 * 公告日相同時留後面那筆（列表較後出現者）。不去重的話 mergeSnapshot 會讓「列表排在後面的那筆」蓋掉前面的，順序一反就變成舊公告蓋新公告。
 */
export function latestPerTender(items = []) {
  const key = (x) => [String(x.announcedAt ?? ''), Number(x.pcc?.correctionNo ?? 0), Number(x.pcc?.transmissionNo ?? 0)];
  const newer = (a, b) => { const ka = key(a); const kb = key(b); for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] > kb[i]; return false; };
  const byNo = new Map();
  for (const x of items) {
    const old = byNo.get(x.tenderNo);
    if (!old || newer(x, old)) byNo.set(x.tenderNo, x);
  }
  return [...byNo.values()];
}

export function mergeSnapshot(prev = [], fresh = [], { today }) {
  const byNo = new Map(prev.map((x) => [x.tenderNo, x]));
  const changes = { added: [], updated: [], kept: 0, pruned: [] };
  for (const x of fresh) {
    const old = byNo.get(x.tenderNo);
    if (!old) changes.added.push(x.tenderNo);
    else if (JSON.stringify(stripVolatile(old)) !== JSON.stringify(stripVolatile(x))) {
      changes.updated.push(x.tenderNo);
      // 案件第一次出現的公告日決定 id／網址，之後的更正公告不換網址
      x.id = old.id; x.publishedAt = old.publishedAt; x.announcedAt = old.announcedAt <= x.announcedAt ? old.announcedAt : x.announcedAt;
      x.reviewedAt = x.pcc?.syncedAt?.slice(0, 10) ?? x.reviewedAt;
      if (old.deadlineAt !== x.deadlineAt) (x.pcc ??= {}).previousDeadlineAt = old.deadlineAt;
    } else { Object.assign(x, { id: old.id, publishedAt: old.publishedAt, announcedAt: old.announcedAt, reviewedAt: old.reviewedAt, pcc: { ...x.pcc, syncedAt: old.pcc?.syncedAt ?? x.pcc?.syncedAt } }); }
    byNo.set(x.tenderNo, x);
  }
  const freshNos = new Set(fresh.map((x) => x.tenderNo));
  const out = [];
  for (const x of byNo.values()) {
    if (!freshNos.has(x.tenderNo)) {
      if (x.deadlineAt && addDays(x.deadlineAt, KEEP_DAYS_AFTER_DEADLINE) < today) { changes.pruned.push(x.tenderNo); continue; }
      changes.kept++;
    }
    out.push(x);
  }
  out.sort((a, b) => String(b.announcedAt).localeCompare(String(a.announcedAt)) || String(a.tenderNo).localeCompare(String(b.tenderNo)));
  return { data: out, changes };
}
const stripVolatile = (x) => ({ ...x, id: null, publishedAt: null, reviewedAt: null, announcedAt: null, pcc: { ...x.pcc, syncedAt: null, previousDeadlineAt: null } });

/**
 * 建置時：content/tenders（秘書室手動建檔）＋ 快照（同步）。同案號 ⇒ 合成一筆：
 *  - 官方事實（日期、預算、招標方式、案名、pcc 欄位、採購網連結）以同步為準——採購網展延、更正後本站跟著改，不會停在手打的舊日期；
 *  - 秘書室補的白話內容（summary、scope、specialTerms、i18n、keywords、award、manualStatus、amendments、attachments…）以手動檔為準；
 *  - id、網址沿用手動檔（已對外的網址不變）。
 * 沒有手動檔的同步案件直接上架。回傳新陣列，並在合併的項目標 pcc.mergedWith（手動檔 id）。
 */
export const OFFICIAL_FIELDS = ['title', 'tenderNo', 'method', 'category', 'budgetNtd', 'announcedAt', 'deadlineAt', 'openingAt', 'pccUrl', 'contractPeriod', 'pcc'];
export function mergeSyncedTenders(contentItems = [], synced = []) {
  const byNo = new Map(contentItems.filter((x) => x.tenderNo).map((x) => [x.tenderNo, x]));
  const used = new Set();
  const out = [];
  for (const s of synced) {
    const manual = byNo.get(s.tenderNo);
    if (!manual) { out.push({ ...s }); continue; }
    used.add(manual);
    const merged = { ...s, ...manual };
    for (const k of OFFICIAL_FIELDS) if (s[k] !== undefined) merged[k] = s[k];
    merged.attachments = [...(manual.attachments ?? []), ...(s.attachments ?? []).filter((a) => !(manual.attachments ?? []).some((b) => b.url === a.url))];
    merged.pcc = { ...s.pcc, mergedWith: manual.id };
    Object.defineProperty(merged, '__manual', { value: manual, enumerable: false }); // 後台編輯表單要編的是手動檔本身
    out.push(merged);
  }
  return [...contentItems.filter((x) => !used.has(x)), ...out];
}

/**
 * 第一百一十五輪（issue #277）：同步狀態給頁面、API、RSS。只看快照自己記的時間（不看建置時間、不看示範時鐘）：
 * 最近一次嘗試失敗 ⇒ stale（資料可能缺新公告）。建置成功不代表資料新鮮，所以「建置時間」不拿來當資料時間。
 * @returns {null | { source, lastSuccessAt, lastAttemptAt, lastAttemptOk, reason, consecutiveFailures, stale }}
 */
export function tenderSyncStatus(meta) {
  if (!meta || !meta.source) return null;
  const a = meta.lastLiveAttempt ?? {};
  const ok = a.ok !== false;
  return {
    source: meta.source,
    lastSuccessAt: meta.lastSuccessAt ?? meta.fetchedAt ?? null,
    lastAttemptAt: a.at ?? meta.fetchedAt ?? null,
    lastAttemptOk: ok,
    reason: ok ? null : a.reason ?? null,
    consecutiveFailures: ok ? 0 : Math.max(1, meta.consecutiveFailures ?? 1),
    stale: !ok,
  };
}
