// /admin/newsletter/ 電子報名單管理（第一百零七輪；docs/deploy.md §11.6、guide-staff §65）。
//
// 這頁在建置時不放任何訂閱者資料：名單是個資，不能進 Git，也不能進 dist/。資料一律在瀏覽器執行時才取得——
//   有閘道（npm run dev、正式環境）：GET/POST /api/gateway/newsletter/*（遮罩、角色、稽核由伺服器把關）；
//   沒有閘道（GitHub Pages 示範站）：讀「這個瀏覽器」在 /subscribe/ 做的模擬訂閱（localStorage），並明說來源。
// 只給內容總編輯（公關室）與平台管理（資訊室）；完整信箱只有平台管理能匯出（auth-rules.js PAGE_RULES、newsletter-admin-rules.js）。
// 無障礙：表單欄位都有 label；結果表有 caption 與 scope；查詢與操作結果用 role=status；停寄是頁內表單、不用彈出視窗。
import { html } from '../../../scripts/lib/render.mjs';
import { pageHead, adminMeta } from './_partials.mjs';
import { STATUS_LABEL, SUPPRESS_REASONS, EXPORT_REASON_MIN, NOTE_MAX } from '../../client/newsletter-admin-rules.js';
import { TOPIC_IDS, topicName } from '../../client/subscribe-rules.js';
export { layout } from './_layout.mjs';

export function pages() { return [{ path: '/admin/newsletter/', props: {}, noindex: true }]; }
export function meta() { return adminMeta('電子報名單', 'newsletter', ['/assets/js/admin/newsletter.js'], '電子報訂閱人數、遮罩名單、查詢單一信箱、代為停寄與匯出（留稽核紀錄）'); }

const topicOptions = () => TOPIC_IDS.map((t) => html`<option value="${t}">${topicName(t, 'zh-TW')}</option>`);

export function render(ctx) {
  const { url } = ctx;
  return html`
${pageHead({
    title: '電子報名單',
    what: '看有多少人訂閱電子報、訂了哪些主題；民眾來電說「沒收到信」或「請幫我退訂」時，用對方給的信箱查狀態、代為停寄。名單一律只顯示遮罩信箱（例：a***@example.com）。',
    flow: '名單保存在機關自己的資料庫，寄送由系統排程直接讀取、交給寄信服務一封一封寄出；同事不需要下載名單來寄信。查看、查詢、停寄、匯出都會留下稽核紀錄。',
  })}
<div id="nl-src" class="adm-box adm-box--note" role="status"><strong>示範站模式</strong>這裡沒有連上後台服務，下面是<strong>這個瀏覽器</strong>在「訂閱與通知」頁（/subscribe/）做的模擬訂閱。先去訂閱一次，再回來就看得到自己。</div>

<div class="adm-statrow" id="nl-stats" aria-live="polite"></div>

<section class="adm-card" aria-labelledby="nl-topic-h">
  <h2 id="nl-topic-h">各主題的訂閱人數 <span class="adm-muted">（只算已確認、真的會收到信的人）</span></h2>
  <div class="adm-tablewrap" role="region" tabindex="0" aria-label="各主題人數，可捲動"><table class="adm-table" id="nl-topics"><caption class="sr-only">各主題、頻率、信件語言的已確認訂閱人數</caption>
    <thead><tr><th scope="col">項目</th><th scope="col">人數</th></tr></thead><tbody></tbody></table></div>
</section>

<section class="adm-card" aria-labelledby="nl-lookup-h">
  <h2 id="nl-lookup-h">查詢單一信箱</h2>
  <form id="nl-lookup-form" class="adm-filters" role="search" aria-label="查詢訂閱信箱">
    <div class="adm-field adm-field--grow"><label for="nl-email">民眾提供的信箱</label><input type="email" id="nl-email" autocomplete="off" spellcheck="false" required maxlength="254" placeholder="name@example.com"></div>
    <div class="adm-actions"><button type="submit" class="adm-btn">查詢</button></div>
  </form>
  <div id="nl-lookup-out" role="status" aria-live="polite"></div>
  <p class="adm-hint">用在客服：先確認對方是信箱主人（例如請對方從該信箱來信），再查。查詢只顯示遮罩信箱與狀態，查詢本身會留稽核紀錄。</p>
</section>

<section class="adm-card" aria-labelledby="nl-list-h">
  <h2 id="nl-list-h" tabindex="-1">名單</h2>
  <form id="nl-filter" class="adm-filters" aria-label="名單篩選">
    <div class="adm-field"><label for="nl-status">狀態</label><select id="nl-status"><option value="">全部</option>${Object.entries(STATUS_LABEL).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></div>
    <div class="adm-field"><label for="nl-topic">主題</label><select id="nl-topic"><option value="">全部主題</option>${topicOptions()}</select></div>
    <div class="adm-actions"><button type="submit" class="adm-btn">篩選</button></div>
  </form>
  <p class="adm-count-note" id="nl-count" role="status" aria-live="polite">讀取中…</p>
  <div class="adm-tablewrap" role="region" tabindex="0" aria-label="訂閱名單，可捲動"><table class="adm-table" id="nl-table"><caption class="sr-only">電子報訂閱名單（信箱已遮罩），最近異動的在前</caption>
    <thead><tr><th scope="col">信箱（遮罩）</th><th scope="col">狀態</th><th scope="col">主題</th><th scope="col">頻率／語言</th><th scope="col">時間</th><th scope="col">處理</th></tr></thead><tbody></tbody></table></div>
  <nav class="adm-actions" id="nl-pager" aria-label="名單分頁"></nav>
</section>

<section class="adm-card" id="nl-suppress" aria-labelledby="nl-sup-h" hidden>
  <h2 id="nl-sup-h" tabindex="-1">停寄 <span id="nl-sup-who"></span></h2>
  <p>停寄後這個信箱不會再收到任何電子報，系統<strong>不會</strong>寄通知信給對方。之後對方若要再訂閱，必須自己到訂閱頁重新申請並點確認信。</p>
  <form id="nl-sup-form">
    <input type="hidden" id="nl-sup-id">
    <div class="adm-field"><label for="nl-sup-reason">停寄原因</label><select id="nl-sup-reason" required>${Object.entries(SUPPRESS_REASONS).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></div>
    <div class="adm-field adm-field--grow"><label for="nl-sup-note">附註（選填；原因選「其他」時必填）</label><textarea id="nl-sup-note" rows="2" maxlength="${NOTE_MAX}" aria-describedby="nl-sup-note-hint"></textarea>
      <p class="adm-hint" id="nl-sup-note-hint">不要寫信箱、電話等個人資料：附註會進稽核紀錄。例：「12/17 來信要求停寄」。</p></div>
    <div class="adm-actions"><button type="submit" class="adm-btn adm-btn--danger">確定停寄</button><button type="button" class="adm-btn adm-btn--ghost" id="nl-sup-cancel">取消</button></div>
    <p id="nl-sup-msg" role="status" aria-live="polite"></p>
  </form>
</section>

<section class="adm-card" aria-labelledby="nl-exp-h">
  <h2 id="nl-exp-h">匯出完整名單</h2>
  <p id="nl-exp-who" class="adm-box adm-box--note">只有<strong>平台管理（資訊室）</strong>可以匯出含完整信箱的名單，例如搬遷到新的寄信服務、或配合個資稽核。公關室寄電子報不需要匯出：寄送由系統排程直接讀名單。</p>
  <form id="nl-exp-form" class="adm-filters" aria-label="匯出名單">
    <div class="adm-field"><label for="nl-exp-topic">主題</label><select id="nl-exp-topic"><option value="">全部主題</option>${topicOptions()}</select></div>
    <div class="adm-field adm-field--grow"><label for="nl-exp-reason">匯出原因（必填，至少 ${EXPORT_REASON_MIN} 個字）</label><input type="text" id="nl-exp-reason" maxlength="200" autocomplete="off" placeholder="例：搬遷到新寄信服務，簽陳 1150123 號"></div>
    <div class="adm-actions"><button type="submit" class="adm-btn adm-btn--ghost" data-fmt="csv">匯出 CSV</button><button type="submit" class="adm-btn adm-btn--ghost" data-fmt="ods">匯出 ODS</button></div>
  </form>
  <p id="nl-exp-msg" role="status" aria-live="polite"></p>
  <p class="adm-hint">只匯出「已確認」的人。檔案含個資：存在機關核可的位置、用完即刪，不要寄到個人信箱或上傳雲端硬碟。每次匯出都記下帳號、時間、主題、筆數與原因，可在 <a href="${url('/admin/audit/', { noLang: true })}">稽核紀錄</a> 查到。</p>
</section>

<section class="adm-card" aria-labelledby="nl-how-h">
  <h2 id="nl-how-h">正式環境的名單怎麼保管</h2>
  <ol>
    <li>名單存在機關自己的資料庫（信箱加密保存、退訂與確認用的代碼只存雜湊），不存在寄信服務的聯絡人清單裡。</li>
    <li>寄送時由系統排程篩出這期該收的人，一封一封連同各自的退訂連結交給寄信服務；寄信服務只知道「這一封寄給誰、內容是什麼」。</li>
    <li>寄信服務回報「信箱不存在」或「被檢舉為垃圾信」時，系統自動停寄（等同這頁的「停寄」，原因分別是硬退信、檢舉）。</li>
    <li>未確認的申請 7 天後自動刪除；已退訂的只留「不要再寄」的紀錄。</li>
  </ol>
  <p class="adm-hint">技術細節與驗收方式：docs/deploy.md 第 11 節。</p>
</section>`;
}
