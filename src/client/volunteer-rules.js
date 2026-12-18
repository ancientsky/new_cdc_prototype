// 母語志工翻譯校閱（第一百一十三輪；docs/volunteer-translation.md）：純規則，Node（建置、測試、模擬後端）與瀏覽器共用。
//
// 這裡只放「不碰儲存」的規則：
//   1. 切段：把一筆內容某語言的機器翻譯拆成一段一段（欄位或段落），與中文原文配對。
//   2. 機器檢查：數字、連結、粗體、長度、術語——志工送出前、同事核可前都看得到同一份警告。
//   3. 共識：誰校閱、誰複核、意見不同時誰裁決，最後每段採用哪個版本。
//   4. 貢獻度：從「事件紀錄」重算點數與等級。點數只是一種「看法」，原始事實（哪一段、誰、結果）才是存下來的東西——
//      回饋方式還沒決定（業主 2026-12-18），日後改公式只要換 SCORE_VERSION 重算，不用回頭補資料。
//   5. 套用：共識結果寫回內容 JSON（i18n.<lang>、languages.<lang>），交給既有的寫入閘道走送審。
//
// 一級內容（疾病、疫苗、澄清、疫情）志工共識後還要權責單位確認（業主決定 2026-12-18）；二級內容志工共識即可上線。

export const VOL_LANGS = ['en', 'ja', 'tl', 'vi', 'id', 'th'];
export const TIER1_TYPES = ['disease', 'vaccine', 'clarification', 'situation'];
export const STORE_KEY = 'cdc.volunteer.v1';

/** 這些鍵是識別碼、網址、時間碼或旗標，不是要翻譯的文字 */
const SKIP_KEYS = new Set(['machineTranslated', 'machineTranslatedAt', 'machineFields', 'url', 'href', 't', 'key', 'days', 'machineReadable', 'format', 'id', 'slug', 'date', 'icon', 'lang']);
/** 會依空行切成段落的長欄位（Markdown 本文） */
const LONG_RE = /Markdown$|^markdown$/;

/* ───────── 1. 切段 ───────── */

/** 物件裡所有葉節點字串 → [{ path: 'blocks.0.cards.1.text', value }]；跳過 SKIP_KEYS 與像網址的值 */
export function flattenStrings(obj, prefix = '') {
  const out = [];
  if (obj == null) return out;
  if (typeof obj === 'string') { if (prefix && !/^(https?:)?\/[^\s]*$/.test(obj.trim())) out.push({ path: prefix, value: obj }); return out; }
  if (Array.isArray(obj)) { obj.forEach((v, i) => out.push(...flattenStrings(v, prefix ? `${prefix}.${i}` : String(i)))); return out; }
  if (typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (SKIP_KEYS.has(k)) continue;
      out.push(...flattenStrings(v, prefix ? `${prefix}.${k}` : k));
    }
  }
  return out;
}

/**
 * 譯文某路徑對應的中文原文。陣列元素有 key（例如疾病頁 blocks[].key）時依 key 對應、不依位置：
 * 譯文的 blocks 常只翻了其中幾塊（i18n.vi.blocks 只有 symptoms、prevention），依位置配會把「預防」配到「我該怎麼辦」。
 * 模板也是依 key 找譯文（disease.mjs：tr.blocks.find((x) => x.key === b.key)）。
 */
export function sourceAt(item, tr, path) {
  let src = item, t = tr;
  for (const k of String(path).split('.')) {
    if (src == null) return undefined;
    if (Array.isArray(t) && /^\d+$/.test(k)) {
      const el = t[Number(k)];
      src = el && typeof el === 'object' && el.key != null && Array.isArray(src) ? src.find((x) => x?.key === el.key) : src[Number(k)];
      t = el;
    } else { src = src[k]; t = t?.[k]; }
  }
  return src;
}

export function getPath(obj, path) {
  return String(path).split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

/** 不改原物件：回傳設好值的新物件（沿路複製） */
export function setPath(obj, path, value) {
  const keys = String(path).split('.');
  const root = Array.isArray(obj) ? [...obj] : { ...(obj ?? {}) };
  let cur = root;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    const next = cur[k];
    cur[k] = Array.isArray(next) ? [...next] : next && typeof next === 'object' ? { ...next } : (/^\d+$/.test(keys[i + 1]) ? [] : {});
    cur = cur[k];
  }
  cur[keys[keys.length - 1]] = value;
  return root;
}

export const splitParas = (s) => String(s ?? '').split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
export const joinParas = (list) => list.join('\n\n');

/** 給人看的欄位名稱（後台用中文；志工頁的英文介面用 FIELD_LABEL_EN，key＝segment.field） */
export const fieldOf = (path) => String(path).split('.').filter((k) => !/^\d+$/.test(k)).pop() ?? String(path);
export function fieldLabel(path) {
  const last = fieldOf(path);
  return FIELD_LABEL[last] ?? last;
}
const FIELD_LABEL = {
  title: '標題', summary: '摘要', question: '問題', answerMarkdown: '回答', bodyMarkdown: '本文', introMarkdown: '說明', clarificationMarkdown: '澄清說明',
  shareText: '分享文字', claim: '謠言內容', warning: '警示', note: '備註', heading: '小標', text: '內文', if: '情境', markdown: '段落', label: '名稱', q: '問', a: '答',
  incubation: '潛伏期', symptoms: '症狀', transmission: '傳染途徑', prevention: '預防', notify: '通報時限', headline: '主標', subline: '副標',
  transcriptMarkdown: '逐字稿', declText: '聲明', contact: '聯絡方式', fee: '費用', who: '辦理者', series: '系列', basedOnVersionLabel: '依據版本',
};
export const FIELD_LABEL_EN = {
  title: 'Title', summary: 'Summary', question: 'Question', answerMarkdown: 'Answer', bodyMarkdown: 'Body', introMarkdown: 'Introduction', clarificationMarkdown: 'Clarification',
  shareText: 'Share text', claim: 'Rumour', warning: 'Warning', note: 'Note', heading: 'Heading', text: 'Text', if: 'Situation', markdown: 'Paragraph', label: 'Label', q: 'Q', a: 'A',
  incubation: 'Incubation', symptoms: 'Symptoms', transmission: 'Transmission', prevention: 'Prevention', notify: 'Reporting deadline', headline: 'Headline', subline: 'Subline',
  transcriptMarkdown: 'Transcript', declText: 'Statement', contact: 'Contact', fee: 'Fee', who: 'Who', series: 'Series', basedOnVersionLabel: 'Based on version',
};

/**
 * 一筆內容在某語言的校閱段落。
 * 長欄位（…Markdown）若段落數與中文相同就逐段配對；不同就整欄一段（翻譯可能合併或拆段，硬配對會配錯）。
 * @returns {{ key: string, path: string, para: number|null, field: string, label: string, source: string|null, machine: string }[]}
 */
export function segmentsFor(item, lang) {
  const tr = item?.i18n?.[lang];
  if (!tr) return [];
  const segs = [];
  for (const { path, value } of flattenStrings(tr)) {
    const src = sourceAt(item, tr, path);
    const source = typeof src === 'string' ? src : null;
    const last = path.split('.').pop();
    if (LONG_RE.test(last)) {
      const mp = splitParas(value), sp = source == null ? [] : splitParas(source);
      if (mp.length > 1 && mp.length === sp.length) {
        mp.forEach((m, i) => segs.push({ key: `${path}#${i}`, path, para: i, field: fieldOf(path), label: fieldLabel(path), source: sp[i], machine: m }));
        continue;
      }
    }
    segs.push({ key: path, path, para: null, field: fieldOf(path), label: fieldLabel(path), source, machine: value });
  }
  return segs;
}

/** 字數（給時數估算用）：拉丁字母語言算詞、泰文與 CJK 算字／4 */
export function wordCount(s) {
  const t = String(s ?? '');
  const latin = (t.match(/[A-Za-zÀ-ỹ0-9]+/g) ?? []).length;
  const dense = (t.match(/[\u0E00-\u0E7F\u3040-\u30FF\u4E00-\u9FFF]/g) ?? []).length;
  return latin + Math.ceil(dense / 4);
}

/* ───────── 2. 機器檢查（只提示，不擋；醫療文字最危險的是數字錯） ───────── */

const FW = { '０': '0', '１': '1', '２': '2', '３': '3', '４': '4', '５': '5', '６': '6', '７': '7', '８': '8', '９': '9' };
/** 文字裡的數字（全形轉半形、去千分位；「2–12」拆成 2、12） */
export function numbersIn(s) {
  const t = String(s ?? '').replace(/[０-９]/g, (c) => FW[c]).replace(/(\d),(?=\d{3}\b)/g, '$1');
  return (t.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => n.replace(/^0+(?=\d)/, ''));
}
const count = (s, re) => (String(s ?? '').match(re) ?? []).length;

/**
 * @param {{ source: string|null, machine: string, text: string, lang: string, glossary?: object[] }} a
 * @returns {{ code: string, detail?: string }[]}
 */
export function qaCheck({ source, machine, text, lang, glossary = [] }) {
  const w = [];
  const out = String(text ?? '').trim();
  if (!out) { w.push({ code: 'empty' }); return w; }
  if (source != null) {
    const sn = numbersIn(source), tn = numbersIn(out);
    const missing = sn.filter((n) => !tn.includes(n));
    const extra = tn.filter((n) => !sn.includes(n));
    if (missing.length) w.push({ code: 'number-missing', detail: [...new Set(missing)].join('、') });
    if (extra.length) w.push({ code: 'number-extra', detail: [...new Set(extra)].join('、') });
    if (count(source, /\]\(/g) !== count(out, /\]\(/g)) w.push({ code: 'link-count' });
    if (count(source, /\*\*/g) !== count(out, /\*\*/g)) w.push({ code: 'bold-count' });
    for (const g of glossary) {
      const zh = [g['zh-TW'], ...(g.aliases ?? [])].filter(Boolean);
      const want = g[lang === 'id' ? 'id_' : lang];
      if (!want || !zh.some((z) => source.includes(z))) continue;
      if (!out.toLowerCase().includes(String(want).toLowerCase())) w.push({ code: 'term', detail: `${g['zh-TW']} → ${want}` });
    }
  }
  if (machine && out.length < machine.length * 0.4) w.push({ code: 'too-short' });
  return w;
}
export const QA_LABEL = {
  empty: '譯文是空的', 'number-missing': '原文的數字沒出現在譯文', 'number-extra': '譯文多出原文沒有的數字', 'link-count': '連結數量和原文不同',
  'bold-count': '粗體標記數量和原文不同', term: '術語和詞彙主檔的譯名不同（請確認）', 'too-short': '譯文比機器翻譯短很多，可能漏譯',
};

/* ───────── 注意力檢查（gold）：把機器翻譯裡的一個數字改掉，看志工抓不抓得到 ───────── */

/** 有數字的段落才做得出檢查題。seed 決定改哪一個數字（同一段每次相同） */
export function makeGold(machine, seed = 0) {
  const m = [...String(machine ?? '').matchAll(/\d+/g)];
  if (!m.length) return null;
  const hit = m[Math.abs(seed) % m.length];
  const n = Number(hit[0]);
  const wrong = String(n === 0 ? 1 : n < 10 ? n + 2 : n * 2);
  return { text: machine.slice(0, hit.index) + wrong + machine.slice(hit.index + hit[0].length), was: hit[0], wrong };
}
/** 志工有沒有抓到：標成「要修改／不確定」都算抓到（我們要的是「停下來」，不是要志工猜原值） */
export const goldCaught = (verdict) => verdict === 'fix' || verdict === 'unsure';

/* ───────── 3. 共識 ───────── */

/** 任務狀態（一筆內容 × 一種語言＝一個任務） */
export const TASK_STATES = ['open', 'reviewing', 'awaiting-check', 'checking', 'dispute', 'unit-review', 'ready', 'published', 'returned'];
export const STATE_LABEL = {
  open: '待校閱', reviewing: '校閱中', 'awaiting-check': '待複核', checking: '複核中', dispute: '意見不同，待召集人裁決',
  'unit-review': '待權責單位確認（一級內容）', ready: '待上架（二級內容）', published: '已上線', returned: '退回重做',
};
export const LOCK_MS = 48 * 60 * 60 * 1000;

/**
 * 校閱（A）＋複核（B）→ 每段的結論。
 * review[key] = { v: 'ok'|'fix'|'unsure', text? }；check[key] = { v: 'agree'|'edit', text? }
 * 規則：B 同意 ⇒ 採 A 的版本（A 標 ok 就是機器翻譯原文）；B 修改 ⇒ 這段有爭議，交給語言召集人。
 * A 標「不確定」的段落 B 一定要表態（同意＝維持機器翻譯，或給修改版）。
 * @returns {{ final: Record<string,string>, disputes: string[] }}
 */
export function combine(segments, review, check) {
  const final = {}, disputes = [];
  for (const s of segments) {
    const a = review?.[s.key] ?? { v: 'ok' };
    const b = check?.[s.key] ?? { v: 'agree' };
    const aText = a.v === 'fix' && a.text?.trim() ? a.text.trim() : s.machine;
    if (b.v === 'edit' && b.text?.trim() && b.text.trim() !== aText) disputes.push(s.key);
    else final[s.key] = aText;
  }
  return { final, disputes };
}

/** 召集人裁決：choice[key] = 'a' | 'b' | { text } */
export function resolveDisputes(segments, review, check, choice) {
  const { final, disputes } = combine(segments, review, check);
  const left = [];
  for (const key of disputes) {
    const s = segments.find((x) => x.key === key);
    const c = choice?.[key];
    const a = review?.[key]?.v === 'fix' && review[key].text?.trim() ? review[key].text.trim() : s.machine;
    if (c === 'a') final[key] = a;
    else if (c === 'b') final[key] = check[key].text.trim();
    else if (c && typeof c === 'object' && String(c.text ?? '').trim()) final[key] = String(c.text).trim();
    else left.push(key);
  }
  return { final, left };
}

/** 志工共識之後要去哪：一級內容→權責單位確認；二級→待上架 */
export const afterConsensus = (type) => (TIER1_TYPES.includes(type) ? 'unit-review' : 'ready');

/* ───────── 4. 貢獻度 ───────── */

export const SCORE_VERSION = '2026-12-v1';
/** 每種事件幾點。一級內容（醫療）乘 2：同樣一段，看錯的代價比較高，看對的價值也比較高 */
export const POINTS = { reviewed: 1, 'fix-kept': 3, 'fix-overruled': 0, checked: 1, 'check-caught': 2, resolved: 2, 'gold-caught': 2, 'gold-missed': -3, published: 0, session: 0 };
export const TIER1_MULTIPLIER = 2;

/** 等級：L0 新手（未過入門測驗）→ L1 校閱 → L2 複核（看過一定量、準確）→ L3 語言召集人（由同事指派） */
export const LEVELS = [
  { level: 0, label: '新手', can: ['review'] }, // 新手也能校閱：每份校閱本來就一定有人複核，新手的第一份同時是入門測驗（抓到注意力檢查＝升 L1）
  { level: 1, label: '校閱志工', can: ['review'] },
  { level: 2, label: '複核志工', can: ['review', 'check'] },
  { level: 3, label: '語言召集人', can: ['review', 'check', 'resolve'] },
];
export const L2_RULE = { segments: 30, accuracy: 0.85, goldRate: 0.8, golds: 3 };

/**
 * 從事件紀錄算一位志工的貢獻。事件：{ at, vid, kind, lang, tier: 1|2, words?, minutes?, taskId? }
 * accuracy＝修改被採用 /（被採用＋被推翻）；goldRate＝抓到的注意力檢查 / 全部。
 */
export function contribution(events, vid) {
  const mine = events.filter((e) => e.vid === vid);
  const n = (k) => mine.filter((e) => e.kind === k).length;
  let points = 0, words = 0, minutes = 0;
  const byLang = {};
  for (const e of mine) {
    const p = (POINTS[e.kind] ?? 0) * (e.tier === 1 && POINTS[e.kind] > 0 ? TIER1_MULTIPLIER : 1);
    points += p;
    words += e.words ?? 0;
    minutes += e.minutes ?? 0;
    if (e.lang) byLang[e.lang] = (byLang[e.lang] ?? 0) + p;
  }
  const kept = n('fix-kept'), over = n('fix-overruled'), gc = n('gold-caught'), gm = n('gold-missed');
  return {
    vid, version: SCORE_VERSION, points: Math.max(0, points), segments: n('reviewed'), checks: n('checked'), fixesKept: kept, fixesOverruled: over,
    caughtInCheck: n('check-caught'), resolved: n('resolved'), goldCaught: gc, goldMissed: gm,
    accuracy: kept + over ? kept / (kept + over) : null, goldRate: gc + gm ? gc / (gc + gm) : null,
    words, minutes: Math.round(minutes), hours: Math.round(minutes / 6) / 10, byLang, published: n('published'),
  };
}

/** 依貢獻算出「夠不夠升 L2」；L3 只能由同事指派（appointed），不會自動升 */
export function levelFor(c, { passedOnboarding = false, appointed = false } = {}) {
  if (appointed) return 3;
  if (!passedOnboarding) return 0;
  const ok = c.segments >= L2_RULE.segments && (c.accuracy ?? 1) >= L2_RULE.accuracy && (c.goldCaught + c.goldMissed) >= L2_RULE.golds && (c.goldRate ?? 0) >= L2_RULE.goldRate;
  return ok ? 2 : 1;
}
export const can = (level, action) => (LEVELS[level]?.can ?? []).includes(action);

/** 志願服務時數的「候選值」：實際投入分鐘數，但每段最多算 5 分鐘（防止開著頁面不動也一直累積） */
export const capMinutes = (minutes, segments) => Math.max(0, Math.min(Number(minutes) || 0, segments * 5));

/* ───────── 5. 套用：共識結果寫回內容 ───────── */

/**
 * @param {object} item 內容 JSON（不會被改動）
 * @param {string} lang
 * @param {Record<string,string>} final  段落 key → 採用的譯文
 * @param {{ date: string, reviewer: string, sourceHash?: string|null }} meta  reviewer 只寫志工代號（V-0012），不寫姓名或信箱（個資不進 Git）；
 *   sourceHash＝志工校閱時中文原文的雜湊（建置時算的 item.sourceHash）：中文之後再改，治理規則 R5 就會把這份譯文標成「過期」
 */
export function applyFinal(item, lang, final, { date, reviewer, sourceHash = null }) {
  const segs = segmentsFor(item, lang);
  let tr = { ...item.i18n[lang] };
  const byPath = new Map();
  for (const s of segs) {
    if (!byPath.has(s.path)) byPath.set(s.path, []);
    byPath.get(s.path).push(s);
  }
  for (const [path, list] of byPath) {
    const texts = list.map((s) => final[s.key] ?? s.machine);
    tr = setPath(tr, path, list[0].para == null ? texts[0] : joinParas(texts));
  }
  delete tr.machineTranslated; delete tr.machineTranslatedAt; delete tr.machineFields;
  return {
    ...item,
    i18n: { ...item.i18n, [lang]: tr },
    languages: { ...item.languages, [lang]: { status: 'reviewed', reviewedAt: date, reviewer, ...(sourceHash ? { sourceHash } : {}) } },
  };
}

/** 段落有沒有被改（給差異畫面與貢獻判定用） */
export const changedKeys = (segments, final) => segments.filter((s) => final[s.key] != null && final[s.key] !== s.machine).map((s) => s.key);

/* ───────── 6. AI 回譯（給權責單位看的中文；寫入閘道 POST /api/gateway/ai/back-translate） ───────── */
// 為什麼要回譯：權責單位（例如急性傳染病組）多半不懂越南文或泰文，沒辦法直接判斷志工改的譯文對不對。
// 回譯成中文、並請模型逐段指出「和中文原文意思不同的地方」，同事只要看中文就能確認「數字、對象、該做的事」沒有被改掉。
// 回譯只是輔助：模型自己也會錯，所以畫面上同時列出機器檢查（數字、連結）與原文，核可的責任仍在同事。

export const BACK_MAX_SEGMENTS = 60;
export const BACK_SYSTEM_PROMPT = [
  '你協助台灣疾病管制署的同事確認外語譯文。每一段會給你「中文原文」與「譯文」。',
  '請把譯文逐字忠實翻回繁體中文（不要潤飾、不要參考原文補字），再比對原文，列出意思不同的地方。',
  '特別注意：數字與單位、時間（天、週、小時）、對象（年齡、族群、資格）、否定與條件（要／不要、才、除非）、藥名與疫苗名、該做的事。',
  '語氣、語序、用字不同但意思相同，不要列。沒有差異就回空陣列。只回 JSON。',
].join('\n');
export const BACK_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'backTranslation', 'differences'], properties: { key: { type: 'string' }, backTranslation: { type: 'string' }, differences: { type: 'array', items: { type: 'string' } } } } } },
};
/** @param {{ lang: string, segments: { key: string, source: string|null, text: string }[] }} a */
export function backUserText({ lang, segments }) {
  return [`譯文語言：${lang}`, ...segments.map((s) => `### ${s.key}\n中文原文：${s.source ?? '（無對應欄位）'}\n譯文：${s.text}`)].join('\n\n');
}
/** 模型輸出清理：只留送去的 key，字數截斷 */
export function cleanBack(json, keys) {
  const want = new Set(keys);
  const items = Array.isArray(json?.items) ? json.items : [];
  return items.filter((x) => want.has(x?.key)).map((x) => ({ key: x.key, backTranslation: String(x.backTranslation ?? '').slice(0, 4000), differences: (Array.isArray(x.differences) ? x.differences : []).slice(0, 8).map((d) => String(d).slice(0, 200)) }));
}

/* ───────── 7. 同事端權限（後台 /admin/volunteers/） ───────── */
// 一級內容：只有「權責單位」的複核者（科長）能確認——業主決定 2026-12-18，內容總編輯（公關室）也不能代替權責單位。
// 二級內容：內容總編輯（公關室）或權責單位的複核者都可以上架。
// 志工名冊（指派召集人、停權）：內容總編輯、平台管理。
/** @param {{ roles?: string[], unit?: string }|null} s  後台工作階段 @param {{ tier: number, owner?: string|null }} task */
export function canStaffDecide(s, task) {
  const roles = s?.roles ?? [];
  const ownerReviewer = roles.includes('reviewer') && !!task.owner && s?.unit === task.owner;
  if (task.tier === 1) return ownerReviewer;
  return ownerReviewer || roles.includes('chief-editor');
}
export const canManageVolunteers = (s) => (s?.roles ?? []).some((r) => r === 'chief-editor' || r === 'platform');
/** 代為裁決（召集人還沒選出來、或召集人都參與過這個任務時）：與二級上架同一群人 */
export const canStaffResolve = (s, task) => canStaffDecide(s, { ...task, tier: 2 });
