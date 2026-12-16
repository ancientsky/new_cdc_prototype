// 第九十八輪（#206）：隱私權政策裡「會跟著程式變」的部分，改由建置時產生，避免政策落後於功能。
//   {{storage-keys}}           ← src/data/storage-keys.json（所有 localStorage／sessionStorage／Cookie 的登記簿）產生的表格
//   {{ask-log-retention-days}} ← site.config.mjs askLog.retentionDays（環境變數 ASK_LOG_RETENTION_DAYS，預設 90；docs/ask-log.md §7）
// 展開發生在頁面輸出時（src/templates/public/page.mjs 的 HTML 與 .md 版）。content 檔與 v1 API 保留佔位符原文：
// 後台「開啟修改、什麼都不改就存」要與 content 檔逐位元組相同（tests/round51-edit-preserve.test.mjs），不能在載入時就改寫內文。
// FORM_POLICY_TERMS：site.config.mjs forms 的每一個表單，在政策內文要出現的名稱；tests/round98-sec-privacy.test.mjs
// 會擋「新增表單卻沒寫進隱私權政策」（以前第九十四輪的四張表單就是這樣漏掉，#206）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const STORAGE_REGISTRY_FILE = 'src/data/storage-keys.json';
export const STORAGE_KEYS = JSON.parse(fs.readFileSync(path.join(ROOT, STORAGE_REGISTRY_FILE), 'utf8')).keys;

/** 表單設定鍵 → 政策內文必須出現的名稱（中文、英文） */
export const FORM_POLICY_TERMS = {
  careersApply: { zh: '線上報名', en: 'job application' },
  directorMailbox: { zh: '署長信箱', en: "Director-General's mailbox" },
  newsletter: { zh: '電子報訂閱', en: 'newsletter' },
  siteReport: { zh: '院所資訊有誤回報', en: 'clinic information error report' },
  archivesApply: { zh: '檔案應用線上申請', en: 'archives access application' },
  vicpApply: { zh: '預防接種受害救濟線上申請', en: 'vaccine injury compensation application' },
  vicpStatus: { zh: '救濟申請進度查詢', en: 'compensation status lookup' },
  mailboxSurvey: { zh: '署長信箱滿意度問卷', en: 'mailbox satisfaction survey' },
};

const STORAGE_LABEL = {
  zh: { localStorage: 'localStorage（關閉瀏覽器仍保留）', sessionStorage: 'sessionStorage（關閉分頁即清除）', cookie: 'Cookie' },
  en: { localStorage: 'localStorage (kept after closing the browser)', sessionStorage: 'sessionStorage (cleared when the tab closes)', cookie: 'Cookie' },
};
const WHO = { zh: { public: '一般讀者', staff: '只有後台同事', dev: '只有本機開發' }, en: { public: 'Everyone', staff: 'Staff only', dev: 'Local development only' } };
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** 登記簿 → Markdown 表格（zh-TW 或 en） */
export function storageKeysMarkdown(lang = 'zh-TW', keys = STORAGE_KEYS) {
  const L = lang === 'zh-TW' ? 'zh' : 'en';
  const head = L === 'zh' ? '| 名稱 | 儲存位置 | 誰會遇到 | 用途與內容 | 何時清除 |' : '| Name | Where | Who | Purpose and content | Cleared |';
  const rows = keys.map((k) => `| \`${cell(k.key)}\` | ${STORAGE_LABEL[L][k.storage]} | ${WHO[L][k.who]} | ${cell(k[L].purpose)} | ${cell(k[L].until)} |`);
  return [head, '| --- | --- | --- | --- | --- |', ...rows].join('\n');
}

/** 展開一段政策內文的佔位符 */
export function expandPrivacyText(text, { lang = 'zh-TW', config = {} } = {}) {
  if (typeof text !== 'string') return text;
  return text.replaceAll('{{storage-keys}}', storageKeysMarkdown(lang)).replaceAll('{{ask-log-retention-days}}', String(config.askLog?.retentionDays ?? 90));
}
