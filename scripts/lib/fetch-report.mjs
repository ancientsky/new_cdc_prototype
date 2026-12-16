// @ts-check
// npm run fetch 的結果報告（第九十八輪 #203，docs/open-data-catalog.md §2）。
// 為什麼要有：pages.yml 的抓取步驟設 continue-on-error（抓不到官方資料不能讓整站停擺），
// 結果 data.cdc.gov.tw 的 CKAN 目錄從 2026-11 起每次都「fetch failed」，記錄裡只有一行、步驟仍是綠勾，兩個半月沒人發現。
// 現在每次執行都：(1) 在 GitHub Actions 的執行摘要（GITHUB_STEP_SUMMARY）寫一張表；(2) 每個失敗來源發一則 ::warning::，
// 會出現在該次執行的 Annotations，不必翻記錄。pages.yml 不用改：GITHUB_STEP_SUMMARY 本來就傳給每個 run 步驟。
import fs from 'node:fs';

/**
 * Node 內建 fetch 連線失敗時只丟「TypeError: fetch failed」，真正原因（ECONNRESET、ENOTFOUND、UND_ERR_CONNECT_TIMEOUT、憑證錯誤…）在 e.cause。
 * 以前快照只記 e.message，所以 lastLiveAttempt.reason 永遠是「fetch failed」，看不出是被擋、DNS 還是逾時。
 * @param {any} e
 */
export function describeFetchError(e) {
  const msg = String(e?.message ?? e ?? '未知錯誤');
  const c = e?.cause;
  if (!c) return msg;
  const code = c.code ?? c.errno ?? null;
  const detail = String(c.message ?? '').trim();
  const extra = [code, detail && detail !== String(code) ? detail : null].filter(Boolean).join(' ');
  return extra ? `${msg}（${extra}）`.slice(0, 600) : msg;
}

/** @typedef {{ label: string, ok: boolean, detail?: string|null }} FetchResult */

/**
 * 執行摘要的 Markdown（純函式，測試用）。
 * @param {FetchResult[]} results
 * @param {{ now?: string, mode?: string }} [opt]
 */
export function fetchReportMarkdown(results, { now = new Date().toISOString(), mode = 'full' } = {}) {
  const failed = results.filter((r) => !r.ok);
  const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const lines = [
    `## 官方資料抓取（npm run fetch${mode === 'full' ? '' : ` ${mode}`}）`,
    '',
    failed.length
      ? `> [!WARNING]\n> ${failed.length} 個來源失敗，網站沿用已提交的快照：${failed.map((r) => r.label).join('、')}。這一步設 continue-on-error，建置仍會綠勾；失敗會在後台「每日待辦」列出（資料目錄同步失敗由資訊室處理）。`
      : '全部來源成功。',
    '',
    '| 來源 | 結果 | 說明 |',
    '| --- | --- | --- |',
    ...results.map((r) => `| ${esc(r.label)} | ${r.ok ? '✅ 成功' : '❌ 失敗，沿用快照'} | ${esc(r.detail)} |`),
    '',
    `<sub>執行時間 ${now}；詳見 docs/open-data-catalog.md §2</sub>`,
    '',
  ];
  return lines.join('\n');
}

/**
 * 有 GITHUB_STEP_SUMMARY 就附加摘要；每個失敗來源回傳一行 ::warning::（呼叫端印到 stdout）。本機執行（沒有該環境變數）只回傳警告字串。
 * @param {FetchResult[]} results
 * @param {{ env?: Record<string, string|undefined>, now?: string, mode?: string }} [opt]
 */
export function reportFetchResults(results, { env = process.env, now, mode } = {}) {
  if (!results.length) return [];
  const file = env.GITHUB_STEP_SUMMARY;
  if (file) {
    try {
      fs.appendFileSync(file, fetchReportMarkdown(results, { now, mode }) + '\n');
    } catch {
      /* 摘要寫不進去不影響抓取結果 */
    }
  }
  const prefix = env.GITHUB_ACTIONS ? '::warning title=官方資料抓取失敗::' : '⚠ ';
  return results.filter((r) => !r.ok).map((r) => `${prefix}${r.label}：${String(r.detail ?? '').replace(/\r?\n/g, ' ')}（沿用既有快照；docs/open-data-catalog.md §2）`);
}
