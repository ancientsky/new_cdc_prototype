// /admin/facilities/ 院所名單（第八十八輪，規格 FE-31、MIG-07）：上傳 CSV → 當場檢查 → 看變動 → 送審。
// 承辦人不碰 JSON：Excel 另存 CSV（或先下載目前名單的 CSV 改）就能更新。檢查規則與建置同一份（src/client/facility-rules.js）。
// 版面依 Yulun 2026-12-15「方便、美觀、注意無障礙」：三個步驟由上而下、每步有編號；錯誤集中在步驟 2 的錯誤摘要並指出第幾列；
// 變動用「新增／移除／修改」三個數字卡＋明細，不必自己比對兩份表。
import { html } from '../../../scripts/lib/render.mjs';
import { pageHead, adminMeta, dataScript, gatewayPanel } from './_partials.mjs';
import { FACILITY_KINDS, FACILITY_COLUMNS } from '../../client/facility-rules.js';
export { layout } from './_layout.mjs';

export function pages() { return [{ path: '/admin/facilities/', props: {}, noindex: true }]; }
export function meta() { return adminMeta('院所名單', 'facilities', ['/assets/js/admin/facilities.js']); }

const clean = (it) => Object.fromEntries(Object.entries(it).filter(([k]) => !k.startsWith('__') && k !== 'gov' && k !== 'sourceHash'));

export function render(ctx) {
  const { site, url } = ctx;
  const all = (site.fullSite ?? site).collections.facilities ?? [];
  const unitName = (id) => site.unitById.get(id)?.name ?? id;
  const data = { today: site.today, kinds: FACILITY_KINDS, columns: FACILITY_COLUMNS, counties: (site.counties ?? []).map((c) => ({ code: c.code, name: c.name, aliases: c.aliases ?? [] })), items: all.map((it) => ({ item: clean(it), unitName: unitName(it.owner) })) };
  return html`
${pageHead({ title: '院所名單', what: '旅遊醫學門診、愛滋指定醫事機構、類流感特別門診等院所名單。每份名單一筆內容，前台自動有縣市篩選、CSV 下載與列印。', flow: '選名單 → 上傳 CSV（Excel 另存即可）→ 系統逐列檢查並列出新增／移除／修改 → 填資料日 → 儲存／送審（一般車道，同單位審核人核准後上線）。' })}
${dataScript('adm-fac-data', data)}
<section class="adm-card" aria-labelledby="fac-list-h"><h2 id="fac-list-h">目前的名單</h2>
<div class="adm-tablewrap" role="region" tabindex="0" aria-label="目前的院所名單，可捲動"><table class="adm-table"><caption>content/facilities/：${all.length} 份</caption>
<thead><tr><th scope="col">名單</th><th scope="col">種類</th><th scope="col">權責單位</th><th scope="col">家數</th><th scope="col">資料日</th><th scope="col">核對</th><th scope="col">前台與下載</th></tr></thead>
<tbody>${all.map((it) => html`<tr><td><strong>${it.title}</strong><br><code>${it.id}</code></td><td>${FACILITY_KINDS[it.kind] ?? it.kind}</td><td>${unitName(it.owner)}</td><td>${it.rows.length}</td><td>${it.dataDate}</td>
  <td><span class="adm-badge adm-badge--${it.verification?.status === 'pending' ? 'warn' : 'ok'}">${it.verification?.status === 'pending' ? '待權責單位核對' : '已核對'}</span></td>
  <td><a href="${url(`/facilities/${it.slug}/`, { noLang: true })}">開頁面 ↗</a>・<a href="${url(`/facilities/${it.slug}.csv`, { noLang: true })}" download>目前的 CSV</a></td></tr>`)}</tbody></table></div>
</section>

<form id="fac-form" class="adm-form" novalidate>
<section class="adm-card" aria-labelledby="fac-s1-h"><h2 id="fac-s1-h">步驟 1：選名單、上傳 CSV</h2>
  <div class="adm-grid adm-grid--2">
    <div class="adm-field"><label for="fac-pick">要更新哪一份名單</label><select id="fac-pick">${all.map((it) => html`<option value="${it.id}">${it.title}（${it.rows.length} 家）</option>`)}</select></div>
    <div class="adm-field"><label for="fac-date">資料日</label><input type="date" id="fac-date" required aria-describedby="fac-date-h"><span class="adm-hint" id="fac-date-h">這份名單反映哪一天的合約狀態（前台會顯示）。</span></div>
  </div>
  <div class="adm-drop" id="fac-drop">
    <label for="fac-file"><strong>選擇 CSV 檔</strong>，或把檔案拖到這個框裡</label>
    <input type="file" id="fac-file" accept=".csv,text/csv" aria-describedby="fac-file-h">
    <p class="adm-hint" id="fac-file-h">第一列是欄名，必填：${FACILITY_COLUMNS.filter((c) => c.required).map((c) => c.zh).join('、')}；選填：${FACILITY_COLUMNS.filter((c) => !c.required).map((c) => c.zh).join('、')}。「服務」多個時用分號分隔。不知道格式？先下載上表「目前的 CSV」改就好。</p>
  </div>
</section>

<section class="adm-card" aria-labelledby="fac-s2-h"><h2 id="fac-s2-h">步驟 2：檢查與變動</h2>
  <div id="fac-check" tabindex="-1"><p class="adm-muted">上傳 CSV 後，這裡會列出每一列的檢查結果與變動。</p></div>
  <div class="adm-grid adm-grid--4" id="fac-stats" hidden>
    <div class="adm-stat adm-stat--ok"><p class="adm-stat__label">新增</p><p class="adm-stat__value" id="fac-n-add">0</p></div>
    <div class="adm-stat adm-stat--bad"><p class="adm-stat__label">移除</p><p class="adm-stat__value" id="fac-n-del">0</p></div>
    <div class="adm-stat adm-stat--warn"><p class="adm-stat__label">資料有改</p><p class="adm-stat__value" id="fac-n-chg">0</p></div>
    <div class="adm-stat adm-stat--info"><p class="adm-stat__label">上傳後共幾家</p><p class="adm-stat__value" id="fac-n-all">0</p></div>
  </div>
  <div id="fac-diff"></div>
</section>

<section class="adm-card" aria-labelledby="fac-s3-h"><h2 id="fac-s3-h">步驟 3：儲存、送審</h2>
  <p class="adm-muted" id="fac-msg" role="status" aria-live="polite">檢查通過後才能送審。</p>
  <div class="adm-actions"><button type="button" class="adm-btn adm-btn--ghost" id="fac-reset">放棄這次上傳</button><button type="button" class="adm-btn" id="fac-dl" disabled>下載內容 JSON</button></div>
  ${gatewayPanel('儲存草稿＝只有你看得到；送審＝一般車道，同單位審核人核准後上線。只換名單的「列」與資料日；標題、說明、服務項目名稱請在內容檔改。')}
</section>
</form>`;
}
