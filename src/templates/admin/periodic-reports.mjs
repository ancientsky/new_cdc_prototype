// /admin/periodic-reports/ 定期報告與公開揭露（第八十九輪，規格 FE-35、FE-37）：選系列 → 新增一期（系統預填下一期的期別與期間）→ 附 PDF 或填網址 → 送審。
// 承辦人每週要做的事只有「把這週的 PDF 放上去」，所以預設值都替他想好：期別、年份、週次、期間依上一期與出刊頻率推算，
// 檔案拖進來就好；一次可補好幾期（暫停後恢復出刊、或補登漏掉的期別）。規則與建置共用 src/client/report-rules.js。
// 無障礙：每個欄位有 <label>；檢查結果用 role=alert 一次列出；「前台預覽」用與前台相同的週格子樣式，並以文字說明，不只靠樣式。
import { html } from '../../../scripts/lib/render.mjs';
import { pageHead, adminMeta, dataScript, gatewayPanel } from './_partials.mjs';
import { REPORT_KINDS, FREQUENCIES, SERIES_STATES, latestIssue, overdueDays, periodText } from '../../client/report-rules.js';
export { layout } from './_layout.mjs';

export function pages() { return [{ path: '/admin/periodic-reports/', props: {}, noindex: true }]; }
export function meta() { return { ...adminMeta('定期報告與公開揭露', 'periodic', ['/assets/js/admin/periodic-reports.js']), styles: ['/assets/styles/subscribe.css'] }; } // 前台預覽用 subscribe.css 的 c-rep-* 樣式

const clean = (it) => Object.fromEntries(Object.entries(it).filter(([k]) => !k.startsWith('__') && k !== 'gov' && k !== 'sourceHash'));

export function render(ctx) {
  const { site, url } = ctx;
  const all = [...((site.fullSite ?? site).collections.reports ?? [])].sort((a, b) => a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title, 'zh-Hant'));
  const unitName = (id) => site.unitById.get(id)?.name ?? id;
  const data = { today: site.today, items: all.map((it) => ({ item: clean(it), unitName: unitName(it.owner) })) };
  return html`
${pageHead({ title: '定期報告與公開揭露', what: '腸病毒疫情週報、疫情監測速訊等定期報告，以及捐款徵信、基金出國計畫執行情形等公開揭露。每個系列一筆內容，前台自動有最新一期、日期查詢、年份清單與 RSS。', flow: '選系列 → 新增一期（期別與期間已預填）→ 拖進 PDF 或填網址 → 加入 → 必要時改出刊狀態 → 儲存／送審（一般車道，同單位審核人核准後上線）。' })}
${dataScript('adm-rep-data', data)}
<section class="adm-card" aria-labelledby="rep-list-h"><h2 id="rep-list-h">目前的系列</h2>
<div class="adm-tablewrap" role="region" tabindex="0" aria-label="目前的系列，可捲動"><table class="adm-table"><caption>content/reports/：${all.length} 個系列</caption>
<thead><tr><th scope="col">系列</th><th scope="col">種類／頻率</th><th scope="col">權責單位</th><th scope="col">期數</th><th scope="col">最新一期</th><th scope="col">狀態</th><th scope="col">前台</th></tr></thead>
<tbody>${all.map((it) => {
    const last = latestIssue(it);
    const late = overdueDays(it, site.today);
    const st = it.seriesState ?? 'active';
    return html`<tr><td><strong>${it.title}</strong><br><code>${it.id}</code></td><td>${REPORT_KINDS[it.kind]}<br>${FREQUENCIES[it.frequency]}</td><td>${unitName(it.owner)}</td><td>${it.issues.length}</td>
  <td>${last ? html`${last.label}${last.periodEnd ? html`<br><span class="adm-muted">${periodText(last)}</span>` : ''}` : '—'}</td>
  <td><span class="adm-badge adm-badge--${late ? 'bad' : st === 'active' ? 'ok' : 'warn'}">${late ? `逾期 ${late} 天未出刊` : SERIES_STATES[st]}</span></td>
  <td><a href="${url(`/reports/${it.slug}/`, { noLang: true })}">開頁面 ↗</a></td></tr>`;
  })}</tbody></table></div>
</section>

<form id="rep-form" class="adm-form" novalidate>
<section class="adm-card" aria-labelledby="rep-s1-h"><h2 id="rep-s1-h">步驟 1：選系列</h2>
  <div class="adm-field"><label for="rep-pick">要更新哪一個系列</label><select id="rep-pick">${all.map((it) => html`<option value="${it.id}">${it.title}（${it.issues.length} 期）</option>`)}</select></div>
  <div id="rep-cur" class="adm-box" aria-live="polite"></div>
</section>

<section class="adm-card" aria-labelledby="rep-s2-h"><h2 id="rep-s2-h">步驟 2：新增一期</h2>
  <p class="adm-hint" id="rep-sugg-h">期別與期間已依上一期與出刊頻率預填，確認後放檔案即可。</p>
  <div class="adm-grid adm-grid--2">
    <div class="adm-field"><label for="rep-label">期別名稱</label><input type="text" id="rep-label" required aria-describedby="rep-sugg-h"></div>
    <div class="adm-grid adm-grid--2">
      <div class="adm-field"><label for="rep-year">年份（西元）</label><input id="rep-year" type="number" min="1990" max="2100" inputmode="numeric" required></div>
      <div class="adm-field" id="rep-week-f"><label for="rep-week">週次</label><input id="rep-week" type="number" min="1" max="53" inputmode="numeric"></div>
    </div>
    <div class="adm-field"><label for="rep-start">期間開始</label><input id="rep-start" type="date"></div>
    <div class="adm-field"><label for="rep-end">期間結束</label><input id="rep-end" type="date"></div>
  </div>
  <fieldset class="adm-field"><legend>檔案</legend>
    <label class="adm-check"><input type="radio" name="rep-src" value="upload" checked> 上傳 PDF（建議：存在新站檔案庫）</label>
    <label class="adm-check"><input type="radio" name="rep-src" value="url"> 填檔案網址</label>
  </fieldset>
  <div class="adm-drop" id="rep-drop">
    <label for="rep-file"><strong>選擇 PDF</strong>，或把檔案拖到這個框裡</label>
    <input type="file" id="rep-file" accept=".pdf,application/pdf" aria-describedby="rep-file-h">
    <p class="adm-hint" id="rep-file-h">送審時一起上傳，網址會是 /files/系列代碼/檔名。檔名由系統依期別命名，不必自己改。</p>
  </div>
  <div class="adm-field" id="rep-url-f" hidden><label for="rep-url">檔案網址</label><input id="rep-url" class="adm-input" type="url" inputmode="url" placeholder="https://" aria-describedby="rep-url-h"><span class="adm-hint" id="rep-url-h">https:// 開頭。搬遷前的舊站檔案（/File/Get/…）可以直接貼。</span></div>
  <div class="adm-field"><label for="rep-note">這一期的附註（選填）</label><input type="text" id="rep-note" maxlength="200" placeholder="例：下期週報將視疫情適時出刊"></div>
  <div id="rep-problems" tabindex="-1"></div>
  <div class="adm-actions"><button type="button" class="adm-btn" id="rep-add">加入這一期</button></div>
  <h3 class="adm-h3">這次新增的期別</h3>
  <div id="rep-pending"><p class="adm-muted">還沒有加入任何一期。</p></div>
  <h3 class="adm-h3">前台預覽</h3>
  <div id="rep-preview" class="adm-preview" aria-live="polite"></div>
</section>

<section class="adm-card" aria-labelledby="rep-s3-h"><h2 id="rep-s3-h">步驟 3：出刊狀態</h2>
  <fieldset class="adm-field"><legend>這個系列目前</legend>
    ${Object.entries(SERIES_STATES).map(([k, v]) => html`<label class="adm-check"><input type="radio" name="rep-state" value="${k}"> ${v}</label> `)}
  </fieldset>
  <div class="adm-field"><label for="rep-statenote">原因（暫停或停刊時必填，民眾會看到）</label><input type="text" id="rep-statenote" maxlength="200" placeholder="例：疫情脫離流行期，下期週報將於進入流行期後發布"></div>
</section>

<section class="adm-card" aria-labelledby="rep-s4-h"><h2 id="rep-s4-h">步驟 4：儲存、送審</h2>
  <p class="adm-muted" id="rep-msg" role="status" aria-live="polite">加入至少一期，或改了出刊狀態，才能送審。</p>
  <div class="adm-actions"><button type="button" class="adm-btn adm-btn--ghost" id="rep-reset">清除這次的修改</button><button type="button" class="adm-btn" id="rep-dl" disabled>下載內容 JSON</button></div>
  ${gatewayPanel('儲存草稿＝只有你和同單位同事看得到；送審＝一般車道，同單位審核人核准後上線。上傳的 PDF 隨送審件一起存。')}
</section>
</form>`;
}
