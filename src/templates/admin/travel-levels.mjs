// /admin/travel-levels/ 旅遊疫情建議等級（第九十一輪，規格 BE-01、INT-08、GOV-04、MIG-11；docs/travel-levels-admin.md）：
// 疫情中心同仁一次替多國調整同一疾病的等級。流程：選疾病 → 點國家（可一鍵加選新南向、申根等群組）→ 選等級、寫中英說明 → 立即或預約 → 看預覽 → 送出。
// 為什麼做成「矩陣＋批次」：現行作法是一國一國進表單改，同一波疫情（例：中南美多國登革熱）要重複十幾次，容易漏國、說明前後不一。
// 寫入只走閘道 POST /api/gateway/travel-levels（與 MCP 同一條路、同一套機器把關：第三級鎖定、一次 30 國上限、個資掃描）；
// 沒有閘道的示範站改成下載同格式 JSON。規則與建置共用 src/client/travel-matrix-rules.js。
// 無障礙：國家是原生 checkbox（鍵盤 Tab／空白鍵），依區域分 fieldset＋legend；等級用 radio 群組；每格的等級同時有文字，不只靠顏色；
// 預覽與結果用 role=status／alert；第三級的國家停用並寫明原因。
import { html } from '../../../scripts/lib/render.mjs';
import { pageHead, adminMeta, dataScript } from './_partials.mjs';
import { diseasesInLevels, LEVEL_SHORT } from '../../client/travel-matrix-rules.js';
import { fmtTaipei } from '../../client/admin/intl-epidemic-core.js';
export { layout } from './_layout.mjs';

export function pages() { return [{ path: '/admin/travel-levels/', props: {}, noindex: true }]; }
export function meta() {
  return { ...adminMeta('旅遊疫情等級', 'travel-levels', ['/assets/js/admin/travel-levels.js'], '一次替多國調整同一疾病的旅遊疫情建議等級：區域群組加選、中英說明、預約上架、送出前預覽'), styles: ['/assets/styles/travel-admin.css'] };
}

const KIND = { new: '新增', raised: '調升', lowered: '調降', lifted: '解除', renewed: '重發' };

export function render(ctx) {
  const { site, url } = ctx;
  const lv = site.snapshots?.countryLevels ?? { meta: {}, data: [] };
  const countries = site.master.countries ?? [];
  const regions = site.master.travelRegions ?? { groups: [], subdivisions: {} };
  const inLevels = diseasesInLevels(lv);
  const names = new Set(inLevels.map((d) => d.name));
  const others = (site.master.diseases ?? []).filter((d) => !names.has(d.name) && !inLevels.some((x) => x.name.replace(/[／/]/g, '') === d.name.replace(/[／/]/g, ''))).map((d) => d.name).sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  const regionList = [...new Set(countries.map((c) => c.region ?? '其他'))];
  const defs = (lv.meta?.levelDefinitions ?? []).map((d) => ({ code: d.code, description: d.description, descriptionEn: d.descriptionEn }));
  const sched = site.snapshots?.travelLevelScheduled ?? { pending: [], done: [] };
  const rec = site.snapshots?.travelLevelRecord ?? { lastRun: null, history: [] };
  const data = {
    today: site.today,
    dataDate: lv.meta?.dataDate ?? null,
    countries: countries.map((c) => ({ iso2: c.iso2, name: c.name, nameEn: c.nameEn, region: c.region ?? '其他' })),
    levels: (lv.data ?? []).map((r) => ({ iso2: r.ISO2, d: (r.Diseases ?? []).map((d) => [d.Disease, Number(d.LevelCode) || 0, d.Area ?? '', d.StartDate ?? '', d.Summary ?? '', d.SummaryEn ?? '']) })),
    regions,
    defs,
    pending: sched.pending,
  };
  return html`
${pageHead({ title: '旅遊疫情建議等級', what: '一次替多個國家調整同一種疾病的旅遊疫情建議等級。可依區域或群組（新南向、申根區…）快速加選，中英文說明一起寫，可以今天生效或預約日期上架。', flow: '選疾病 → 點選國家 → 選等級、寫說明 → 今天生效或預約 → 看預覽 → 送出（疫情中心送出即上線；第三級一律走正式程序，這裡鎖定）。' })}
${dataScript('adm-tl-data', data)}
<div id="tl-gw" class="adm-box adm-box--note" role="status"><strong>示範站模式</strong>這裡沒有連上寫入系統：可以完整操作與預覽，最後一步改成下載調整檔（JSON），交給資訊室匯入或用 MCP 送出。</div>
${rec.lastRun ? html`<p class="adm-muted">最後一次調整：${fmtTaipei(rec.lastRun.at)}（台北時間）${rec.lastRun.by ? `，${rec.lastRun.by}` : ''}。</p>` : ''}

<form id="tl-form" class="adm-form" novalidate>
<section class="adm-card" aria-labelledby="tl-s1-h"><h2 id="tl-s1-h"><span class="tl-step" aria-hidden="true">1</span>選疾病</h2>
  <div class="adm-field"><label for="tl-disease">要調整哪一種疾病</label>
    <select id="tl-disease">
      <optgroup label="目前有建議的疾病（國家數）">${inLevels.map((d) => html`<option value="${d.name}">${d.name}（${d.count}）</option>`)}</optgroup>
      <optgroup label="其他疾病（目前沒有建議）">${others.map((n) => html`<option value="${n}">${n}</option>`)}</optgroup>
    </select>
  </div>
  <ul class="tl-stats" id="tl-stats" aria-label="這個疾病目前的等級分布"></ul>
</section>

<section class="adm-card" aria-labelledby="tl-s2-h"><h2 id="tl-s2-h"><span class="tl-step" aria-hidden="true">2</span>點選國家</h2>
  <div class="tl-tools">
    <div class="adm-field"><label for="tl-q">找國家</label><input type="search" id="tl-q" placeholder="中文、英文或代碼，例：越南、Viet、VN" autocomplete="off"></div>
    <div class="adm-field"><label for="tl-region">只看區域</label><select id="tl-region"><option value="">全部區域</option>${regionList.map((r) => html`<option value="${r}">${r}</option>`)}</select></div>
    <label class="adm-check tl-only"><input type="checkbox" id="tl-only"> 只看目前有這項建議的國家</label>
  </div>
  <div class="tl-groups" role="group" aria-labelledby="tl-groups-h">
    <span id="tl-groups-h" class="tl-groups__h">一鍵加選：</span>
    ${(regions.groups ?? []).map((g) => html`<button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" data-group="${g.id}">${/\d/.test(g.name) ? g.name : `${g.name}（${g.members.length}）`}</button>`)}
    <button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="tl-all">加選畫面上全部</button>
    <button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="tl-has">加選目前有建議的</button>
    <button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="tl-clear">全部取消</button>
  </div>
  ${regions.verified === false ? html`<p class="adm-hint">群組名單是示範整理，疫情中心確認前請再看一次加選結果。</p>` : ''}
  <p class="tl-count" id="tl-count" role="status" aria-live="polite">尚未選擇國家</p>
  <div id="tl-grid" class="tl-grid"><p class="adm-muted">載入中…（需要 JavaScript）</p></div>
</section>

<section class="adm-card" aria-labelledby="tl-s3-h"><h2 id="tl-s3-h"><span class="tl-step" aria-hidden="true">3</span>選等級、寫說明</h2>
  <fieldset class="tl-seg"><legend>調整成</legend>
    ${[0, 1, 2].map((n) => html`<label class="tl-seg__opt tl-seg__opt--${n}"><input type="radio" name="tl-level" value="${n}"${n === 1 ? ' checked' : ''}><span><b>${n ? LEVEL_SHORT[n] : '解除'}</b><small>${n ? defs.find((d) => d.code === n)?.description ?? '' : '移除這項建議'}</small></span></label>`)}
    <label class="tl-seg__opt tl-seg__opt--3 is-locked"><input type="radio" name="tl-level" value="3" disabled aria-describedby="tl-l3"><span><b>${LEVEL_SHORT[3]}</b><small id="tl-l3">依疫情中心正式程序辦理，這裡不能調整</small></span></label>
  </fieldset>
  <div class="adm-field" id="tl-area-f" hidden><label for="tl-area">分區（選填，只有一國時可選）</label><select id="tl-area"><option value="">全國</option></select>
    <p class="adm-hint">例：美國只在內布拉斯加州有疫情時選該州。分區名單來自行政區主檔。</p></div>
  <div class="adm-grid adm-grid--2">
    <div class="adm-field"><label for="tl-sum">中文說明（公開）</label><textarea id="tl-sum" rows="3" maxlength="300" aria-describedby="tl-sum-h"></textarea><p class="adm-hint" id="tl-sum-h">空白就用等級的標準說明。<span id="tl-sum-n"></span></p></div>
    <div class="adm-field"><label for="tl-sumen">英文說明（公開，英文頁使用）</label><textarea id="tl-sumen" rows="3" maxlength="300" lang="en" aria-describedby="tl-sumen-h"></textarea><p class="adm-hint" id="tl-sumen-h">空白就用等級的標準英文說明。只能寫英文。</p></div>
  </div>
  <fieldset class="adm-field"><legend>什麼時候生效</legend>
    <label class="adm-check"><input type="radio" name="tl-when" value="now" checked> 今天（送出即上線）</label>
    <label class="adm-check"><input type="radio" name="tl-when" value="later"> 預約日期</label>
    <div class="adm-field" id="tl-date-f" hidden><label for="tl-date">預約生效日（明天起 90 天內）</label><input type="date" id="tl-date"></div>
  </fieldset>
  <div class="adm-field"><label for="tl-reason">調整原因（內部，不公開）</label><textarea id="tl-reason" rows="2" maxlength="300" aria-describedby="tl-reason-h"></textarea><p class="adm-hint" id="tl-reason-h">只記在調整紀錄與版本紀錄，前台與開放資料都不會出現。請勿填個人資料。</p></div>
</section>

<section class="adm-card" aria-labelledby="tl-s4-h"><h2 id="tl-s4-h"><span class="tl-step" aria-hidden="true">4</span>預覽與送出</h2>
  <div id="tl-preview" role="status" aria-live="polite"><p class="adm-muted">選好國家後，這裡會列出每一國「現在 → 調整後」。</p></div>
  <div class="gw-errors" id="tl-errors" role="alert" tabindex="-1" hidden></div>
  <div class="adm-actions">
    <button type="submit" class="adm-btn" id="tl-go">送出調整</button>
  </div>
  <p class="adm-muted" id="tl-status" role="status" aria-live="polite"></p>
</section>
</form>

<section class="adm-card" aria-labelledby="tl-sched-h"><h2 id="tl-sched-h">預約中的批次</h2>
  <p class="adm-hint">到期當天由排程自動上線（每小時檢查一次），走與立即送出相同的檢查。到期前都可以取消。</p>
  <div id="tl-sched">${sched.pending.length ? html`<ul class="tl-sched">${sched.pending.map((p) => html`<li><strong>${p.scheduledFor}</strong> · ${p.preview.map((c) => `${c.country} ${c.disease} ${LEVEL_SHORT[c.from]}→${LEVEL_SHORT[c.to]}（${KIND[c.kind] ?? c.kind}）`).join('、')}</li>`)}</ul>` : html`<p class="adm-muted">目前沒有預約。</p>`}</div>
</section>

<section class="adm-card" aria-labelledby="tl-open-h"><h2 id="tl-open-h">開放資料下載</h2>
  <p>現行等級表與近 400 天的變化事件，每次建置自動更新（UTF-8，Excel 可直接開啟）。</p>
  <ul>
    <li><a href="${url('/travel/levels.csv', { noLang: true })}" download>現行等級（levels.csv）</a></li>
    <li><a href="${url('/travel/level-changes.csv', { noLang: true })}" download>變化事件（level-changes.csv）</a></li>
    <li><a href="${url('/v1/country-levels.json', { noLang: true })}">JSON：/v1/country-levels.json</a></li>
  </ul>
</section>`;
}
