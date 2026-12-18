// 站台設定。所有 agent 從這裡取語言、basePath、網址；不要在其他地方硬編。
/** 表單端點的環境變數覆寫（第三十輪）：FORM_{KEY}_ENDPOINT、FORM_{KEY}_MODE；沒設 mode 時有 endpoint ＝ post、沒有 ＝ mock */
function formEnv(key) {
  const endpoint = (process.env[`FORM_${key}_ENDPOINT`] ?? '').trim();
  return { endpoint, mode: (process.env[`FORM_${key}_MODE`] ?? '').trim() || (endpoint ? 'post' : 'mock') };
}
export const config = {
  name: '衛生福利部疾病管制署',
  nameShort: '疾管署',
  nameEn: 'Taiwan Centers for Disease Control',
  // GitHub Pages 專案頁：https://ancientsky.github.io/new_cdc_prototype/
  // 本機預覽：BASE_PATH='' node scripts/build.mjs
  basePath: (process.env.BASE_PATH ?? '/new_cdc_prototype').replace(/\/$/, ''),
  siteUrl: process.env.SITE_URL ?? 'https://ancientsky.github.io',
  // 第二十三輪（ARCHITECTURE 26.1）：站台模式。prototype（預設）＝公開示範站：每頁 noindex、robots.txt 全擋、每頁頂端「非官方原型」橫幅；
  // production＝正式站：SITE_MODE=production 建置才拿掉上述三項，robots.txt 改用 AI 政策版（附錄 H）。原型版 robots 另輸出 robots.production.txt 供對照。
  mode: process.env.SITE_MODE === 'production' ? 'production' : 'prototype',
  // 第六十三輪（Issue #141）：內部站（後台頁＋寫入閘道）的網域，例 https://staff.example.gov.tw（只寫網域，不帶路徑與結尾斜線）。
  // 預設空字串＝後台與公開頁同一個網域（原型、或正式站由同事用的反向代理把 /admin/ 與 /api/gateway/ 轉到內部站）。
  // 有設定 ⇒ 公開頁上所有 /admin/… 連結（頁尾「同事修改這頁」、後台入口）都改成這個網域的絕對網址（scripts/lib/render.mjs 的 url()）。
  // 正式建置會把 admin/ 從公開產物搬到 dist-internal/（scripts/lib/dist-profile.mjs；docs/attack-surface.md、docs/deploy.md §30）。
  adminOrigin: (process.env.ADMIN_ORIGIN ?? '').trim(),
  // 現行官網（來源連結、legacyUrls 用）
  legacyOrigin: 'https://www.cdc.gov.tw',
  openDataOrigin: 'https://data.cdc.gov.tw',
  // 疫苗及流感藥劑地圖：原型一律導向改良版 vaxmap-next（深連結：#g=flu|covid|pcv|antiviral&city=…&lang=en…）
  vaxmapUrl: 'https://ancientsky.github.io/vaxmap-next/',
  vaxmapInfoUrl: 'https://ancientsky.github.io/vaxmap-next/info.html',
  // 第五十七輪：登革熱地圖（概念原型、非官方站；docs/denguemap-integration.md）。深連結走 hash：#/map|clusters|vector|trends|imported|about?county=64000&type=local；
  // 英文 lang=en（地圖只有中、英）；嵌入模式 ?embed=1&theme=light&lang=zh|en。資料檔每 3 小時更新：建置前 fetch-data 先抓 Pages 版，抓不到再抓 raw（同一份 git 檔）。
  denguemapUrl: 'https://ancientsky.github.io/denguemap/',
  denguemapDataUrl: 'https://ancientsky.github.io/denguemap/data/',
  denguemapRawDataUrl: 'https://raw.githubusercontent.com/ancientsky/denguemap/main/public/data/',
  // 小卡的新鮮度門檻（小時）：manifest.generatedAt 距建置時間超過此值 ⇒ 不顯示數字（與資料目錄 daily 容許 2 天對齊）
  denguemapMaxAgeHours: 48,
  // 第八十輪（docs/map-integration.md §2）：疫苗地圖的院所＋庫存快照（hospitals.json）。建置前 fetch-data --vaxmap 先抓 Pages 版、再抓 data 分支 raw 版，
  // 白名單驗證後切成 v1/vaccine-sites/summary.json 與每縣市一檔，疫苗頁「附近接種點」讀它。
  // 新鮮度門檻 36 小時＝vaxmap freshness.yml 的門檻、資料目錄 twice-daily：超過就收起清單、只留地圖按鈕（不顯示舊庫存）。
  vaxmapDataUrl: 'https://ancientsky.github.io/vaxmap-next/data/hospitals.json',
  vaxmapRawDataUrl: 'https://raw.githubusercontent.com/ancientsky/vaxmap-next/data/hospitals.json',
  vaxmapMaxAgeHours: 36,
  // 第七十八輪：短網址（docs/shortlinks.md）。host＝印在單張與 QR code 上的網域；轉址目標一律是 siteOrigin()＋新站路徑
  // （正式站 SITE_URL=https://www.cdc.gov.tw、BASE_PATH='' ⇒ https://www.cdc.gov.tw/diseases/dengue/）。
  // allowedHosts：站外網址（target.url）只准轉到這些網域，防開放轉址；'*.gov.tw'＝任何 gov.tw 子網域。
  shortlinks: { host: 'at.cdc.gov.tw', allowedHosts: ['cdc.gov.tw', '*.gov.tw'] },
  hotline: '1922',
  hotlineIntl: '+886-800-001922',
  defaultLang: 'zh-TW',
  // 七語：繁中為正本語言；其他語言依內容 languages[lang].status 決定是否渲染
  get isPrototype() { return this.mode !== 'production'; },
  // 正式官網（原型橫幅導向用）
  officialUrl: 'https://www.cdc.gov.tw/',
  // 第六十輪（Issue #128）：security.txt（RFC 9116）。contact 為機關資安通報信箱（mailto: 或 https:// 網址），
  // 原型不知道實際信箱，故為 null；null 時 security.txt 退回聯絡頁網址，正式上線前須由資訊室填入（docs/deploy.md 10.4）。
  security: { contact: null, policyPath: '/policy/security/', contactFallbackPath: '/contact/' },
  langs: [
    { code: 'zh-TW', label: '繁體中文', dir: 'ltr', path: '' },
    { code: 'en', label: 'English', dir: 'ltr', path: '/en' },
    { code: 'ja', label: '日本語', dir: 'ltr', path: '/ja' },
    { code: 'tl', label: 'Tagalog', dir: 'ltr', path: '/tl' },
    { code: 'vi', label: 'Tiếng Việt', dir: 'ltr', path: '/vi' },
    { code: 'id', label: 'Bahasa Indonesia', dir: 'ltr', path: '/id' },
    { code: 'th', label: 'ไทย', dir: 'ltr', path: '/th' },
  ],
  // 一級內容：這些型別的非中文版本必須 reviewed 才渲染該語言頁
  tier1Types: ['disease', 'vaccine', 'clarification', 'situation'],
  // 六任務入口
  tasks: [
    { key: 'symptoms', label: '有症狀怎麼辦', sub: '症狀對照 · 該不該就醫 · 附近資源' },
    { key: 'vaccines', label: '疫苗與預防接種', sub: '我該打什麼 · 哪裡打 · 接種時程' },
    { key: 'travel', label: '出國與入境', sub: '目的地疫情等級 · 行前準備 · 旅遊醫學門診' },
    { key: 'situation', label: '現在的疫情', sub: '即時態勢 · 趨勢圖 · 地圖' },
    { key: 'rumor', label: '謠言查證', sub: '貼上訊息查真假 · 可轉傳的官方澄清' },
    { key: 'data', label: '開放資料與統計', sub: '資料集 · 統計查詢 · API' },
  ],
  // AI 揭露（臺北市指引：揭露廠商與生成方式）
  ai: {
    defaultMode: 'extractive', // extractive | llm
    modelDisclosure: '預設為抽取式整理（不使用生成模型）；啟用 LLM 模式時顯示供應商與模型名稱',
    llmProvider: 'Anthropic',
    llmModel: 'claude-sonnet-5-5',
    llmModels: ['claude-sonnet-5-5', 'claude-opus-5-5'], // 答案頁下拉可選；第二十三輪起由頁面 data 屬性帶給 llm.js，不在程式寫死
  },
  // 第三十三輪（ARCHITECTURE §39、guide-staff §37）：新聞稿／通函發布超過幾個月視為「歷史資料」（頁首加註、答案降權、搜尋可排除）
  consistency: {
    newsHistoricalMonths: 12,
    // 第一百零八輪（ARCHITECTURE §108）：出版品、疫情報導文章（紀錄型，不再更新）出版超過幾個月標「歷史資料」
    recordHistoricalMonths: 12,
  },
  // 第八輪（ARCHITECTURE 16.1）：檔案資產（content/assets/{content-id}/ → dist/files/{content-id}/，公開網址 /files/{content-id}/{file}）
  // 超限、副檔名不在清單、檔數超過 maxFiles ⇒ 建置失敗（scripts/lib/assets.mjs）。後台上架包預檢也讀這裡（site.config.assets）。
  assets: {
    maxBytes: {
      pdf: 20 * 1024 * 1024, // PDF 與文件類（docx、odt、md、ics 比照）
      image: 2 * 1024 * 1024, // png、jpg、jpeg、webp、svg
      data: 50 * 1024 * 1024, // csv、json、xlsx
    },
    allowedExt: ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'svg', 'csv', 'json', 'xlsx', 'docx', 'odt', 'md', 'ics'],
    maxFiles: 30, // 一筆內容最多幾個檔
    altMaxLength: 150,
  },
  // 第三十輪（#55）：表單端點。報名、署長信箱、電子報訂閱的個資不進 Git、也不進本站：endpoint 有值且 mode 為 post ⇒ 頁面直接 POST 到機關的個資表單系統；
  // endpoint 空字串 ⇒ 沿用原型模擬（報名存瀏覽器、署長信箱 mailto／複製、電子報瀏覽器或本機模擬後端）。
  // 署長信箱另有 mode:'link'＋petitionUrl：直接連到機關既有的陳情系統（建議做法，不必另建收件系統）。
  // 建置時可用環境變數覆寫（FORM_CAREERS_APPLY_ENDPOINT／_MODE 等）；端點的來源會自動加進 CSP 的 connect-src 與 form-action（scripts/lib/forms.mjs、emit-headers.mjs）。
  // receiver＝收件單位（頁面的個資蒐集告知會寫出來）。契約、保存期限與誰要確認什麼：docs/deploy.md 第 13 節。
  forms: {
    careersApply: { ...formEnv('CAREERS_APPLY'), receiver: 'unit.personnel' },
    directorMailbox: { ...formEnv('DIRECTOR_MAILBOX'), receiver: 'unit.secretariat', petitionUrl: process.env.FORM_DIRECTOR_MAILBOX_PETITION_URL ?? '' },
    newsletter: { ...formEnv('NEWSLETTER'), receiver: 'unit.pr' },
    // 第八十三輪：疫苗地圖「院所資訊有誤回報」（/vaccines/sites/report/）。不收個資，只收院所代碼＋錯誤類型＋說明。
    // 收件單位：Yulun 2026-12-15 決定「先由資訊室收」。日後改由轄區衛生局或業務組室收，只要改 receiver（頁面告知跟著變）
    // 與 FORM_SITE_REPORT_ENDPOINT（送到哪個系統），不必改程式。理由與流程：docs/map-integration.md §2.3。
    siteReport: { ...formEnv('SITE_REPORT'), receiver: 'unit.it' },
    // 第九十四輪：線上申請（docs/online-apply.md）。收件單位依業務推定，待各單位確認；救濟申請實際由接種所在地衛生局受理，receiver 寫彙辦的急性傳染病組。
    archivesApply: { ...formEnv('ARCHIVES_APPLY'), receiver: 'unit.secretariat' },
    vicpApply: { ...formEnv('VICP_APPLY'), receiver: 'unit.acute-infectious' },
    vicpStatus: { ...formEnv('VICP_STATUS'), receiver: 'unit.acute-infectious' },
    mailboxSurvey: { ...formEnv('MAILBOX_SURVEY'), receiver: 'unit.secretariat' },
  },
  // 第四十一輪：智慧問答（/ask/）查詢紀錄——找出「常被問、卻答不出來」的問題，好補詞彙與內容。完整說明：docs/ask-log.md。
  // mode：mock（預設；只在本機開發伺服器 http://localhost 上送到同源 /api/ask-log 模擬後端，寫進 .local/ask-log/，GitHub Pages 原型站不送）
  //       post（正式：送到 endpoint，必須是 https；來源自動加進 CSP connect-src）｜off（完全不記錄）。
  // 環境變數：ASK_LOG_MODE、ASK_LOG_ENDPOINT、ASK_LOG_RETENTION_DAYS（原始紀錄保存天數，預設 90）。設定矛盾（post 沒 endpoint 等）建置時報錯。
  // 第九十四輪（INT-17）：GA4 與同意模式。GA4_MEASUREMENT_ID 沒設 ⇒ 不輸出任何統計程式；設了 ⇒ 先顯示同意橫幅，同意後才載入 gtag.js。
  // ANALYTICS_CONSENT_DEMO=on ⇒ 只顯示橫幅給同事看（不載入任何東西）。scripts/lib/analytics.mjs、docs/online-apply.md §5。
  analytics: { ga4Id: (process.env.GA4_MEASUREMENT_ID ?? '').trim(), consentDemo: (process.env.ANALYTICS_CONSENT_DEMO ?? '').trim() },
  askLog: {
    mode: (process.env.ASK_LOG_MODE ?? '').trim() || ((process.env.ASK_LOG_ENDPOINT ?? '').trim() ? 'post' : 'mock'),
    endpoint: (process.env.ASK_LOG_ENDPOINT ?? '').trim(),
    retentionDays: process.env.ASK_LOG_RETENTION_DAYS ? Number(process.env.ASK_LOG_RETENTION_DAYS) : 90,
  },
  // 第七十九輪：WebMCP 唯讀工具試行（docs/webmcp.md §7）。Chrome／Edge 目前以 origin trial 試行，正式或示範站要讓一般使用者的瀏覽器啟用，
  // 頁面要帶 <meta http-equiv="origin-trial" content="token">。token 由 repo 擁有者到各瀏覽器的 origin trial 網站以「網域」註冊取得（每個瀏覽器、每個網域各一個，有到期日）。
  // token 不是秘密（本來就寫在公開的 HTML 裡），可以直接寫在這裡，或在建置環境設 WEBMCP_OT_TOKENS（多個用逗號分隔）。
  // 空陣列（預設）＝不輸出 meta；本機測試改用 chrome://flags/#enable-webmcp-testing，不需要 token。
  // 示範站 token（2026-12-14 由 repo 擁有者註冊，origin https://ancientsky.github.io）：Chrome 到期 2027-03-30、Edge 到期 2027-01-28（UTC）。只對這個網域有效，自架或正式網域要另行註冊。
  webmcp: {
    originTrialTokens: [
      'Asa9JWb4+q0lXMKGJlyI2FLIcRn4EoUGsBpeihkQ2Cs9DZo2rPEMwYNo25jig7AemtBxXRQNTfwVZBX6v3dvdAIAAABUeyJvcmlnaW4iOiJodHRwczovL2FuY2llbnRza3kuZ2l0aHViLmlvOjQ0MyIsImZlYXR1cmUiOiJXZWJNQ1AiLCJleHBpcnkiOjE4MDYzNjQ4MDB9',
      // Edge
      'A/hLYCx+5Zr/zDsPykdRS71rt0grI43rYEh7W8zchpQHGs8gwhpTV/6szJcUAZCzBiam8o5jaZ8iGDvGiItwKvUAAABUeyJvcmlnaW4iOiJodHRwczovL2FuY2llbnRza3kuZ2l0aHViLmlvOjQ0MyIsImZlYXR1cmUiOiJXZWJNQ1AiLCJleHBpcnkiOjE4MDExMjk5MzN9',
      ...(process.env.WEBMCP_OT_TOKENS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    ],
  },
  licenses: {
    allowed: ['OGDL-1.0', 'CC0-1.0', 'CC-BY-4.0'],
    labels: {
      'OGDL-1.0': '政府資料開放授權條款第 1 版',
      'CC0-1.0': 'CC0 1.0 公眾領域貢獻宣告',
      'CC-BY-4.0': 'CC BY 4.0',
    },
  },
};

export function siteOrigin() {
  return `${config.siteUrl}${config.basePath}`;
}
