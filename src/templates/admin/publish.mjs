// /admin/publish/ 上架新內容＋預處理（規格 6.5、wireframe 第 5 頁）。互動邏輯在 src/client/admin/publish.js 與 preprocess.js。
import fs from 'node:fs';
import { html, raw } from '../../../scripts/lib/render.mjs';
import { config } from '../../../site.config.mjs';
import { pageHead, dataScript, adminMeta, unitOptions, DEFAULT_UNIT, LANGS } from './_partials.mjs';
import { TYPES as PP_TYPES, LANGS as PP_LANGS, normalizeLimits, normalizeLanes, URGENT_TYPES } from '../../client/admin/preprocess.js';
export { layout } from './_layout.mjs';

const TYPES = PP_TYPES.map((t) => [t.value, t.label]);
const CAPTION_LANGS = PP_LANGS;
const WHO = ['民眾', '醫療院所', '研究者', '地方衛生局', '學校與托育機構', '長照與安養機構', '出國旅客', '新聞媒體'].map((l) => [l, l]);
const LABS = [['cdc-lab', '疾管署實驗室'], ['certified-lab', '認可檢驗機構'], ['hospital-lab', '醫院檢驗室'], ['regional-lab', '區管中心實驗室']];
const TASKS = [['symptoms', '有症狀怎麼辦'], ['vaccines', '疫苗與預防接種'], ['travel', '出國與入境'], ['situation', '現在的疫情'], ['rumor', '謠言查證'], ['data', '開放資料與統計']];

// 第一百零九輪（ChatGPT Dot #260，WCAG 2.5.3）：可存取名稱要「以看得到的字開頭」，語音控制使用者說「按 H2」「按 1. 清單」才叫得到；
// 原本名稱是「標題 2」「編號清單」，與按鈕上的 H2、1. 清單 不相符（axe label-content-name-mismatch）。說明放在可見字後面。
const TOOLS = [
  ['h2', 'H2', 'H2 標題 2'], ['h3', 'H3', 'H3 標題 3'], ['bold', '<b>B</b>', '粗體（Ctrl+B）'], ['italic', '<i>I</i>', '斜體（Ctrl+I）'],
  ['ul', '• 清單', '• 清單（項目符號）'], ['ol', '1. 清單', '1. 清單（編號）'], ['link', '連結', '連結（Ctrl+K）'], ['table', '表格', '插入表格 3×3'],
  ['image', '圖片', '插入圖片'], ['quote', '引用', '引用'], ['hr', '—', '分隔線'], ['undo', '復原', '復原'],
];
// 檔案資產上限：優先用 site.config.assets（Y1 擁有），沒有就用 §16.1 預設。client 端另可被 window.CDC_ASSETS_LIMITS 覆寫。
const LIM = normalizeLimits(config.assets);
const MBS = { pdf: Math.round(LIM.pdfBytes / 1048576), image: Math.round(LIM.imageBytes / 1048576), data: Math.round(LIM.dataBytes / 1048576) };
const ASSET_ACCEPT = LIM.extensions.map((e) => `.${e}`).join(',');

// 發布車道（第九輪，ARCHITECTURE §17.1）：建置時把 content/governance/lanes.json 內嵌成頁面資料；檔案不存在或壞掉就用契約預設值。
function readLanes() {
  try { return normalizeLanes(JSON.parse(fs.readFileSync(new URL('../../../content/governance/lanes.json', import.meta.url), 'utf8'))); } catch { return normalizeLanes(null); }
}

export function pages() { return [{ path: '/admin/publish/', props: {}, noindex: true }]; }
export function meta() { return adminMeta('上架新內容', 'publish', ['/assets/js/admin/publish.js']); }

export function render(ctx) {
  const { site } = ctx;
  const LANES = readLanes();
  const EM = LANES.lanes.emergency;
  const docs = site.collections.documents;
  const families = [...new Set(docs.map((d) => d.family))].map((f) => {
    const vs = docs.filter((d) => d.family === f).sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt));
    return { family: f, title: vs[0].title.replace(/（.*版）$/, ''), versions: vs.map((v) => ({ id: v.id, version: v.version, effectiveAt: v.effectiveAt, isCurrent: !!v.gov?.isCurrent, title: v.title, url: `${config.siteUrl}${config.basePath}/documents/${String(v.id).replace(/^[a-z]+\./, '')}/` })) };
  });
  const data = {
    today: site.today,
    units: site.master.units.filter((u) => u.publishes !== false).map((u) => ({ id: u.id, name: u.name })),
    reviewPeriods: site.master.reviewPeriods,
    vaccinesMaster: site.master.vaccines,
    diseaseMaster: site.master.diseases.map((d) => ({ id: d.id, slug: d.slug, name: d.name, nameEn: d.nameEn, legalCategory: d.legalCategory, notifyWithinHours: d.notifyWithinHours ?? null })),
    catalog: site.all.map((i) => ({ id: i.id, type: i.type, title: i.title, owner: i.owner })),
    siteBase: `${config.siteUrl}${config.basePath}`,
    families,
    assetsLimits: LIM,
    licenses: config.licenses?.allowed ?? [],
    lanes: LANES,
    urgentTypes: URGENT_TYPES,
    unitNames: Object.fromEntries(site.master.units.map((u) => [u.id, u.name])),
  };
  return html`
${pageHead({
    title: '上架新內容：預處理與送複核',
    what: '承辦人貼上中文正本，系統在瀏覽器內做「上架預處理」：抽關鍵字與實體、擬摘要、抽結構化欄位、檢查與主檔／現行版的一致性、列出多語術語鎖定。結果全部是建議，需人工確認後才送複核。第二輪新增八種型別：影音（必填依據正本與逐字稿，對逐字稿做反向稽核）、專區、申請服務、出版品、檢驗項目、研究計畫、人才招募、採購公告。',
    flow: '承辦人在此產出符合 schemas/ 的 content JSON → 放進 content/ 並開 Pull Request → CI 驗證 schema、治理規則與評估集 → 公關室內容審核、多語審核 → 合併即發布七語頁面、索引與 API。',
  })}
<div class="adm-split">
  <section class="adm-card" aria-labelledby="pub-h">
    <h2 id="pub-h" data-pub-title>上架：疾病 Q&amp;A</h2>
    <div class="adm-box adm-box--info" id="edit-box" role="note" hidden></div>
    <form id="pub-form" class="adm-form" novalidate autocomplete="off">
      <div class="adm-field"><label for="f-type">型別</label>
        <select id="f-type" name="type" aria-describedby="lane-box">${TYPES.map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select>
        <div class="adm-lane" id="lane-box" data-lane="standard" role="status" aria-live="polite"><span class="adm-lane__badge" id="lane-badge">一般車道</span><span class="adm-lane__text" id="lane-text"></span></div></div>
      <div class="adm-field"><label for="f-title">標題</label><input type="text" id="f-title" name="title" placeholder="例：登革熱發燒後幾天內要就醫？"></div>
      <div class="adm-field adm-editor">
        <span class="adm-label" id="f-body-label">內文（中文正本）</span>
        <span class="adm-hint" id="f-body-hint">用哪一種方式都可以，存檔一律是 Markdown。</span>
        <div class="adm-tabs adm-tabs--editor" role="tablist" aria-label="內文編輯方式">
          <button type="button" role="tab" id="et-wys" aria-controls="ep-wys" aria-selected="true">所見即所得</button>
          <button type="button" role="tab" id="et-md" aria-controls="ep-md" aria-selected="false" tabindex="-1">Markdown</button>
          <button type="button" role="tab" id="et-prev" aria-controls="ep-prev" aria-selected="false" tabindex="-1">預覽</button>
        </div>
        <div role="tabpanel" id="ep-wys" aria-labelledby="et-wys">
          <div class="adm-toolbar" id="ed-toolbar" role="toolbar" aria-label="格式工具列" aria-controls="f-wys">
            ${TOOLS.map(([cmd, text, label], i) => html`<button type="button" class="adm-tool" data-cmd="${cmd}" aria-label="${label}" title="${label}" ${cmd === 'bold' || cmd === 'italic' || cmd === 'ul' || cmd === 'ol' || cmd === 'h2' || cmd === 'h3' || cmd === 'quote' ? raw('aria-pressed="false"') : ''} tabindex="${i === 0 ? 0 : -1}">${raw(text)}</button>`)}
          </div>
          <div class="adm-pop" id="ed-linkbox" role="group" aria-label="插入連結" hidden>
            <label for="ed-link-url">連結網址</label>
            <input type="text" id="ed-link-url" inputmode="url" placeholder="https://… 或 /diseases/dengue/" autocomplete="off">
            <button type="button" class="adm-btn adm-btn--sm" id="ed-link-ok">套用</button>
            <button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="ed-link-rm" hidden>移除連結</button>
            <button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="ed-link-cancel">取消</button>
            <span class="adm-red" id="ed-link-err" role="alert"></span>
          </div>
          <div class="adm-pop" id="ed-imgbox" role="group" aria-label="插入圖片" hidden>
            <strong>插入圖片到游標處</strong>
            <ul class="adm-pop__list" id="ed-img-list"></ul>
            <button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="ed-img-add">從電腦選圖片…</button>
            <button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="ed-img-cancel">取消</button>
          </div>
          <div id="f-wys" class="adm-wys c-prose" contenteditable="true" role="textbox" aria-multiline="true" aria-label="內文（所見即所得編輯區）" spellcheck="false" tabindex="0"></div>
        </div>
        <div role="tabpanel" id="ep-md" aria-labelledby="et-md" hidden>
          <textarea id="f-body" name="body" aria-labelledby="f-body-label" title="內文（中文正本）" placeholder="貼上 Markdown 或純文字（Ctrl+B 粗體、Ctrl+I 斜體、Ctrl+K 連結）"></textarea>
        </div>
        <div role="tabpanel" id="ep-prev" aria-labelledby="et-prev" hidden>
          <div id="f-preview" class="adm-previewpane c-prose" tabindex="0" aria-label="內文預覽（站上樣式）"></div>
        </div>
        <p class="adm-hint adm-sr-live" id="ed-notice" role="status" aria-live="polite"></p>
        <span class="adm-counter" id="f-body-count" aria-live="off">0 字</span></div>
      <section class="adm-assets" id="asset-panel" aria-labelledby="as-h">
        <h3 id="as-h" class="adm-assets__h">附件與圖片</h3>
        <p class="adm-hint">PDF、表單、圖檔、資料檔都放這裡。檔案只在你的瀏覽器記憶體裡，不會上傳；按「產生上架包」才會連同 JSON 一起打包。內文圖片請按該檔的「插入圖片到內文」。</p>
        <div class="adm-drop" id="as-drop"><span>把檔案拖到這裡，或</span> <button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="as-pick">選擇檔案（可多選）</button>
          <input type="file" id="as-input" multiple hidden accept="${ASSET_ACCEPT}" aria-label="選擇附件與圖片檔案" title="選擇附件與圖片檔案">
          <span class="adm-hint">PDF ≤ ${MBS.pdf} MB、圖片 ≤ ${MBS.image} MB、資料檔 ≤ ${MBS.data} MB；每筆內容最多 ${LIM.maxFiles} 個；允許 ${LIM.extensions.join('、')}。</span></div>
        <p class="adm-muted" id="as-summary" aria-live="polite"></p>
        <ul class="adm-asset-global" id="as-global" role="list"></ul>
        <ul class="adm-assetlist" id="as-list" role="list"></ul>
        <p class="adm-hint" id="as-msg" role="status" aria-live="polite"></p>
        <datalist id="as-licenses">${(config.licenses?.allowed ?? []).map((l) => html`<option value="${l}"></option>`)}</datalist>
      </section>
      <div class="adm-row">
        <div class="adm-field" style="flex:1 1 200px"><label for="f-owner">權責單位</label><select id="f-owner" name="owner">${unitOptions(site, { all: false, selected: DEFAULT_UNIT })}</select></div>
        <div class="adm-field" style="flex:0 1 150px"><label for="f-period">審閱週期（月）</label><input type="number" id="f-period" name="period" min="0" max="60" value="6"><span class="adm-hint" id="f-period-hint">依型別預設；0＝事件觸發（出版品為紀錄型：不再更新）</span></div>
      </div>
      <fieldset class="adm-fieldset"><legend>對象</legend>
        <div class="adm-pills" id="f-audience"><label class="adm-pill"><input type="checkbox" name="audience" value="public" checked><span>民眾</span></label><label class="adm-pill"><input type="checkbox" name="audience" value="professional"><span>專業人員</span></label></div></fieldset>
      <fieldset class="adm-fieldset"><legend>任務入口（可複選）</legend>
        <div class="adm-pills" id="f-tasks">${TASKS.map(([v, l]) => html`<label class="adm-pill"><input type="checkbox" name="tasks" value="${v}"><span>${l}</span></label>`)}</div></fieldset>
      <div class="adm-field"><label for="f-based-q">依據正本（搜尋現有內容 id 或文件 family，可多個）<span class="adm-req" id="f-based-req" hidden> · 此型別必填</span></label>
        <input type="search" id="f-based-q" role="combobox" aria-expanded="false" aria-controls="f-based-list" aria-autocomplete="list" placeholder="輸入 id、標題或 family，例：mmr">
        <ul class="adm-search-results" id="f-based-list" role="listbox" hidden></ul>
        <ul class="adm-chips" id="f-based-chips" aria-label="已選依據正本"></ul>
        <span class="adm-hint">新聞稿、Q&amp;A、影片、衍生內容都要填；正本修訂時由此產生待辦並自動加註。</span></div>
      <fieldset class="adm-fieldset" id="f-extra" hidden><legend>型別專屬欄位</legend>
        <div class="adm-grid adm-grid--2">
          <div class="adm-field" data-for="document"><label for="x-family">文件 family</label><input type="text" id="x-family" list="x-family-list" placeholder="doc.mmr-recommendation"><datalist id="x-family-list">${families.map((f) => html`<option value="${f.family}">${f.title}</option>`)}</datalist></div>
          <div class="adm-field" data-for="document"><label for="x-doctype">文件類型</label><select id="x-doctype">${[['recommendation', '建議／指引'], ['guideline', '指引'], ['manual', '手冊'], ['case-definition', '病例定義'], ['form', '表單']].map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select></div>
          <div class="adm-field" data-for="document"><label for="x-version">版次</label><input type="text" id="x-version" placeholder="114.04.16"></div>
          <div class="adm-field" data-for="document"><label for="x-effective">生效日</label><input type="date" id="x-effective"></div>
          <div class="adm-field" data-for="document"><label for="x-supersedes">取代哪一版</label><select id="x-supersedes"><option value="">（無，首版）</option></select><span class="adm-hint">新版 published 後，舊版由引擎自動標示失效、noindex、退出 AI 白名單。</span></div>
          <div class="adm-field" data-for="letter"><label for="x-letterno">通函號</label><input type="text" id="x-letterno" placeholder="例：560"></div>
          <div class="adm-field" data-for="letter"><label for="x-pushtitle">推播標題（選填，40 字內）</label><input type="text" id="x-pushtitle" maxlength="40" placeholder="例：麻疹境外移入增加，請落實詢問 TOCC" aria-describedby="x-push-hint"></div>
          <div class="adm-field" data-for="letter"><label for="x-pushbody">推播內容（選填，200 字內）</label><textarea id="x-pushbody" rows="3" maxlength="200" aria-describedby="x-push-hint"></textarea><span class="adm-hint" id="x-push-hint">LINE 疾管家等推播通路用的短版。通函標題太長，手機通知只看得到前一兩行；請寫「醫師要做什麼」。兩格都空白時系統用標題與摘要自動截短。</span></div>
          <div class="adm-field" data-for="clarification"><label for="x-claim">網傳訊息原文（去個資）</label><input type="text" id="x-claim"></div>
          <div class="adm-field" data-for="clarification"><label for="x-verdict">查證結果</label><select id="x-verdict">${[['false', '不實'], ['partly-true', '部分屬實'], ['outdated', '已過時'], ['true', '屬實']].map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select></div>
          <div class="adm-field" data-for="clarification"><label for="x-share">可轉傳短訊（≤ 300 字）</label><input type="text" id="x-share" maxlength="300"></div>
          <div class="adm-field" data-for="disease"><label for="x-disease">對應傳染病主檔</label><select id="x-disease"><option value="">（請選擇）</option>${site.master.diseases.map((d) => html`<option value="${d.id}">${d.name}（${d.id}）</option>`)}</select></div>
          <div class="adm-field" data-for="vaccine"><label for="x-vaccine">對應疫苗主檔</label><select id="x-vaccine"><option value="">（請選擇）</option>${site.master.vaccines.map((v) => html`<option value="${v.id}">${v.name}（${v.id}）</option>`)}</select></div>
          <div class="adm-field" data-for="media"><label for="x-mediatype">影音類型</label><select id="x-mediatype">${[['video', '影片'], ['animation', '動畫'], ['podcast', 'Podcast'], ['short', '短影音']].map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select></div>
          <div class="adm-field" data-for="media"><label for="x-ytid">YouTube id 或網址（可空）</label><input type="text" id="x-ytid" placeholder="例：dQw4w9WgXcQ"><span class="adm-hint">空白＝前台顯示示意海報；貼完整網址會自動取 id。</span></div>
          <div class="adm-field" data-for="media"><label for="x-produced">製作日期（必填）</label><input type="date" id="x-produced"><span class="adm-hint">與依據正本現行版的生效日比對；早於生效日＝紅框。</span></div>
          <div class="adm-field" data-for="media"><label for="x-vlabel">依據版本標示</label><input type="text" id="x-vlabel" placeholder="例：114.04.16 建議"><span class="adm-hint">畫面與說明欄印出的「依 … 版製作」。</span></div>
          <div class="adm-field adm-field--wide" data-for="media"><label for="x-chapters">章節（每行「秒數 標題」，也可寫 1:30）</label><textarea id="x-chapters" class="adm-ta-sm" placeholder="0 開場&#10;45 誰需要評估接種&#10;130 怎麼接種"></textarea></div>
          <section class="adm-field--wide adm-txa" data-for="media" id="x-txa" aria-labelledby="x-txa-h">
            <div class="adm-txa__top">
              <h3 class="adm-txa__h" id="x-txa-h"><span aria-hidden="true">🎬</span> 逐字稿小幫手</h3>
              <ol class="adm-txa__steps" aria-label="步驟">
                <li id="x-txa-s1" aria-current="step"><span class="adm-txa__n" aria-hidden="true">1</span>選來源</li>
                <li id="x-txa-s2"><span class="adm-txa__n" aria-hidden="true">2</span>對照影片校對</li>
                <li id="x-txa-s3"><span class="adm-txa__n" aria-hidden="true">3</span>產生摘要</li>
              </ol>
            </div>
            <p class="adm-txa__lead" id="x-txa-lead">選一種來源，系統自動填好逐字稿。也可以把字幕檔或影片直接拖進這個框。</p>
            <div class="adm-txa__opts" id="x-txa-drop">
              <button type="button" class="adm-txa__opt" id="x-txa-cap" aria-describedby="x-txa-cap-d x-txa-cap-st">
                <span class="adm-txa__ico" aria-hidden="true">📄</span>
                <span class="adm-txa__t">上傳字幕檔</span>
                <span class="adm-txa__d" id="x-txa-cap-d">.srt、.vtt、.sbv。廠商交片附的字幕，最準。</span>
                <span class="adm-txa__chip adm-txa__chip--ok" id="x-txa-cap-st">推薦・不用 AI</span>
              </button>
              <button type="button" class="adm-txa__opt" id="x-txa-yt" aria-describedby="x-txa-yt-d x-txa-yt-st">
                <span class="adm-txa__ico" aria-hidden="true">▶️</span>
                <span class="adm-txa__t">從 YouTube 取字幕</span>
                <span class="adm-txa__d" id="x-txa-yt-d">先在上方填本署頻道的影片網址。</span>
                <span class="adm-txa__chip" id="x-txa-yt-st">檢查中…</span>
              </button>
              <button type="button" class="adm-txa__opt" id="x-txa-video" aria-describedby="x-txa-video-d x-txa-video-st">
                <span class="adm-txa__ico" aria-hidden="true">🎙️</span>
                <span class="adm-txa__t">上傳影片自動聽寫</span>
                <span class="adm-txa__d" id="x-txa-video-d">只抽出聲音送辨識，影片不會上傳。</span>
                <span class="adm-txa__chip" id="x-txa-video-st">檢查中…</span>
              </button>
            </div>
            <label for="x-txa-capfile" class="sr-only">選擇字幕檔</label><input type="file" id="x-txa-capfile" accept=".srt,.vtt,.sbv,.txt,text/vtt,text/plain" hidden>
            <label for="x-txa-videofile" class="sr-only">選擇影片或聲音檔</label><input type="file" id="x-txa-videofile" accept="video/*,audio/*" hidden>
            <div class="adm-txa__run" id="x-txa-run" hidden>
              <div class="adm-txa__runhead"><span id="x-txa-runlabel">處理中…</span><button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="x-txa-cancel">取消</button></div>
              <progress id="x-txa-prog" max="1" aria-labelledby="x-txa-runlabel"></progress>
            </div>
            <div class="adm-txa__result" id="x-txa-result" hidden>
              <span class="adm-txa__resico" aria-hidden="true">✓</span>
              <div class="adm-txa__resbody"><strong id="x-txa-restitle">已填入逐字稿</strong><span id="x-txa-resdetail"></span></div>
              <div class="adm-txa__resacts"><button type="button" class="adm-btn adm-btn--sm" id="x-txa-goto">開始校對</button><button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="x-txa-undo">復原成原本的逐字稿</button><button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="x-txa-dedupe" hidden>去掉滾動重複</button></div>
            </div>
            <p class="adm-txa__msg" id="x-txa-msg" role="status"></p>
            <input type="hidden" id="x-txsource">
          </section>
          <div class="adm-field adm-field--wide" data-for="media"><label for="x-transcript">逐字稿（必填，進索引與反向稽核）</label><textarea id="x-transcript" placeholder="貼上完整逐字稿，每行一段。系統會對逐字稿做實體抽取、反向稽核、數字一致性。"></textarea><span class="adm-counter" id="x-transcript-count" aria-live="off">0 字</span></div>
          <div class="adm-field adm-field--wide adm-proof" data-for="media" id="x-proof"><label class="adm-check"><input type="checkbox" id="x-proofread"> 我已對照影片逐句校對逐字稿</label><span class="adm-hint" id="x-txsource-note">自動聽寫或 YouTube 自動字幕必勾；專有名詞與數字最容易聽錯。</span></div>
          <fieldset class="adm-fieldset adm-field--wide" data-for="media"><legend>字幕語言（有字幕者勾選）</legend><div class="adm-pills" id="x-captions">${CAPTION_LANGS.map((l) => html`<label class="adm-pill"><input type="checkbox" name="captions" value="${l.code}"><span>${l.label}</span></label>`)}</div></fieldset>

          <div class="adm-field" data-for="topic"><label for="x-topickind">專區類型</label><select id="x-topickind">${[['campaign', '宣導專題'], ['resource-hub', '資源彙整'], ['program', '計畫方案'], ['emergency', '緊急防災']].map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select></div>
          <div class="adm-field" data-for="topic"><label for="x-startat">開始日</label><input type="date" id="x-startat"></div>
          <div class="adm-field" data-for="topic"><label for="x-endat">結束日（可空）</label><input type="date" id="x-endat"><span class="adm-hint">有填則到期自動從首頁專區列退場。</span></div>
          <div class="adm-field adm-field--wide" data-for="topic"><label for="x-links">連結列（每行「標題 | 網址 | 備註(選填)」）</label><textarea id="x-links" class="adm-ta-sm" placeholder="防災避難須知 | https://example.gov.tw/shelter&#10;疾病介紹 | /diseases/dengue/"></textarea><span class="adm-hint">https:// 開頭自動判為外部連結，由 CI 每日檢查；/ 開頭為站內。</span></div>
          <div class="adm-field adm-field--wide" data-for="topic"><label for="x-content-q">相關內容（搜尋站內 id 或標題）</label><input type="search" id="x-content-q" role="combobox" aria-expanded="false" aria-controls="x-content-list" aria-autocomplete="list" placeholder="例：dengue"><ul class="adm-search-results" id="x-content-list" role="listbox" hidden></ul><ul class="adm-chips" id="x-content-chips" aria-label="已選相關內容"></ul></div>

          <div class="adm-field" data-for="service"><label for="x-servicetype">服務類型</label><select id="x-servicetype">${[['data-request', '資料申請'], ['lab-request', '檢驗委託'], ['certificate', '證明文件'], ['donation', '捐款'], ['clinic', '門診'], ['notification', '通報'], ['license', '許可'], ['other', '其他']].map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select></div>
          <fieldset class="adm-fieldset" data-for="service"><legend>對象（可複選）</legend><div class="adm-pills" id="x-who">${WHO.map(([v, l]) => html`<label class="adm-pill"><input type="checkbox" name="who" value="${v}"><span>${l}</span></label>`)}</div></fieldset>
          <div class="adm-field adm-field--wide" data-for="service"><label for="x-steps">步驟（每行「標題 | 說明 | 誰 | 天」，天為整數）</label><textarea id="x-steps" class="adm-ta-sm" placeholder="填寫申請書 | 下載表單並填寫 | 申請人 | 1&#10;審查 | 資料治理小組審查 | 承辦單位 | 7"></textarea></div>
          <div class="adm-field adm-field--wide" data-for="service"><label for="x-docs">應備文件（每行一項）</label><textarea id="x-docs" class="adm-ta-sm"></textarea></div>
          <div class="adm-field" data-for="service"><label for="x-sla">承諾處理天數</label><input type="number" id="x-sla" min="0"></div>
          <div class="adm-field" data-for="service"><label for="x-fee">費用</label><input type="text" id="x-fee" placeholder="例：免費"></div>
          <div class="adm-field adm-field--wide" data-for="service"><label for="x-legal">法源（每行一項）</label><textarea id="x-legal" class="adm-ta-sm" placeholder="傳染病防治法第 9 條"></textarea></div>
          <div class="adm-field adm-field--wide" data-for="service"><label for="x-forms">表單（每行「標題 | 網址 | 格式」）</label><textarea id="x-forms" class="adm-ta-sm" placeholder="資料申請書 | https://example.gov.tw/form.odt | odt"></textarea></div>
          <div class="adm-field" data-for="service"><label for="x-applyurl">線上申請網址（可空）</label><input type="text" id="x-applyurl"></div>
          <div class="adm-field" data-for="service"><label for="x-contact">聯絡窗口</label><input type="text" id="x-contact" placeholder="例：1922 或單位信箱"></div>

          <div class="adm-field" data-for="page"><label for="x-pageslug">網址（slug）</label><input type="text" id="x-pageslug" placeholder="about/leadership/deputy-director-general-1"><span class="adm-hint">首長簡介用職位命名，不用人名；首長異動時網址不變、只改下面的姓名與內文。</span></div>
          <div class="adm-field" data-for="page"><label for="x-profilerole">首長職位（一般頁留空）</label><select id="x-profilerole"><option value="">（不是首長簡介）</option><option value="director-general">署長</option><option value="deputy-director-general">副署長</option><option value="chief-secretary">主任秘書</option></select></div>
          <div class="adm-field" data-for="page"><label for="x-profilename">姓名</label><input type="text" id="x-profilename" autocomplete="off"><span class="adm-hint">只填姓名；學歷、證照、經歷、專長寫在內文的四個段落。</span></div>
          <div class="adm-field" data-for="page"><label for="x-profilenameen">英文姓名</label><input type="text" id="x-profilenameen" placeholder="Lo, Yi-Chun"></div>
          <div class="adm-field" data-for="page"><label for="x-profileterm">第幾任（署長才填）</label><input type="number" id="x-profileterm" min="1"></div>
          <div class="adm-field" data-for="page"><label for="x-profilesince">就任年月</label><input type="text" id="x-profilesince" placeholder="2025-09" pattern="\d{4}(-\d{2})?"></div>
          <div class="adm-field" data-for="page"><label for="x-profileorder">總覽排序</label><input type="number" id="x-profileorder" min="1" placeholder="署長 1、副署長 2、3"></div>
          <div class="adm-field" data-for="page"><label for="x-profilephotoalt">照片替代文字</label><input type="text" id="x-profilephotoalt" placeholder="署長○○○"><span class="adm-hint">照片請在下方附件面板上傳（kind：image），或請資訊室放到 /img/leadership/。</span></div>

          <div class="adm-field" data-for="publication"><label for="x-pubtype">出版品類型</label><select id="x-pubtype">${[['bulletin', '疫情報導'], ['annual-report', '年報'], ['manual', '手冊'], ['poster', '海報'], ['book', '專書'], ['multimedia', '多媒體'], ['statistics', '統計']].map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select></div>
          <div class="adm-field" data-for="publication"><label for="x-series">系列（必填）</label><input type="text" id="x-series" placeholder="例：疫情報導"></div>
          <div class="adm-field" data-for="publication"><label for="x-volume">卷</label><input type="text" id="x-volume"></div>
          <div class="adm-field" data-for="publication"><label for="x-issue">期</label><input type="text" id="x-issue"></div>
          <div class="adm-field" data-for="publication"><label for="x-edition">版次</label><input type="text" id="x-edition" placeholder="例：初版"></div>
          <div class="adm-field" data-for="publication"><label for="x-pubfamily">版本家族（會改版的手冊才填）</label><input type="text" id="x-pubfamily" placeholder="pub.manual-communicable-disease-control" pattern="pub\.[a-z0-9-]+"><span class="adm-hint">同一份手冊每一版填相同的值；新版上架後，舊版頁首自動顯示「已有新版」並連到新版。年報、疫情報導各期不要填。</span></div>
          <div class="adm-field" data-for="publication"><label for="x-isbn">ISBN</label><input type="text" id="x-isbn"></div>
          <div class="adm-field" data-for="publication"><label for="x-issn">ISSN</label><input type="text" id="x-issn" placeholder="NNNN-NNNN"></div>
          <div class="adm-field" data-for="publication"><label for="x-gpn">GPN</label><input type="text" id="x-gpn" placeholder="10 碼"></div>
          <div class="adm-field adm-field--wide" data-for="publication"><label for="x-articles">篇目（每行「篇名 | 作者(、分隔) | 頁碼」）</label><textarea id="x-articles" class="adm-ta-sm"></textarea></div>

          <div class="adm-field" data-for="labtest"><label for="x-labdisease">疾病（傳染病主檔）</label><select id="x-labdisease"><option value="">（請選擇）</option>${site.master.diseases.map((d) => html`<option value="${d.id}">${d.name}（${d.id}）</option>`)}</select></div>
          <div class="adm-field" data-for="labtest"><label for="x-sendhours">送驗時限（小時）</label><input type="number" id="x-sendhours" min="0"><span class="adm-hint" id="x-sendhours-hint">超過主檔通報時限時會警告。</span></div>
          <fieldset class="adm-fieldset adm-field--wide" data-for="labtest"><legend>檢驗單位（至少一個）</legend><div class="adm-pills" id="x-labs">${LABS.map(([v, l]) => html`<label class="adm-pill"><input type="checkbox" name="labs" value="${v}"><span>${l}</span></label>`)}</div></fieldset>
          <div class="adm-field adm-field--wide" data-for="labtest"><label for="x-specimens">檢體（每行「名稱 | 容器 | 量 | 保存 | 運送 | 時機 | 檢驗」，前五欄必填，檢驗以「、」分隔）</label><textarea id="x-specimens" placeholder="急性期血清 | 血清分離管 | 2–5 mL | 4°C 冷藏 | 48 小時內冷藏送達 | 發病 7 日內 | NS1 抗原、RT-PCR"></textarea></div>

          <div class="adm-field" data-for="research"><label for="x-year">年度（西元）</label><input type="number" id="x-year" min="1990" max="2100" placeholder="2026"></div>
          <div class="adm-field" data-for="research"><label for="x-projstatus">計畫狀態</label><select id="x-projstatus">${[['planned', '規劃中'], ['ongoing', '進行中'], ['completed', '已完成'], ['published', '已發表']].map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select></div>
          <div class="adm-field" data-for="research"><label for="x-funding">經費類型</label><select id="x-funding"><option value="">（不填）</option>${[['commissioned', '委託'], ['in-house', '自行研究'], ['collaborative', '合作'], ['international', '國際']].map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select></div>
          <div class="adm-field" data-for="research"><label for="x-projno">計畫編號</label><input type="text" id="x-projno"></div>
          <div class="adm-field adm-field--wide" data-for="research"><label for="x-piunit">執行機構（機構名稱，不放個人姓名）</label><input type="text" id="x-piunit" placeholder="例：國立臺灣大學公共衛生學院"></div>
          <div class="adm-field adm-field--wide" data-for="research"><label for="x-ds-q">資料集（搜尋 dataset id）</label><input type="search" id="x-ds-q" role="combobox" aria-expanded="false" aria-controls="x-ds-list" aria-autocomplete="list" placeholder="例：dengue"><ul class="adm-search-results" id="x-ds-list" role="listbox" hidden></ul><ul class="adm-chips" id="x-ds-chips" aria-label="已選資料集"></ul></div>

          <p class="adm-note" data-for="never">人才招募與採購公告是獨立型別 job／tender，各有自己的上架表單：<a href="${ctx.url('/admin/jobs/edit/', { noLang: true })}">人才招募上架與異動</a>、<a href="${ctx.url('/admin/tenders/edit/', { noLang: true })}">採購公告上架與異動</a>（《同事使用指南》第 16、17 節）。疫情報導的「文章」也有自己的表單：<a href="${ctx.url('/admin/bulletin/edit/', { noLang: true })}">疫情報導文章上架</a>（第 32 節）；這裡的「出版品」只建卷期與書目。</p>
          <div class="adm-field" data-for="recruit procurement"><label for="x-deadline">截止日（必填）</label><input type="date" id="x-deadline"><span class="adm-hint">截止後系統自動標「已截止」並退出首頁，無須人工。</span></div>
          <div class="adm-field" data-for="recruit procurement"><label for="x-refno">字號／案號</label><input type="text" id="x-refno" placeholder="例：疾管人字第 1150000000 號"></div>
          <div class="adm-field" data-for="recruit procurement"><label for="x-napply">報名／投標網址</label><input type="text" id="x-napply" placeholder="https://…"></div>
          <div class="adm-field" data-for="recruit"><label for="x-positions">名額</label><input type="number" id="x-positions" min="0"></div>
          <div class="adm-field" data-for="procurement"><label for="x-budget">預算（新臺幣元）</label><input type="number" id="x-budget" min="0"></div>
        </div></fieldset>
      <details class="adm-group" id="g-langs"><summary><span class="adm-group__t">提供語言</span><span class="adm-group__sum" id="g-langs-sum" aria-live="polite"></span></summary>
      <fieldset class="adm-fieldset adm-fieldset--ingroup"><legend class="adm-sr-only">提供語言</legend>
        <div class="adm-langs" id="f-langs">${LANGS.map((l) => html`<div class="adm-lang"><label><input type="checkbox" name="lang" value="${l.code}" ${l.code === 'zh-TW' ? raw('checked disabled') : ''}> ${l.label}${l.code === 'zh-TW' ? '（正本）' : ''}</label>${l.code === 'zh-TW' ? '' : html`<input type="text" data-reason="${l.code}" hidden placeholder="取消理由（必填）" aria-label="${l.label} 取消提供的理由" title="${l.label} 取消提供的理由">`}</div>`)}</div>
        <span class="adm-hint" id="f-langs-hint">依型別預設勾選；取消勾選須填理由。</span></fieldset></details>
      <details class="adm-group" id="g-timing"><summary><span class="adm-group__t">發布時間</span><span class="adm-group__sum" id="g-timing-sum" aria-live="polite"></span></summary>
      <fieldset class="adm-fieldset adm-fieldset--ingroup" id="f-timing"><legend class="adm-sr-only">發布時間</legend>
        <div class="adm-grid adm-grid--2">
          <div class="adm-field"><label for="f-publish-at">排程發布（選填）</label><input type="datetime-local" id="f-publish-at" name="publishAt" aria-describedby="f-publish-at-hint f-timing-msgs"><span class="adm-hint" id="f-publish-at-hint">臺北時間。留空＝核准後立即上線；填了就到點才上線，未到點網站、索引、sitemap、API 都看不到，狀態標為「排程中」。</span></div>
          <div class="adm-field" id="f-urgent-wrap" hidden><label class="adm-check" for="f-urgent"><input type="checkbox" id="f-urgent" name="urgent"> 緊急發布：立即上線並通知複核</label><span class="adm-hint">只限新聞稿、致醫界通函、澄清。走緊急車道（${EM.slaMinutes} 分鐘內上線），上線後公關室 ${EM.postPublishReviewHours} 小時內複核；不要用在不趕時間的內容。</span></div>
        </div>
        <ul class="adm-lanemsgs" id="f-timing-msgs" role="status" aria-live="polite"></ul>
      </fieldset></details>
      <div class="adm-field"><label for="f-id">內容 ID（自動產生，可修改）</label><input type="text" id="f-id" placeholder="faq.xxx"></div>
      <div class="adm-actions adm-actions--sticky" id="pub-actions">
        <button type="submit" class="adm-btn" id="btn-submit">送出預處理</button>
        <button type="button" class="adm-btn adm-btn--ghost" id="btn-save" title="Ctrl+S">儲存草稿</button>
        <button type="button" class="adm-btn adm-btn--ghost" id="btn-sample">載入範例</button>
        <button type="button" class="adm-btn adm-btn--ghost" id="btn-clear">清空表單</button>
        <span class="adm-actions__spacer"></span>
        <span class="adm-savestate" id="f-savestate" aria-live="polite"><span class="adm-savestate__dot" aria-hidden="true"></span><span id="f-savestate-text">草稿會自動存在這台電腦</span></span>
      </div>
      <p class="adm-muted" id="f-status" role="status" aria-live="polite"></p>
    </form>
    <section class="adm-gwpanel" id="gw-panel" aria-labelledby="gw-h" hidden>
      <h2 id="gw-h">送審與上線</h2>
      <p class="adm-hint">「儲存草稿」把這一版存進系統（同單位同事也看得到）；「送審」交給審核人，核准後上線。每一版都會先做與上線時同樣的檢查，通過才會存。</p>
      <p class="gw-statusline">目前狀態：<span class="adm-badge adm-badge--gray" id="gw-state">尚未送審</span> <span class="adm-muted" id="gw-approvals"></span></p>
      <div id="gw-notes"></div>
      <div class="gw-errors" id="gw-errors" tabindex="-1" hidden></div>
      <div class="adm-actions"><button type="button" class="adm-btn adm-btn--ghost" id="gw-save">儲存草稿</button><button type="button" class="adm-btn" id="gw-submit">送審</button></div>
      <p class="adm-muted" id="gw-status" role="status" aria-live="polite"></p>
      <details id="gw-history-wrap" hidden><summary>歷程</summary><ol class="gw-history" id="gw-history"></ol></details>
    </section>
  </section>

  <section class="adm-result adm-result--sticky" aria-label="右側面板：頁面預覽與預處理結果">
    <div class="adm-tabs adm-tabs--pane" role="tablist" aria-label="右側面板">
      <button type="button" role="tab" id="pt-prev" aria-controls="pp-prev" aria-selected="true">頁面預覽</button>
      <button type="button" role="tab" id="pt-res" aria-controls="pp-res" aria-selected="false" tabindex="-1">預處理結果 <span class="adm-tabbadge" id="pt-res-badge" hidden></span></button>
    </div>
    <div role="tabpanel" id="pp-prev" aria-labelledby="pt-prev" class="adm-result__body adm-result__body--pv">
      <p class="adm-hint adm-pv__help">上線後頁面的即時預覽，左邊一邊打、這裡跟著變。<strong>點預覽裡任一區塊，就跳到左側對應欄位</strong>；游標在哪個欄位，對應區塊會亮起。只是示意版面，正式樣式以建置結果為準。</p>
      <fieldset class="adm-devices" id="pv-devices"><legend>預覽寬度</legend>
        <label><input type="radio" name="pv-device" value="desktop" checked> 桌機（跟著面板）</label>
        <label><input type="radio" name="pv-device" value="tablet"> 平板 768</label>
        <label><input type="radio" name="pv-device" value="mobile"> 手機 390</label>
      </fieldset>
      <div class="adm-pv-frame" id="pv-frame" data-device="desktop" role="region" aria-label="頁面預覽，可左右捲動" tabindex="0"><div id="page-preview" tabindex="-1" aria-live="off"></div></div>
    </div>
    <div role="tabpanel" id="pp-res" aria-labelledby="pt-res" hidden>
      <div class="adm-result__head"><h2 id="pre-h" style="margin:0;font-size:var(--fs-md)">自動預處理結果 · <span id="pre-sec">尚未送出</span> · 全部需人工確認</h2></div>
      <div class="adm-box adm-box--warn adm-stale" id="pre-stale" role="status" hidden><strong>表單在送出預處理後改過</strong>實體、摘要與一致性檢查是依上一版內文算的；確認前請<button type="button" class="adm-btn adm-btn--sm" id="btn-rerun">重新送出預處理</button></div>
      <div class="adm-result__body" id="pre-result" tabindex="-1" aria-live="polite" aria-busy="false">
        <p class="adm-muted">在左側填寫內文後按「送出預處理」。預處理在你的瀏覽器內執行，不會把內文送到任何伺服器；只有啟用 LLM 模式（BYOK）的多語初稿才會呼叫你自己的 API key。</p>
      </div>
    </div>
  </section>
</div>
${dataScript('adm-publish-data', data)}
<script src="${ctx.url('/vendor/marked.min.js', { noLang: true })}" defer></script>`;
}
