// /admin/volunteers/ 母語志工校閱（第一百一十三輪；docs/volunteer-translation.md、guide-staff §68）。
//
// 同事在這頁做三件事：
//   1. 確認志工共識的譯文：一級內容（疾病、疫苗、澄清、疫情）由權責單位的複核者看「中文原文／機器翻譯／志工版本／AI 回譯」後核可；
//      二級內容由內容總編輯（公關室）或權責單位核可。核可＝把譯文寫回內容、走寫入閘道的送審（四眼原則照舊）。
//   2. 志工意見不同、又沒有召集人可以裁決時，代為裁決。
//   3. 志工名冊：等級、貢獻、指派語言召集人、停權；匯出貢獻紀錄（之後決定回饋方式時用）。
// 建置時不放任何志工資料（志工資料是個資，不進 Git、不進 dist）；示範站讀這個瀏覽器在 /volunteer/ 的示範資料（localStorage）。
import { html } from '../../../scripts/lib/render.mjs';
import { pageHead, adminMeta } from './_partials.mjs';
import { STATE_LABEL, SCORE_VERSION, POINTS, TIER1_MULTIPLIER } from '../../client/volunteer-rules.js';
export { layout } from './_layout.mjs';

export function pages() { return [{ path: '/admin/volunteers/', props: {}, noindex: true }]; }
export function meta() { return adminMeta('志工校閱', 'volunteers', ['/assets/js/admin/volunteers.js'], '母語志工校閱的譯文確認、代為裁決、志工名冊與貢獻紀錄'); }

export function render(ctx) {
  const { url } = ctx;
  return html`
${pageHead({
    title: '志工校閱',
    what: '母語志工逐段校閱 AI 翻譯、另一位志工複核之後，譯文會到這裡等同事確認。一級內容（疾病、疫苗、澄清、疫情）要由權責單位的科長確認意思沒有改變；其他內容由公關室或權責單位上架。',
    flow: '志工用自己的帳號登入志工頁（不是機關 AD）；志工資料與貢獻紀錄存在機關資料庫。同事核可後，譯文和其他修改一樣送進「複核區」，由另一位同事核准才上線。',
  })}
<div id="vol-src" class="adm-box adm-box--note" role="status"><strong>示範站模式</strong>這裡讀的是這個瀏覽器在<a href="${url('/volunteer/', { noLang: true })}">母語志工頁</a>做的示範（切換示範志工，走完校閱與複核，再回來這裡）。</div>
<div class="adm-statrow" id="vol-stats" aria-live="polite"></div>

<section class="adm-card" aria-labelledby="vol-q-h">
  <h2 id="vol-q-h">等你確認</h2>
  <p class="adm-hint">狀態：${Object.entries(STATE_LABEL).filter(([k]) => ['unit-review', 'ready', 'dispute'].includes(k)).map(([, v]) => v).join('、')}。你能處理的會有按鈕；看得到但不能處理的，會寫原因。</p>
  <div class="adm-tablewrap" role="region" tabindex="0" aria-label="待確認清單，可捲動"><table class="adm-table" id="vol-queue"><caption class="sr-only">志工共識後待同事確認的譯文</caption>
    <thead><tr><th scope="col">內容</th><th scope="col">語言</th><th scope="col">分級</th><th scope="col">權責單位</th><th scope="col">狀態</th><th scope="col">志工</th><th scope="col">處理</th></tr></thead><tbody></tbody></table></div>
</section>

<section class="adm-card" id="vol-detail" aria-labelledby="vol-d-h" hidden>
  <h2 id="vol-d-h" tabindex="-1"></h2>
  <p id="vol-d-meta" class="adm-muted"></p>
  <p class="adm-hint">看三件事：<strong>數字與時間</strong>、<strong>對象與資格</strong>、<strong>要做／不要做的事</strong>。語氣與用字交給母語志工。自動檢查與 AI 回譯是輔助：模型也會錯，有疑問就退回，並寫下哪一段、為什麼。</p>
  <p><button type="button" class="adm-btn adm-btn--ghost" id="vol-back-btn">AI 回譯成中文</button> <span id="vol-back-msg" role="status" aria-live="polite" class="adm-muted"></span></p>
  <div class="adm-tablewrap" role="region" tabindex="0" aria-label="逐段比對，可捲動"><table class="adm-table" id="vol-segs"><caption class="sr-only">逐段比對：中文原文、原機器翻譯、志工版本、自動檢查與 AI 回譯</caption>
    <thead><tr><th scope="col">段落</th><th scope="col">中文原文</th><th scope="col">原機器翻譯</th><th scope="col">志工版本</th><th scope="col">檢查與回譯</th></tr></thead><tbody></tbody></table></div>
  <form id="vol-decide" class="adm-form">
    <div class="adm-field adm-field--wide"><label for="vol-note">附註（退回時必填：哪一段、為什麼）</label><textarea id="vol-note" rows="2" maxlength="300"></textarea></div>
    <div class="adm-actions"><button type="submit" class="adm-btn" data-result="publish" id="vol-publish">核可並送審</button><button type="submit" class="adm-btn adm-btn--ghost" data-result="return">退回志工重做</button><button type="button" class="adm-btn adm-btn--ghost" id="vol-close">關閉</button></div>
    <p id="vol-decide-msg" role="status" aria-live="polite"></p>
  </form>
  <form id="vol-resolve" class="adm-form" hidden>
    <p class="adm-box adm-box--warn">志工意見不同。召集人還沒裁決時，可以由你代為選擇（每段選一個版本）。</p>
    <div class="adm-actions"><button type="submit" class="adm-btn">送出裁決</button></div>
    <p id="vol-resolve-msg" role="status" aria-live="polite"></p>
  </form>
</section>

<section class="adm-card" aria-labelledby="vol-r-h">
  <h2 id="vol-r-h">志工名冊與貢獻</h2>
  <p class="adm-hint">貢獻點數是從原始紀錄算的（公式版本 ${SCORE_VERSION}：看一段 ${POINTS.reviewed}、修改被採用 ${POINTS['fix-kept']}、複核一段 ${POINTS.checked}、複核抓到錯 ${POINTS['check-caught']}、裁決 ${POINTS.resolved}、抓到注意力檢查 ${POINTS['gold-caught']}、漏掉 ${POINTS['gold-missed']}；一級內容 ×${TIER1_MULTIPLIER}）。回饋方式決定後改公式即可重算，紀錄不用重做。</p>
  <div class="adm-tablewrap" role="region" tabindex="0" aria-label="志工名冊，可捲動"><table class="adm-table" id="vol-roster"><caption class="sr-only">志工名冊：代號、暱稱、語言、等級與貢獻</caption>
    <thead><tr><th scope="col">代號</th><th scope="col">暱稱</th><th scope="col">語言</th><th scope="col">等級</th><th scope="col">點數</th><th scope="col">段落／複核</th><th scope="col">修改採用率</th><th scope="col">注意力檢查</th><th scope="col">時數（估）</th><th scope="col">處理</th></tr></thead><tbody></tbody></table></div>
  <div class="adm-actions"><button type="button" class="adm-btn adm-btn--ghost" id="vol-export">匯出貢獻紀錄（CSV）</button></div>
  <p id="vol-roster-msg" role="status" aria-live="polite"></p>
</section>`;
}
