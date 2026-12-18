// @ts-check
// 共用「複製」處理（第一百零九輪，ChatGPT Dot #254；WCAG／網站無障礙規範 4.1.3 狀態訊息 AA）。
// 原本各頁自己 try { clipboard.writeText } catch { 略過 }，然後不管成敗都把按鈕改成「已複製」1.8 秒：
//   1. 剪貼簿被拒（權限、非 HTTPS、瀏覽器政策）時仍說「已複製」，使用者下一步貼上的是舊內容；
//   2. 結果只靠按鈕短暫改名，讀屏不一定念、念了按鈕名稱也跟著變。
// 現在的規則：
//   - 先用 Clipboard API，失敗再用 execCommand('copy')（舊瀏覽器、部分內嵌情境）；兩者都失敗才算失敗。
//   - 成功才說「已複製」；失敗說「無法複製」，並在按鈕後面放一個唯讀欄位、內容已全選，讓人手動複製。
//   - 結果寫進按鈕旁邊的 role=status 文字（看得到、讀屏也會念），按鈕名稱不變、焦點留在按鈕上。
// 這支檔案用動態 import 載入（ui.js 的 CDC.copy），不計入各頁「立即載入」的 JS 預算。

const LANGS = ['zh', 'en', 'ja', 'tl', 'vi', 'id', 'th'];
const MSG = {
  ok: ['已複製。', 'Copied.', 'コピーしました。', 'Nakopya na.', 'Đã sao chép.', 'Tersalin.', 'คัดลอกแล้ว'],
  fail: [
    '無法複製：瀏覽器不允許使用剪貼簿。請手動選取下方欄位的文字後複製。',
    'Could not copy: the browser blocked the clipboard. Select the text in the box below and copy it manually.',
    'コピーできませんでした（ブラウザがクリップボードを許可していません）。下の欄の文字を選択して手動でコピーしてください。',
    'Hindi makopya: hinarangan ng browser ang clipboard. Piliin ang teksto sa kahon sa ibaba at kopyahin nang mano-mano.',
    'Không thể sao chép: trình duyệt chặn bộ nhớ tạm. Hãy chọn văn bản trong ô bên dưới và sao chép thủ công.',
    'Tidak dapat menyalin: peramban memblokir papan klip. Pilih teks di kotak di bawah lalu salin secara manual.',
    'คัดลอกไม่ได้: เบราว์เซอร์ไม่อนุญาตให้ใช้คลิปบอร์ด โปรดเลือกข้อความในช่องด้านล่างแล้วคัดลอกเอง',
  ],
  field: ['要複製的內容', 'Text to copy', 'コピーする内容', 'Tekstong kokopyahin', 'Nội dung cần sao chép', 'Teks untuk disalin', 'ข้อความที่จะคัดลอก'],
};
const li = () => Math.max(0, LANGS.indexOf(String(document.documentElement.lang || 'zh').toLowerCase().slice(0, 2)));
export const msg = (k) => MSG[k][li()] ?? MSG[k][0];

/** 寫入剪貼簿；回傳是否真的成功（兩種方法都失敗才回 false） */
export async function writeClipboard(text) {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* 改用 execCommand */ }
  const active = /** @type {HTMLElement|null} */ (document.activeElement);
  const ta = document.createElement('textarea');
  ta.value = text; ta.readOnly = true; ta.tabIndex = -1; ta.setAttribute('aria-hidden', 'true');
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
  document.body.append(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  active?.focus?.({ preventScroll: true }); // execCommand 要先選取暫存欄位，焦點會被拿走；還給按鈕
  return ok;
}

/** 按鈕旁的狀態文字（role=status）：有 data-copy-status="id" 用指定元素，否則在按鈕後面建立一個並重複使用 */
function statusOf(btn) {
  const id = btn.dataset.copyStatus;
  const given = id && document.getElementById(id);
  if (given) return given;
  const nx = btn.nextElementSibling;
  if (nx?.classList.contains('c-copystatus')) return /** @type {HTMLElement} */ (nx);
  const s = document.createElement('span');
  s.className = 'c-copystatus'; s.setAttribute('role', 'status');
  btn.after(s);
  return s;
}

/**
 * 複製並回報結果。按鈕名稱與焦點都不動；結果寫在旁邊的狀態文字。
 * @param {HTMLElement} btn 觸發的按鈕
 * @param {string} text 要複製的文字
 * @param {{ ok?: string, fail?: string }} [o] 自訂成功／失敗訊息（例：「已複製引用」）
 * @returns {Promise<boolean>}
 */
export async function copyWithFeedback(btn, text, o = {}) {
  const ok = await writeClipboard(text);
  const st = statusOf(btn);
  let field = /** @type {HTMLTextAreaElement|null} */ (st.nextElementSibling?.classList.contains('c-copyfield') ? st.nextElementSibling : null);
  if (ok) field?.remove();
  else if (!field) {
    field = document.createElement('textarea');
    field.className = 'c-copyfield'; field.readOnly = true; field.rows = Math.min(6, Math.max(1, Math.ceil(text.length / 60)));
    field.setAttribute('aria-label', msg('field'));
    st.after(field);
  }
  if (field && !ok) { field.value = text; field.select(); btn.focus({ preventScroll: true }); }
  // 先清空再寫入：同一句連按兩次，讀屏才會再念一次
  st.textContent = '';
  setTimeout(() => { st.textContent = ok ? (o.ok || msg('ok')) : (o.fail || msg('fail')); }, 60);
  return ok;
}
