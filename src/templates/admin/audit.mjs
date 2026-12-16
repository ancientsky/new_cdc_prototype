// /admin/audit/ 稽核紀錄查詢（第九十二輪，規格 SEC-20；docs/admin-governance.md §1）：平台管理與治理幕僚依日期、事件、結果、帳號查稽核紀錄，
// 看雜湊鏈是否完整，匯出 CSV／ODS 交資安稽核。只能查、不能改或刪。
// 有閘道：查閘道的稽核檔（GET /api/gateway/audit，查詢本身也記一筆）；沒有閘道：查這台電腦的示範登入紀錄，並明說來源。
// 無障礙：篩選欄位都有 label；結果表有 caption 與 scope；分頁按鈕寫出頁碼；結果數用 role=status。
import { html } from '../../../scripts/lib/render.mjs';
import { pageHead, adminMeta, dataScript } from './_partials.mjs';
import { ACTION_LABEL, RESULT_LABEL, AUDIT_RETENTION_DAYS } from '../../client/admin/audit-rules.js';
export { layout } from './_layout.mjs';

export function pages() { return [{ path: '/admin/audit/', props: {}, noindex: true }]; }
export function meta() { return adminMeta('稽核紀錄', 'audit', ['/assets/js/admin/audit.js'], '依日期、事件、結果與帳號查詢後台稽核紀錄，檢查雜湊鏈完整性，匯出 CSV 或 ODS'); }

const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export function render(ctx) {
  const { site } = ctx;
  return html`
${pageHead({ title: '稽核紀錄', what: '後台所有登入、存取被拒、儲存、送審、核准、上線、等級調整與查詢都會留下紀錄。這頁用來查詢與匯出，紀錄本身不能修改或刪除。', flow: `資安稽核或事件調查時，依日期與帳號查詢 → 確認雜湊鏈完整 → 匯出 ODS 附在稽核報告。紀錄保存至少一年（設定 ${AUDIT_RETENTION_DAYS} 天），同時送到資訊室的集中式日誌。` })}
${dataScript('adm-audit-data', { today: site.today, units: Object.fromEntries(site.master.units.map((u) => [u.id, u.name])) })}
<div id="au-src" class="adm-box adm-box--note" role="status"><strong>示範站模式</strong>這裡沒有連上後台服務，下面查的是<strong>這台電腦</strong>的示範登入紀錄（登入、登出、拒絕存取、同意使用規範）。正式環境查的是後台服務的集中稽核檔。</div>
<section class="adm-card" aria-labelledby="au-f-h"><h2 id="au-f-h">查詢條件</h2>
<form id="au-form" class="adm-filters" role="search" aria-label="稽核紀錄查詢">
  <fieldset class="adm-range"><legend class="sr-only">查詢期間</legend>
  <div class="adm-field"><label for="au-from">從（台北時間）</label><input type="date" id="au-from" value="${addDays(site.today, -30)}"></div>
  <div class="adm-field"><label for="au-to">到</label><input type="date" id="au-to" value="${site.today}"></div>
  </fieldset>
  <div class="adm-field"><label for="au-action">事件</label><select id="au-action"><option value="">全部事件</option>${Object.entries(ACTION_LABEL).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></div>
  <div class="adm-field"><label for="au-result">結果</label><select id="au-result"><option value="">全部結果</option>${Object.entries(RESULT_LABEL).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></div>
  <div class="adm-field"><label for="au-actor">帳號或姓名</label><input type="search" id="au-actor" autocomplete="off" placeholder="例：demo-003"></div>
  <div class="adm-field adm-field--grow"><label for="au-q">細節包含</label><input type="search" id="au-q" autocomplete="off" placeholder="例：內容 ID、IP、單位"></div>
  <div class="adm-actions"><button type="submit" class="adm-btn">查詢</button><button type="button" class="adm-btn adm-btn--ghost" id="au-reset">近 30 天全部</button></div>
</form>
</section>
<section class="adm-card" aria-labelledby="au-r-h"><h2 id="au-r-h" tabindex="-1">結果</h2>
  <div id="au-chain"></div>
  <p class="adm-count-note" id="au-count" role="status" aria-live="polite">查詢中…</p>
  <div class="adm-actions"><button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="au-csv">匯出 CSV</button><button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" id="au-ods">匯出 ODS</button></div>
  <div class="adm-tablewrap" role="region" tabindex="0" aria-label="稽核紀錄，可捲動"><table class="adm-table" id="au-table"><caption class="sr-only">稽核紀錄查詢結果，新到舊</caption>
    <thead><tr><th scope="col">時間（台北）</th><th scope="col">事件</th><th scope="col">結果</th><th scope="col">帳號／姓名</th><th scope="col">單位</th><th scope="col">細節</th></tr></thead><tbody></tbody></table></div>
  <nav class="adm-actions" id="au-pager" aria-label="結果分頁"></nav>
</section>`;
}
