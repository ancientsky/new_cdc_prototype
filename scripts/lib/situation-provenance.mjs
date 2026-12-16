// 第一百輪（#219、#221）：疫情態勢的「數據來源」「分級判讀／核定」與「發布版本」——同一份規則給首頁、疫情頁、狀態浮層、RSS、API、JSON-LD 共用。
//
// #219：官方數據來源正確（疾管署新聞稿）不等於「四級狀態經疫情中心核定」。原型的狀態是依新聞稿用語整理的示意，
//   以前首頁與 RSS 卻寫「疫情中心人工發布」，疫情頁又寫「原型示意、非正式發布」，同一份資料兩種說法。
//   現在 current.json 用 classification 明寫狀態是誰判讀、有沒有核定；只有 status 為 approved 且填了核定者與日期，
//   畫面與 feed 才會寫「疫情中心核定」並顯示 approvedBy。沒有 classification 的舊檔一律當成未核定（寧可少掛名，不要誤掛名）。
// #221：同一天發布兩次（更正）時，RSS 以前只用發布日當 guid 與日期，第二版會被閱讀器當成同一則而去重。
//   現在每次核准發行有 revision（同日第幾版，預設 1）與 issuedAt（含時區的發行時間），版本 id 由這兩者決定：
//   第 1 版沿用舊格式 situation.<日期>（已發出的 guid 不變、不會重複通知），第 2 版起是 situation.<日期>.r<版次>。
//   重建同一版產生同一個 id（不靠建置時間），所以重新部署不會再通知一次。
import { toIsoDateTimeTW } from './dates.mjs';

/** 分級判讀／核定狀態。approved 必須同時有 approvedBy 與 approvedAt，缺一就降為 prototype（不誤掛名） */
export function sitClassification(sit) {
  const c = sit?.classification ?? {};
  const approved = c.status === 'approved' && !!c.approvedBy && !!c.approvedAt;
  return {
    status: approved ? 'approved' : 'prototype',
    approved,
    approvedBy: approved ? c.approvedBy : null,
    approvedAt: approved ? c.approvedAt : null,
    classifiedBy: c.classifiedBy ?? null,
    method: c.method ?? null,
  };
}

/** 中文一句話（RSS、API、JSON-LD 用；頁面走 i18n 字串 sit.class.*） */
export function classificationText(sit) {
  const c = sitClassification(sit);
  return c.approved ? `四級狀態由疫情中心核定（${c.approvedBy}，${c.approvedAt}）` : `四級狀態為${c.classifiedBy ? `${c.classifiedBy}` : '原型'}依官方數據與新聞稿用語判讀，未經疫情中心核定`;
}

/** 這一次發行的版本 id、版次與 pubDate 用的時間 */
export function sitVersion(sit) {
  const rev = Number.isInteger(sit?.revision) && sit.revision > 1 ? sit.revision : 1;
  const id = rev > 1 ? `situation.${sit.publishedAt}.r${rev}` : `situation.${sit.publishedAt}`;
  return { id, revision: rev, issuedAt: toIsoDateTimeTW(sit?.issuedAt ?? sit?.publishedAt), supersedes: sit?.supersedes ?? null, correction: sit?.correction ?? null };
}

/** 現行＋歷次發行 → 依發行時間新到舊、以版本 id 去重（同日兩版都保留） */
export function sitReleases(sit) {
  const seen = new Set();
  return [sit, ...(sit?.history ?? [])]
    .filter((s) => s?.publishedAt)
    .map((s) => ({ s, v: sitVersion(s) }))
    .filter(({ v }) => (seen.has(v.id) ? false : seen.add(v.id)))
    .sort((a, b) => String(b.v.issuedAt).localeCompare(String(a.v.issuedAt)) || b.v.revision - a.v.revision);
}
