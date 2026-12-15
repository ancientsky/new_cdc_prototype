// @ts-check
// 第八十七輪：補齊舊站有、新站還沒有的 RSS（規格 FE-32、FE-33、INT-06）。
//
// 1. feeds/diseases/{slug}.xml：每個疾病一個頻道。舊站只有「傳染病介紹」一個大頻道，醫師只想追蹤登革熱卻得收全部；
//    新站內容本來就有 diseases[] 欄位，按疾病切只是換個篩選條件，不需要承辦人多填任何東西。
// 2. feeds/diseases.xml：傳染病介紹（疾病頁有更新時一筆），對應舊站的「傳染病介紹」頻道。
// 3. feeds/en/news.xml、feeds/en/diseases.xml：英文新聞稿與 Health Topics，對應舊站英文版兩個頻道。只收有英文版的內容；
//    機器翻譯的另加 category「Machine translation」，讀者與轉載者分得出來。
// 4. feeds/clarifications.xml：澄清專區，最新 20 則。結構比照現行官網公開的澄清專區 RSS（RSS 2.0、generator、docs、
//    description 為 HTML 放 CDATA），讓衛福部等轉載端改網址就能接；不同的是 link 指到每一則澄清的實際頁面（舊站一律指首頁）。
//
// 這些頻道不進 feed-catalog（訂閱頁的 Email 主題仍是原本 8 個），因為疾病頻道有幾十個，放進 Email 主題會讓表單太長；
// 訂閱頁另闢一段列出（src/templates/public/subscribe.mjs）。
import { config } from '../../site.config.mjs';
import { pathOf } from './governance.mjs';
import { isPublic, nowOf, publicView } from './lanes.mjs';
import { rss, absUrl, xmlEsc } from './emit-seo.mjs';
import { toRfc822 } from './dates.mjs';
import { md } from './markdown.mjs';
import { sortIssues, periodText, REPORT_KINDS } from '../../src/client/report-rules.js';

export const DISEASE_FEED_LIMIT = 30;
export const CLARIFICATION_FEED_LIMIT = 20;
export const REPORT_FEED_LIMIT = 20;
export const reportFeedPath = (slug) => `/feeds/reports/${slug}.xml`;
const TYPE_LABEL = { disease: '疾病頁', news: '新聞稿', letter: '致醫界通函', faq: 'Q&A', document: '文件', clarification: '澄清', vaccine: '疫苗', media: '影音', dataset: '資料集', topic: '專區', publication: '出版品', labtest: '檢驗', service: '申請服務' };
const maxDate = (arr) => arr.filter(Boolean).sort().at(-1) ?? null;

/** 與 governance linkedDiseases／emit-api diseasesOf 同規則 */
function diseasesOf(item) {
  const set = new Set(item.diseases ?? []);
  if (item.disease) set.add(item.disease);
  if (item.type === 'disease') set.add(item.id);
  for (const a of item.articles ?? []) for (const d of a.diseases ?? []) set.add(d);
  for (const id of item.contentIds ?? []) if (String(id).startsWith('disease.')) set.add(id);
  return set;
}
/** 一筆內容在頻道裡的日期：疾病頁看審閱日（內容有確認過才算更新），文件看生效日，其餘看發布日 */
const dateOf = (i) => (i.type === 'disease' ? i.reviewedAt : i.type === 'document' ? (i.effectiveAt ?? i.publishedAt) : i.publishedAt) ?? i.reviewedAt;
const titleOf = (i) => i.title ?? i.question ?? i.claim ?? i.id;

/** 有頻道的疾病：有疾病頁，或至少一筆公開內容掛這個疾病。回傳 [{ master, items }]，依主檔順序 */
export function diseaseFeedRows(fullSite) {
  const site = publicView(fullSite);
  const now = nowOf(site);
  const by = new Map();
  for (const item of site.all) {
    if (!isPublic(item, now) || item.gov?.superseded || item.type === 'migration') continue;
    for (const d of diseasesOf(item)) {
      if (!by.has(d)) by.set(d, []);
      by.get(d).push(item);
    }
  }
  return (site.master.diseases ?? []).filter((m) => by.has(m.id)).map((m) => ({
    master: m,
    items: by.get(m.id).sort((a, b) => String(dateOf(b)).localeCompare(String(dateOf(a))) || a.id.localeCompare(b.id)).slice(0, DISEASE_FEED_LIMIT),
  }));
}
export const diseaseFeedPath = (slug) => `/feeds/diseases/${slug}.xml`;

/** 澄清專區：clarification 型別＋newsType clarification 的新聞，新到舊 */
export function clarificationRows(fullSite) {
  const site = publicView(fullSite);
  const now = nowOf(site);
  const c = site.collections;
  return [...(c.clarifications ?? []), ...(c.news ?? []).filter((n) => n.newsType === 'clarification')]
    .filter((i) => isPublic(i, now))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id))
    .slice(0, CLARIFICATION_FEED_LIMIT);
}

/**
 * 澄清專區頻道。結構比照現行官網公開的澄清專區 RSS（2026-12-15 讀取 https://www.cdc.gov.tw/RSS 所列網址）：
 * channel 有 title／link／description／generator／lastBuildDate／docs；item 有 guid／link／title／description（HTML，CDATA）／pubDate。
 * 衛福部若另有指定欄位（規格 INT-06），只改這個函式。
 */
export function clarificationFeed(fullSite) {
  const rows = clarificationRows(fullSite);
  const cdata = (s) => `<![CDATA[${String(s).replace(/\]\]>/g, ']]]]><![CDATA[>')}]]>`;
  const bodyOf = (i) => md(i.clarificationMarkdown ?? i.bodyMarkdown ?? i.summary ?? '');
  const title = `${config.name} - 中文版 - 澄清專區`;
  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0">
<channel>
  <title>${xmlEsc(title)}</title>
  <link>${xmlEsc(absUrl('/factcheck/'))}</link>
  <description>${xmlEsc(title)}</description>
  <generator>${xmlEsc(config.name)}</generator>
  <language>zh-TW</language>
  <lastBuildDate>${toRfc822(maxDate(rows.map((r) => r.publishedAt)) ?? nowOf(fullSite))}</lastBuildDate>
  <docs>https://www.rssboard.org/rss-specification</docs>
${rows.map((i) => `  <item>
    <guid isPermaLink="false">${xmlEsc(i.id)}</guid>
    <link>${xmlEsc(absUrl(pathOf(i)))}</link>
    <title>${xmlEsc(i.type === 'clarification' ? (i.title ?? `網傳「${i.claim}」`) : i.title)}</title>
    <description>${cdata(bodyOf(i))}</description>
    <pubDate>${toRfc822(i.publishedAt)}</pubDate>
  </item>`).join('\n')}
</channel>
</rss>
`;
}

/** @returns {Record<string, string>} 檔名 → XML */
export function buildExtraFeeds(fullSite) {
  const site = publicView(fullSite);
  const now = nowOf(site);
  const live = (i) => isPublic(i, now);
  const out = {};
  const mName = (id) => site.diseaseMasterById.get(id)?.name ?? id;

  // 1. 每個疾病一個頻道
  for (const { master: m, items } of diseaseFeedRows(fullSite)) {
    out[diseaseFeedPath(m.slug).slice(1)] = rss({
      title: `${config.name}｜${m.name}`, link: absUrl(m.hasPage ? `/diseases/${m.slug}/` : '/diseases/'), self: absUrl(diseaseFeedPath(m.slug)),
      description: `與「${m.name}」有關的新內容：疾病頁更新、新聞稿、致醫界通函、Q&A、指引新版、澄清等（最新 ${DISEASE_FEED_LIMIT} 筆）。`,
      lastBuild: maxDate(items.map(dateOf)) ?? site.today,
      items: items.map((i) => ({ title: titleOf(i), link: absUrl(pathOf(i)), guid: i.id, date: dateOf(i), categories: [TYPE_LABEL[i.newsType === 'letter' ? 'letter' : i.type] ?? i.type], description: i.summary ?? '' })),
    });
  }
  // 2. 傳染病介紹（疾病頁）
  const dpages = (site.collections.diseases ?? []).filter(live).sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt) || a.id.localeCompare(b.id));
  out['feeds/diseases.xml'] = rss({
    title: `${config.name} 傳染病介紹`, link: absUrl('/diseases/'), self: absUrl('/feeds/diseases.xml'), description: '各傳染病介紹頁（八區塊）；權責單位審閱後更新一筆。',
    lastBuild: maxDate(dpages.map((d) => d.reviewedAt)) ?? site.today,
    items: dpages.map((d) => ({ title: d.title, link: absUrl(pathOf(d)), guid: `${d.id}@${d.reviewedAt}`, date: d.reviewedAt, categories: [mName(d.id)], description: d.summary ?? '' })),
  });
  // 3. 英文
  const en = (i) => i.i18n?.en?.title && ['reviewed', 'machine'].includes(i.languages?.en?.status);
  const enCats = (i) => (i.languages?.en?.status === 'machine' ? ['Machine translation'] : []);
  const enNews = (site.collections.news ?? []).filter((n) => live(n) && en(n)).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id)).slice(0, 50);
  out['feeds/en/news.xml'] = rss({
    title: 'Taiwan CDC press releases', link: absUrl('/news/', 'en'), self: absUrl('/feeds/en/news.xml'), language: 'en',
    description: 'Press releases and letters to physicians that have an English version. Items marked "Machine translation" have not been reviewed by staff; the Chinese original prevails.',
    lastBuild: maxDate(enNews.map((n) => n.publishedAt)) ?? site.today,
    items: enNews.map((n) => ({ title: n.i18n.en.title, link: absUrl(pathOf(n), 'en'), guid: n.id, date: n.publishedAt, categories: enCats(n), description: n.i18n.en.summary ?? '' })),
  });
  const enDis = dpages.filter(en);
  out['feeds/en/diseases.xml'] = rss({
    title: 'Taiwan CDC health topics', link: absUrl('/diseases/', 'en'), self: absUrl('/feeds/en/diseases.xml'), language: 'en',
    description: 'Disease pages with an English version; one item each time the owning division reviews the page.',
    lastBuild: maxDate(enDis.map((d) => d.reviewedAt)) ?? site.today,
    items: enDis.map((d) => ({ title: d.i18n.en.title, link: absUrl(pathOf(d), 'en'), guid: `${d.id}@${d.reviewedAt}`, date: d.reviewedAt, categories: enCats(d), description: d.i18n.en.summary ?? '' })),
  });
  // 4. 澄清專區
  out['feeds/clarifications.xml'] = clarificationFeed(fullSite);
  // 5. 第八十九輪：每個定期報告／公開揭露系列一個頻道（最新 20 期）。link 直接指向該期檔案，guid＝系列 id#期別；
  //    舊站沒有這類頻道，醫師想追「疫情監測速訊」只能每週回來看，這是新站新增的便利。
  for (const r of (site.collections.reports ?? []).filter(live)) {
    const issues = sortIssues(r.issues).slice(0, REPORT_FEED_LIMIT);
    const dateOfIssue = (i) => i.publishedAt ?? i.periodEnd ?? `${i.year}-12-31`;
    out[reportFeedPath(r.slug).slice(1)] = rss({
      title: `${config.name}｜${r.title}`, link: absUrl(pathOf(r)), self: absUrl(reportFeedPath(r.slug)),
      description: `${r.summary}（最新 ${REPORT_FEED_LIMIT} 期）`,
      lastBuild: maxDate(issues.map(dateOfIssue)) ?? site.today,
      items: issues.map((i) => ({ title: `${r.title} ${i.label}`, link: /^https?:/.test(i.fileUrl) ? i.fileUrl : absUrl(i.fileUrl), guid: `${r.id}#${i.label}`, date: dateOfIssue(i), categories: [REPORT_KINDS[r.kind] ?? r.kind], description: [periodText(i) && `涵蓋 ${periodText(i)}`, i.note].filter(Boolean).join('；') || r.title })),
    });
  }
  return out;
}

/** 舊站 RSS 網址 → 新頻道（2026-12-15 從現行官網 /RSS、/En/RSS 頁面讀到的實際網址；進 content/migration/legacy-services.json） */
export const LEGACY_RSS = [
  { key: 'rss-press', oldTitle: 'RSS：新聞稿', oldUrl: 'https://www.cdc.gov.tw/RSS/RssXml/Hh094B49-DRwe2RR4eFfrQ?type=1', newPath: '/feeds/news.xml' },
  { key: 'rss-letters', oldTitle: 'RSS：致醫界通函', oldUrl: 'https://www.cdc.gov.tw/RSS/RssXml/khD5i5xbqmYc8zCDhJimNg?type=1', newPath: '/feeds/news.xml' },
  { key: 'rss-diseases', oldTitle: 'RSS：傳染病介紹', oldUrl: 'https://www.cdc.gov.tw/RSS/RssXml/M8GG46VTKYT2o1VJTKvl7A?type=2', newPath: '/feeds/diseases.xml' },
  { key: 'rss-clarifications', oldTitle: 'RSS：澄清專區', oldUrl: 'https://www.cdc.gov.tw/RSS/RssXml/VYgwM0EtOqAhCmd0iJrhfg?type=4', newPath: '/feeds/clarifications.xml' },
  { key: 'rss-en-press', oldTitle: 'RSS (English): Press Releases', oldUrl: 'https://www.cdc.gov.tw/En/RSS/RssXml/sOn2_m9QgxKqhZ7omgiz1A?type=1', newPath: '/feeds/en/news.xml' },
  { key: 'rss-en-topics', oldTitle: 'RSS (English): Health Topics', oldUrl: 'https://www.cdc.gov.tw/En/RSS/RssXml/bg0g_VU_Ysrgkes_KRUDgQ?type=3', newPath: '/feeds/en/diseases.xml' },
  { key: 'rss-index', oldTitle: 'RSS 訂閱說明頁', oldUrl: 'https://www.cdc.gov.tw/RSS', newPath: '/subscribe/' },
];
