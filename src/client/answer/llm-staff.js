// 答案頁「進階」裡的 BYOK 金鑰欄位（畫面與事件）。第九十八輪自 answer/ui.js 搬出：只有已登入後台的同事（staffSessionActive）才會用到，
// 由 ui.js 在確認同事身分後才 import()；一般讀者不下載這段（與 llm.js 用到才載入同一個做法，見 docs/ask-search-llm.md §22）。程式碼未改。
import { getKey, setKey, getModel, setModel, llmModels } from './llm-key.js';

export function setupStaffKey(adv, llmEnabled, LLM_ON_KEY) {
  let keyInput = document.getElementById('llm-key');
  const body = adv.querySelector('.c-advanced__body') ?? adv;
  if (!keyInput) {
    body.insertAdjacentHTML(
      'afterbegin',
      '<p><label for="llm-key"><b>Anthropic API key</b></label><br><input id="llm-key" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-…" class="c-input"></p>',
    );
    keyInput = document.getElementById('llm-key');
  }
  const has = !!getKey();
  if (has) keyInput.value = '••••••••••••';
  keyInput.insertAdjacentHTML(
    'afterend',
    `
    <span class="c-llm-ctl">
      <button type="button" class="c-btn c-btn--sm" data-llm="save">儲存</button>
      <button type="button" class="c-btn c-btn--sm c-btn--ghost" data-llm="clear">清除</button>
      <label>模型 <select data-llm="model">${llmModels()
        .map((m) => `<option value="${m}"${m === getModel() ? ' selected' : ''}>${m}</option>`)
        .join('')}</select></label>
      <label><input type="checkbox" data-llm="enabled"${llmEnabled() ? ' checked' : ''}> 使用 LLM 模式</label>
    </span>
    <span class="c-llm-note muted" role="status">${has ? '已設定 key（只存在這個分頁，關閉即清除）' : '未設定：使用抽取式整理（不呼叫任何模型）'}</span>
    <small class="c-llm-privacy">同事示範用。key 只存在這個分頁的工作階段（sessionStorage <code>cdc.llmKey</code>），關閉分頁即清除；由瀏覽器直接呼叫 api.anthropic.com，不經過本站伺服器；送出前問題已遮蔽個資，只送出官方片段。用完請按「清除」。</small>`,
  );
  const note = adv.querySelector('.c-llm-note');
  adv.addEventListener('click', (e) => {
    const b = e.target.closest('[data-llm]');
    if (!b) return;
    if (b.dataset.llm === 'save') {
      const v = keyInput.value.trim();
      if (v && !v.startsWith('••')) {
        setKey(v);
        try {
          sessionStorage.setItem(LLM_ON_KEY, '1');
        } catch {
          /* ignore */
        }
        keyInput.value = '••••••••••••';
        note.textContent = '已儲存。重新提問即使用 LLM 模式。';
        adv.querySelector('[data-llm="enabled"]').checked = true;
      }
    }
    if (b.dataset.llm === 'clear') {
      setKey('');
      keyInput.value = '';
      note.textContent = '已清除 key，回到抽取式整理。';
      adv.querySelector('[data-llm="enabled"]').checked = false;
    }
  });
  adv.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset?.llm === 'model') setModel(t.value);
    if (t.dataset?.llm === 'enabled') {
      try {
        sessionStorage.setItem(LLM_ON_KEY, t.checked ? '1' : '0');
      } catch {
        /* ignore */
      }
    }
  });
}
