// /admin/shortlinks/ 短網址（第七十八輪，docs/shortlinks.md 第 7 節、guide-staff §63）：列出 at.cdc.gov.tw 的每個碼與目標、搜尋，
// 以及「產生短網址」：選站內內容（或填白名單內的站外網址）→ 產生不衝突的碼 → 下載 JSON 或經寫入閘道送出（快車道：只是指向已上線內容）。
// QR code 在建置時產生（/qr/{碼}.svg），這頁不在瀏覽器裡算——QR 套件只在建置端，不進前端程式。
import { html } from '../../../scripts/lib/render.mjs';
import { pageHead, adminMeta, dataScript, gatewayPanel, unitOptions, frontPath, TYPE_LABEL } from './_partials.mjs';
import { shortlinkState } from '../../../scripts/lib/emit-api.mjs';
import { SHORTLINK_STATUS_LABELS } from '../../../scripts/lib/shortlinks.mjs';
import { PURPOSES, SAFE_ALPHABET } from '../../client/shortlink-rules.js';
import { isPublic, nowOf } from '../../../scripts/lib/lanes.mjs';
export { layout } from './_layout.mjs';

export function pages() {
  return [{ path: '/admin/shortlinks/', props: {}, noindex: true }];
}
export function meta() {
  return adminMeta('短網址', 'shortlinks', ['/assets/js/admin/shortlinks.js']);
}

const BADGE = { active: 'ok', scheduled: 'info', broken: 'bad', expired: 'gray', inactive: 'gray' };

export function render(ctx) {
  const { site, url } = ctx;
  const st = site.shortlinkState ?? shortlinkState(site);
  const now = nowOf(site);
  // 可以選的站內內容：已公開、現行版、有前台頁（Banner、主題等沒有頁面的不列）
  const contents = site.all
    .filter((i) => isPublic(i, now) && !i.gov?.superseded && frontPath(i) && frontPath(i) !== '/')
    .map((i) => ({ id: i.id, title: i.title, type: TYPE_LABEL[i.type] ?? i.type, path: frontPath(i), owner: i.owner }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const data = {
    today: site.today,
    host: st.host,
    allowedHosts: site.config.shortlinks?.allowedHosts ?? [],
    purposes: PURPOSES,
    taken: [...st.items.map((r) => r.token), ...st.retired.map((t) => t.token)],
    active: Object.fromEntries(st.active.map((r) => [r.token, { qr: url(r.qrPath, { noLang: true }), target: r.path ?? r.redirect }])),
    contents,
    base: site.config.basePath,
  };
  const target = (r) =>
    r.path
      ? html`<a href="${url(r.path, { noLang: true })}"><code>${r.path}</code></a>`
      : r.redirect
        ? html`<code>${r.redirect}</code>`
        : r.requestedContentId
          ? html`<code>${r.requestedContentId}</code>`
          : html`<code>${r.requestedUrl ?? r.oldTarget ?? '—'}</code>`;
  return html` ${pageHead({ title: '短網址', what: `${st.host}/{6 碼} 的短網址：印在衛教單張、海報、簡報上，或做成 QR code。每個碼指向一筆站內內容（內容搬家、出新版時自動跟著走）或白名單內的政府網站；失效時權責單位會收到待辦。`, flow: '產生 → 儲存／送出（快車道：檢查通過約 3 分鐘上線，公關室 24 小時內複核）→ 上線後在下方清單下載 QR code。沒有寫入閘道時下載 JSON，放到 content/shortlinks/ 開 PR。' })}
    ${dataScript('adm-sl-data', data)}
    <div class="adm-box ${st.problems.length ? 'adm-box--warn' : 'adm-box--ok'}">
      <strong>轉址中 ${st.active.length} 個、目標有問題 ${st.problems.length} 個、退役 ${st.retired.length} 個</strong
      >${st.problems.length ? html`：${st.problems.map((r) => r.shortLabel).join('、')}（見<a href="${url('/admin/todos/', { noLang: true })}">連動待辦</a>）` : '。'}碼的英文字母分大小寫；新碼不用
      0 O o 1 l I。
    </div>
    <section class="adm-card" aria-labelledby="sl-list-h">
      <h2 id="sl-list-h">短網址清單</h2>
      <div class="adm-field"><label for="sl-search">搜尋（碼、名稱、目標、權責單位）</label><input type="search" id="sl-search" autocomplete="off" /></div>
      <p class="adm-muted" id="sl-count" role="status" aria-live="polite"></p>
      <div class="adm-tablewrap" role="region" tabindex="0" aria-label="表格，可捲動">
        <table class="adm-table">
          <caption>
            content/shortlinks/：${st.items.length} 個碼；退役清單 content/shortlinks/_retired.json。
          </caption>
          <thead>
            <tr>
              <th scope="col">短網址</th>
              <th scope="col">名稱</th>
              <th scope="col">目標</th>
              <th scope="col">權責單位</th>
              <th scope="col">用途</th>
              <th scope="col">狀態</th>
              <th scope="col">QR code</th>
            </tr>
          </thead>
          <tbody>
            ${st.items.map(
              (r) =>
                html`<tr
                  data-sl-row
                  data-text="${[r.token, r.title, r.path, r.redirect, r.requestedContentId, r.ownerName, r.purposeLabel].filter(Boolean).join(' ').toLowerCase()}"
                >
                  <td><code translate="no">${r.shortLabel}</code>${r.legacy ? html`<br /><span class="adm-badge adm-badge--gray">舊站匯入</span>` : ''}</td>
                  <td>${r.title}</td>
                  <td>
                    ${target(r)}${r.via === 'content-current' ? html`<br /><span class="adm-muted">原指向失效版，已跟到現行版</span>` : r.via === 'legacy-map' ? html`<br /><span class="adm-muted">舊目標經 legacy-map 對到新頁</span>` : ''}${r.problem ? html`<br /><strong>${r.problem.text}</strong>` : ''}
                  </td>
                  <td>${r.ownerName}</td>
                  <td>${r.purposeLabel}${r.expiresAt ? html`<br /><span class="adm-muted">有效到 ${r.expiresAt}</span>` : ''}</td>
                  <td><span class="adm-badge adm-badge--${BADGE[r.status] ?? 'gray'}">${SHORTLINK_STATUS_LABELS[r.status] ?? r.status}</span></td>
                  <td>${r.status === 'active' ? html`<a href="${url(r.qrPath, { noLang: true })}" download="qr-${r.token}.svg">下載 SVG</a>` : '—'}</td>
                </tr>`,
            )}
            ${st.retired.map(
              (t) =>
                html`<tr data-sl-row data-text="${`${t.token} 退役 ${t.note ?? ''}`.toLowerCase()}">
                  <td><code translate="no">${st.host}/${t.token}</code></td>
                  <td>${t.note ?? '—'}</td>
                  <td>—（回 410）</td>
                  <td>—</td>
                  <td>—</td>
                  <td><span class="adm-badge adm-badge--gray">退役（${t.retiredAt}）</span></td>
                  <td>—</td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>
    </section>
    <div class="adm-split">
      <section class="adm-card" aria-labelledby="sl-form-h">
        <h2 id="sl-form-h">產生短網址</h2>
        <form id="sl-form" class="adm-form" novalidate>
          <fieldset class="adm-fieldset">
            <legend>要指向哪裡</legend>
            <div class="adm-pills">
              <label class="adm-pill"><input type="radio" name="sl-kind" value="content" checked /><span>站內內容（建議）</span></label
              ><label class="adm-pill"><input type="radio" name="sl-kind" value="url" /><span>站外網址</span></label>
            </div>
            <div class="adm-field" id="sl-content-wrap">
              <label for="sl-content">站內內容（輸入標題或 ID 選取）</label
              ><input type="text" id="sl-content" list="sl-content-list" autocomplete="off" aria-describedby="sl-content-hint" />
              <datalist id="sl-content-list">${contents.map((c) => html`<option value="${c.id}">${c.title}（${c.type}）</option>`)}</datalist>
              <span class="adm-hint" id="sl-content-hint">存的是內容 ID，不是網址：內容改網址、出新版時，短網址自動指到現在的網址。</span
              ><span class="adm-muted" id="sl-content-path"></span>
            </div>
            <div class="adm-field" id="sl-url-wrap" hidden>
              <label for="sl-url">站外網址（https://）</label><input type="url" id="sl-url" inputmode="url" autocomplete="off" aria-describedby="sl-url-hint" />
              <span class="adm-hint" id="sl-url-hint"
                >只能是政府網站（${(site.config.shortlinks?.allowedHosts ?? []).join('、')}），防止短網址被拿去包裝釣魚網站。新站有的內容請選站內內容。</span
              >
            </div>
          </fieldset>
          <div class="adm-field">
            <label for="sl-title">名稱（給同事看，例：登革熱防治海報 2027 年版）</label><input type="text" id="sl-title" maxlength="120" />
          </div>
          <div class="adm-grid adm-grid--2">
            <div class="adm-field">
              <label for="sl-owner">權責單位（目標失效時待辦給誰）</label
              ><select id="sl-owner">
                ${unitOptions(site, { all: false })}
              </select>
            </div>
            <div class="adm-field">
              <label for="sl-purpose">用途</label
              ><select id="sl-purpose">
                ${Object.entries(PURPOSES)
                  .filter(([k]) => k !== 'legacy')
                  .map(([k, v]) => html`<option value="${k}">${v}</option>`)}
              </select>
            </div>
          </div>
          <div class="adm-field">
            <label for="sl-expires">有效到（選填）</label><input type="date" id="sl-expires" aria-describedby="sl-expires-hint" /><span
              class="adm-hint"
              id="sl-expires-hint"
              >印刷品請留白：單張發出去就收不回來。簡報、活動用的可以設期限，隔天起回「已失效」。</span
            >
          </div>
          <div class="adm-bigswitch">
            <div>
              <p class="adm-muted" style="margin:0">短網址</p>
              <p class="adm-bigswitch__state" id="sl-short" role="status" aria-live="polite" translate="no"></p>
            </div>
            <div class="adm-actions" style="margin-left:auto">
              <button type="button" class="adm-btn adm-btn--ghost" id="sl-regen">換一個碼</button
              ><button type="button" class="adm-btn adm-btn--ghost" id="sl-copy-short">複製短網址</button>
            </div>
          </div>
          <p class="adm-hint">
            碼由系統隨機產生：只用 ${SAFE_ALPHABET.length} 個不易認錯的字元（不含 0 O o 1 l I），不會與既有的碼、退役的碼，或「只差大小寫」的碼重複。
          </p>
          <div id="sl-qr" class="adm-box adm-box--note"></div>
          <div id="sl-warn"></div>
          <div class="adm-actions">
            <button type="button" class="adm-btn adm-btn--ghost" id="sl-copy">複製 JSON</button
            ><button type="button" class="adm-btn" id="sl-dl">下載 JSON</button>
          </div>
          <p class="adm-muted" id="sl-msg" role="status" aria-live="polite"></p>
        </form>
        ${gatewayPanel('儲存草稿＝只有你看得到；送出＝走快車道，機器檢查通過即上線（短網址只是指向已上線的內容），公關室 24 小時內複核。上線後回到這頁的清單下載 QR code。')}
      </section>
      <section class="adm-card" aria-labelledby="sl-out-h">
        <h2 id="sl-out-h">短網址 JSON</h2>
        <p class="adm-card__sub">存成 <code id="sl-file">content/shortlinks/…json</code>（檔名由碼推出：小寫＋大寫位置，Windows／macOS 上不會撞名）。</p>
        <pre class="adm-pre" id="sl-out" tabindex="0">{ }</pre>
        <details class="adm-details" style="margin-top:var(--sp-3)">
          <summary>規則摘要（給同事）</summary>
          <ul class="adm-list">
            <li>短網址固定用 302 轉址：目標以後可以改，瀏覽器不會永久記住舊目標。</li>
            <li>目標內容下架、找不到、或站外網址不在白名單：碼會暫時回「已失效」並開待辦給權責單位；其他內容照常上線。</li>
            <li>不用的碼請放進退役清單（content/shortlinks/_retired.json），永遠不會被重用到別的內容；改退役清單要人審（一般車道）。</li>
            <li>不要用外部短網址服務：外部服務可能停止營運、改規則或插廣告，印出去的碼就全部失效，也無法稽核誰建了什麼。</li>
          </ul>
        </details>
      </section>
    </div>`;
}
