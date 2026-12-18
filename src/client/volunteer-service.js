// 母語志工校閱的狀態機（第一百一十二輪；docs/volunteer-translation.md §4）。瀏覽器示範後端與日後的伺服器端共用同一份。
//
// 和電子報（subscribe-service.js）同一個做法：這裡只放規則，儲存由呼叫端注入——
//   瀏覽器示範（GitHub Pages）：load／save＝localStorage，志工頁與後台 /admin/volunteers/ 讀同一份，一個瀏覽器就能走完整個流程；
//   正式版：load／save 換成機關資料庫（志工資料是個資，不進 Git），規則原樣照做。
// catalog(taskId) 回傳任務的段落與屬性（建置時從內容 JSON 產生，v1/volunteer/）；伺服器端版本一定要自己算段落、不能信任瀏覽器送來的段落。
// 回傳一律是 { ok: true, … } 或 { ok: false, error, message }。
import {
  STORE_KEY, LOCK_MS, TIER1_TYPES, makeGold, goldCaught, combine, resolveDisputes, afterConsensus, contribution, levelFor, can,
  wordCount, capMinutes,
} from './volunteer-rules.js';

export { STORE_KEY };
export const NICK_MAX = 24;

const empty = () => ({ version: 1, seq: 0, volunteers: [], tasks: {}, events: [] });
const hash = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
export const taskIdOf = (itemId, lang) => `${itemId}@${lang}`;

/**
 * @param {{ load: () => any, save: (d: any) => void, catalog: (taskId: string) => ({ itemId: string, lang: string, type: string, title?: string, owner?: string, segments: any[] } | null), now?: () => number }} deps
 */
export function createVolunteerService({ load, save, catalog, now = () => Date.now() }) {
  const no = (error, message) => ({ ok: false, error, message });
  const open = () => { const d = load(); return d && Array.isArray(d.volunteers) ? d : empty(); };
  const iso = () => new Date(now()).toISOString();
  const vol = (d, vid) => d.volunteers.find((v) => v.vid === vid && !v.suspended);
  const levelOf = (d, v) => levelFor(contribution(d.events, v.vid), { passedOnboarding: v.passedOnboarding, appointed: v.appointed });
  const tierOf = (type) => (TIER1_TYPES.includes(type) ? 1 : 2);
  const ev = (d, e) => d.events.push({ at: iso(), ...e });
  const taskOf = (d, id) => {
    if (!d.tasks[id]) { const c = catalog(id); if (!c) return null; d.tasks[id] = { id, itemId: c.itemId, lang: c.lang, type: c.type, state: 'open', history: [] }; }
    return d.tasks[id];
  };
  const locked = (t, vid) => t.lockBy && t.lockBy !== vid && Date.parse(t.lockUntil) > now();
  const log = (t, by, what, note) => t.history.push({ at: iso(), by, what, ...(note ? { note } : {}) });

  /** 報名：只收暱稱（可不公開）、語言、是否願意具名致謝。聯絡方式正式版存在機關資料庫，這裡只留遮罩 */
  function register({ nickname, langs, credit = false, contactMasked = '' }) {
    const nick = String(nickname ?? '').trim();
    if (!nick || nick.length > NICK_MAX) return no('nickname', `暱稱要 1–${NICK_MAX} 個字`);
    const ls = [...new Set((langs ?? []).filter((l) => ['en', 'ja', 'tl', 'vi', 'id', 'th'].includes(l)))];
    if (!ls.length) return no('langs', '至少選一種母語');
    const d = open();
    d.seq += 1;
    const v = { vid: `V-${String(d.seq).padStart(4, '0')}`, nickname: nick, langs: ls, credit: !!credit, contactMasked: String(contactMasked).slice(0, 80), passedOnboarding: false, appointed: false, suspended: false, joinedAt: iso() };
    d.volunteers.push(v);
    save(d);
    return { ok: true, volunteer: v };
  }

  function profile(vid) {
    const d = open();
    const v = d.volunteers.find((x) => x.vid === vid);
    if (!v) return no('notfound', '找不到這位志工');
    const c = contribution(d.events, vid);
    return { ok: true, volunteer: v, level: levelOf(d, v), contribution: c };
  }

  /** 任務清單：catalogIds 是建置時列出的全部任務 id（某語言）；回傳每個任務的狀態與這位志工能做什麼 */
  function tasks(catalogIds, vid) {
    const d = open();
    const v = vid ? vol(d, vid) : null;
    const lv = v ? levelOf(d, v) : 0;
    return catalogIds.map((id) => {
      const t = d.tasks[id] ?? { id, state: 'open' };
      const mineA = t.a?.vid === vid, mineB = t.b?.vid === vid;
      let action = null;
      const lang = id.slice(id.lastIndexOf('@') + 1);
      if (v && v.langs.includes(lang) && !locked(t, vid)) {
        if ((t.state === 'open' || t.state === 'returned') && can(lv, 'review')) action = 'review';
        else if (t.state === 'reviewing' && mineA) action = 'review';
        else if ((t.state === 'awaiting-check' && !mineA && can(lv, 'check')) || (t.state === 'checking' && mineB)) action = 'check';
        else if (t.state === 'dispute' && !mineA && !mineB && can(lv, 'resolve')) action = 'resolve';
      }
      return { id, state: t.state, action, mine: mineA || mineB };
    });
  }

  /** 認領：校閱或複核都要先認領，48 小時內別人不能同時做（避免兩人做白工） */
  function claim(taskId, vid) {
    const d = open();
    const v = vol(d, vid); if (!v) return no('volunteer', '請先報名或切換志工身分');
    const t = taskOf(d, taskId); if (!t) return no('notfound', '找不到這個任務（內容可能已更新或下架）');
    if (!v.langs.includes(t.lang)) return no('lang', '這個任務的語言不在你的母語清單');
    if (locked(t, vid)) return no('locked', '另一位志工正在處理這個任務');
    const lv = levelOf(d, v);
    if (t.state === 'open' || t.state === 'returned' || (t.state === 'reviewing' && t.a?.vid === vid)) {
      if (!can(lv, 'review')) return no('level', '你的等級還不能校閱');
      const c = catalog(taskId);
      if (!t.a || t.a.vid !== vid) {
        // 注意力檢查：在一個有數字的段落換掉一個數字（同一任務同一志工固定），志工不知道是哪一段
        const cands = c.segments.filter((s) => /\d/.test(s.machine));
        const pick = cands.length ? cands[hash(`${taskId}|${vid}`) % cands.length] : null;
        const gold = pick ? makeGold(pick.machine, hash(vid)) : null;
        t.a = { vid, startedAt: iso(), ...(gold ? { gold: { key: pick.key, ...gold } } : {}) };
        t.b = undefined;
      }
      t.state = 'reviewing';
    } else if (t.state === 'awaiting-check' || (t.state === 'checking' && t.b?.vid === vid)) {
      if (!can(lv, 'check')) return no('level', `複核要 L2（複核志工）以上；你目前是 L${lv}`);
      if (t.a?.vid === vid) return no('self', '自己校閱的任務不能自己複核');
      t.b = t.b?.vid === vid ? t.b : { vid, startedAt: iso() };
      t.state = 'checking';
    } else return no('state', '這個任務現在不能認領');
    t.lockBy = vid; t.lockUntil = new Date(now() + LOCK_MS).toISOString();
    log(t, vid, `認領（${t.state === 'checking' ? '複核' : '校閱'}）`);
    save(d);
    return { ok: true, task: view(t, vid) };
  }

  /** 給畫面看的任務：校閱者看到注意力檢查換過的文字；複核者看到校閱者的結果（不含檢查題的答案） */
  function view(t, vid) {
    const out = { id: t.id, itemId: t.itemId, lang: t.lang, type: t.type, state: t.state, history: t.history };
    if (t.a?.vid === vid && t.state === 'reviewing' && t.a.gold) out.goldOverride = { key: t.a.gold.key, text: t.a.gold.text };
    if (t.state === 'checking' || t.state === 'dispute' || t.state === 'unit-review' || t.state === 'ready' || t.state === 'published') {
      out.review = t.a?.review; out.reviewBy = t.a?.vid;
    }
    if (['dispute', 'unit-review', 'ready', 'published'].includes(t.state)) { out.check = t.b?.check; out.checkBy = t.b?.vid; }
    if (t.final) out.final = t.final;
    if (t.disputes) out.disputes = t.disputes;
    return out;
  }
  function get(taskId, vid) {
    const d = open();
    const t = taskOf(d, taskId); if (!t) return no('notfound', '找不到這個任務');
    return { ok: true, task: view(t, vid) };
  }

  /** 送出校閱：review[key] = { v: 'ok'|'fix'|'unsure', text?, reason? }；每一段都要表態 */
  function submitReview(taskId, vid, { review, minutes = 0 }) {
    const d = open();
    const t = taskOf(d, taskId); if (!t) return no('notfound', '找不到這個任務');
    if (t.state !== 'reviewing' || t.a?.vid !== vid) return no('state', '請先認領這個任務');
    const c = catalog(taskId);
    const miss = c.segments.filter((s) => !['ok', 'fix', 'unsure'].includes(review?.[s.key]?.v));
    if (miss.length) return no('incomplete', `還有 ${miss.length} 段沒有表態`);
    const badFix = c.segments.filter((s) => review[s.key].v === 'fix' && !String(review[s.key].text ?? '').trim() && s.key !== t.a.gold?.key);
    if (badFix.length) return no('fix-empty', `有 ${badFix.length} 段標「要修改」但沒有寫修改後的譯文`);
    const tier = tierOf(t.type);
    const clean = {};
    for (const s of c.segments) {
      if (s.key === t.a.gold?.key) {
        const caught = goldCaught(review[s.key].v);
        ev(d, { vid, kind: caught ? 'gold-caught' : 'gold-missed', lang: t.lang, tier, taskId });
        const v = d.volunteers.find((x) => x.vid === vid);
        if (caught && v && !v.passedOnboarding) v.passedOnboarding = true;
        clean[s.key] = { v: 'unsure', note: 'gold' }; // 檢查題那段的真正機器翻譯沒人看過：交給複核者判斷
        continue;
      }
      const r = review[s.key];
      clean[s.key] = { v: r.v, ...(r.v === 'fix' ? { text: String(r.text).trim().slice(0, 8000) } : {}), ...(r.reason ? { reason: String(r.reason).slice(0, 40) } : {}) };
      ev(d, { vid, kind: 'reviewed', lang: t.lang, tier, taskId, words: wordCount(s.machine) });
    }
    ev(d, { vid, kind: 'session', lang: t.lang, tier, taskId, minutes: capMinutes(minutes, c.segments.length) });
    t.a = { ...t.a, review: clean, at: iso(), gold: t.a.gold ? { ...t.a.gold, caught: goldCaught(review[t.a.gold.key].v) } : undefined };
    t.state = 'awaiting-check'; t.lockBy = null; t.lockUntil = null;
    log(t, vid, '送出校閱', `${Object.values(clean).filter((r) => r.v === 'fix').length} 段修改、${Object.values(clean).filter((r) => r.v === 'unsure').length} 段不確定`);
    save(d);
    return { ok: true, task: view(t, vid), gold: t.a.gold ? { caught: t.a.gold.caught, was: t.a.gold.was, wrong: t.a.gold.wrong, key: t.a.gold.key } : null };
  }

  /** 送出複核：check[key] = { v: 'agree'|'edit', text? }。全部同意＝共識；有修改＝交給語言召集人 */
  function submitCheck(taskId, vid, { check, minutes = 0 }) {
    const d = open();
    const t = taskOf(d, taskId); if (!t) return no('notfound', '找不到這個任務');
    if (t.state !== 'checking' || t.b?.vid !== vid) return no('state', '請先認領複核');
    const c = catalog(taskId);
    const unsure = c.segments.filter((s) => t.a.review[s.key]?.v === 'unsure' && !['agree', 'edit'].includes(check?.[s.key]?.v));
    if (unsure.length) return no('incomplete', `校閱者標「不確定」的 ${unsure.length} 段，請表態`);
    const tier = tierOf(t.type);
    const clean = {};
    for (const s of c.segments) {
      const r = check?.[s.key] ?? { v: 'agree' };
      clean[s.key] = r.v === 'edit' && String(r.text ?? '').trim() ? { v: 'edit', text: String(r.text).trim().slice(0, 8000) } : { v: 'agree' };
      ev(d, { vid, kind: 'checked', lang: t.lang, tier, taskId, words: wordCount(s.machine) });
    }
    ev(d, { vid, kind: 'session', lang: t.lang, tier, taskId, minutes: capMinutes(minutes, c.segments.length) });
    t.b = { ...t.b, check: clean, at: iso() };
    const { final, disputes } = combine(c.segments, t.a.review, clean);
    t.lockBy = null; t.lockUntil = null;
    if (disputes.length) {
      t.state = 'dispute'; t.disputes = disputes; t.final = final;
      log(t, vid, '送出複核', `${disputes.length} 段意見不同，交給語言召集人`);
    } else {
      settle(d, t, c, final, {});
      log(t, vid, '送出複核', '全部同意，志工共識完成');
    }
    save(d);
    return { ok: true, task: view(t, vid) };
  }

  /** 共識完成：記「修改被採用／被推翻」「複核抓到」，任務往下一站（一級→權責單位、二級→待上架） */
  function settle(d, t, c, final, choice) {
    const tier = tierOf(t.type);
    for (const s of c.segments) {
      const a = t.a.review[s.key];
      const b = t.b.check[s.key];
      const ch = choice[s.key];
      if (a?.v === 'fix') ev(d, { vid: t.a.vid, kind: final[s.key] === a.text ? 'fix-kept' : 'fix-overruled', lang: t.lang, tier, taskId: t.id });
      if (b?.v === 'edit' && final[s.key] === b.text) ev(d, { vid: t.b.vid, kind: 'check-caught', lang: t.lang, tier, taskId: t.id });
      void ch;
    }
    t.final = final; t.disputes = [];
    t.state = afterConsensus(t.type);
  }

  /** 語言召集人裁決：choice[key] = 'a' | 'b' | { text }；同事（staff:true）也可以代為裁決 */
  function resolve(taskId, vid, { choice, staff = false }) {
    const d = open();
    const t = taskOf(d, taskId); if (!t) return no('notfound', '找不到這個任務');
    if (t.state !== 'dispute') return no('state', '這個任務沒有待裁決的段落');
    if (!staff) {
      const v = vol(d, vid); if (!v) return no('volunteer', '請先切換志工身分');
      if (!can(levelOf(d, v), 'resolve')) return no('level', '裁決要語言召集人（L3）');
      if (vid === t.a.vid || vid === t.b.vid) return no('self', '參與過這個任務的人不能裁決');
    }
    const c = catalog(taskId);
    const { final, left } = resolveDisputes(c.segments, t.a.review, t.b.check, choice);
    if (left.length) return no('incomplete', `還有 ${left.length} 段沒有裁決`);
    if (!staff) for (const _k of t.disputes) ev(d, { vid, kind: 'resolved', lang: t.lang, tier: tierOf(t.type), taskId });
    settle(d, t, c, final, choice);
    log(t, staff ? `同事 ${vid}` : vid, '裁決', `${Object.keys(choice).length} 段`);
    save(d);
    return { ok: true, task: view(t, vid) };
  }

  /** 同事的佇列：待權責單位確認（一級）、待上架（二級）、待裁決 */
  function queue() {
    const d = open();
    return Object.values(d.tasks).filter((t) => ['unit-review', 'ready', 'dispute'].includes(t.state)).map((t) => ({ ...view(t, null), reviewBy: t.a?.vid, checkBy: t.b?.vid, review: t.a?.review, check: t.b?.check }));
  }

  /** 同事決定：publish（送進寫入閘道之後由呼叫端記）或 return（退回重做，附原因）。by＝同事帳號（不是志工） */
  function decide(taskId, { by, result, note = '' }) {
    const d = open();
    const t = taskOf(d, taskId); if (!t) return no('notfound', '找不到這個任務');
    if (!['unit-review', 'ready'].includes(t.state)) return no('state', '這個任務還沒到同事確認這一步');
    if (result === 'publish') {
      t.state = 'published'; t.decision = { by, at: iso(), result, note: String(note).slice(0, 300) };
      for (const v of [t.a?.vid, t.b?.vid]) if (v) ev(d, { vid: v, kind: 'published', lang: t.lang, tier: tierOf(t.type), taskId });
      log(t, by, '核可上線', note);
    } else if (result === 'return') {
      if (String(note).trim().length < 4) return no('note', '退回要寫原因（至少 4 個字），志工才知道要改什麼');
      t.state = 'returned'; t.decision = { by, at: iso(), result, note: String(note).slice(0, 300) };
      t.previous = { a: t.a, b: t.b, final: t.final };
      t.a = undefined; t.b = undefined; t.final = undefined;
      log(t, by, '退回重做', note);
    } else return no('result', '只能核可或退回');
    save(d);
    return { ok: true, task: view(t, null) };
  }

  /** 志工名冊（給同事）：等級、貢獻；聯絡方式只有遮罩 */
  function roster() {
    const d = open();
    return d.volunteers.map((v) => ({ ...v, level: levelOf(d, v), contribution: contribution(d.events, v.vid) }));
  }
  function setVolunteer(vid, patch) {
    const d = open();
    const v = d.volunteers.find((x) => x.vid === vid); if (!v) return no('notfound', '找不到這位志工');
    for (const k of ['appointed', 'suspended']) if (k in patch) v[k] = !!patch[k];
    save(d);
    return { ok: true, volunteer: v };
  }

  /** 公開致謝榜：只列願意具名的人（暱稱）；其他人合併成「匿名志工 N 位」 */
  function leaderboard(lang = '') {
    const d = open();
    const rows = d.volunteers.filter((v) => !v.suspended && (!lang || v.langs.includes(lang))).map((v) => {
      const c = contribution(d.events, v.vid);
      return { vid: v.vid, nickname: v.credit ? v.nickname : null, langs: v.langs, level: levelOf(d, v), points: lang ? Math.max(0, c.byLang[lang] ?? 0) : c.points, segments: c.segments, published: c.published };
    }).filter((r) => r.points > 0).sort((a, b) => b.points - a.points);
    return { named: rows.filter((r) => r.nickname), anonymous: rows.filter((r) => !r.nickname).length, totalPoints: rows.reduce((s, r) => s + r.points, 0) };
  }

  const events = () => open().events;
  return { register, profile, tasks, claim, get, submitReview, submitCheck, resolve, queue, decide, roster, setVolunteer, leaderboard, events };
}

/* ───────── 示範資料：讓第一次打開的人看得到排行榜與每一關 ───────── */

/**
 * 示範志工（全部虛構）。一個瀏覽器裡「切換身分」就能扮演校閱者、複核者、召集人。
 * 歷史事件讓 V-0001、V-0002 已達 L2，V-0005、V-0006 是召集人；數字只為了示範公式。
 */
export function demoSeed(nowIso) {
  const at = nowIso;
  const vols = [
    { vid: 'V-0001', nickname: 'Lan', langs: ['vi'], credit: true, passedOnboarding: true, appointed: false },
    { vid: 'V-0002', nickname: 'Hùng', langs: ['vi'], credit: false, passedOnboarding: true, appointed: false },
    { vid: 'V-0003', nickname: 'Siti', langs: ['id'], credit: true, passedOnboarding: true, appointed: false },
    { vid: 'V-0004', nickname: 'Mai', langs: ['vi', 'en'], credit: true, passedOnboarding: false, appointed: false },
    { vid: 'V-0005', nickname: 'Thanh（越南語召集人）', langs: ['vi'], credit: true, passedOnboarding: true, appointed: true },
    { vid: 'V-0006', nickname: 'Dewi（印尼語召集人）', langs: ['id'], credit: true, passedOnboarding: true, appointed: true },
  ].map((v) => ({ ...v, contactMasked: '', suspended: false, joinedAt: at }));
  const events = [];
  const push = (vid, kind, n, lang, tier = 2, extra = {}) => { for (let i = 0; i < n; i++) events.push({ at, vid, kind, lang, tier, taskId: 'demo-history', ...extra }); };
  push('V-0001', 'reviewed', 42, 'vi'); push('V-0001', 'fix-kept', 9, 'vi'); push('V-0001', 'fix-overruled', 1, 'vi'); push('V-0001', 'gold-caught', 4, 'vi'); push('V-0001', 'checked', 18, 'vi'); push('V-0001', 'published', 6, 'vi');
  push('V-0002', 'reviewed', 35, 'vi'); push('V-0002', 'fix-kept', 6, 'vi'); push('V-0002', 'gold-caught', 3, 'vi'); push('V-0002', 'checked', 10, 'vi', 1); push('V-0002', 'published', 4, 'vi');
  push('V-0003', 'reviewed', 33, 'id'); push('V-0003', 'fix-kept', 7, 'id'); push('V-0003', 'gold-caught', 3, 'id'); push('V-0003', 'gold-missed', 0, 'id'); push('V-0003', 'published', 3, 'id');
  push('V-0005', 'reviewed', 20, 'vi', 1); push('V-0005', 'resolved', 5, 'vi');
  push('V-0006', 'reviewed', 12, 'id'); push('V-0006', 'resolved', 2, 'id');
  events.push({ at, vid: 'V-0001', kind: 'session', lang: 'vi', tier: 2, taskId: 'demo-history', minutes: 190 });
  events.push({ at, vid: 'V-0003', kind: 'session', lang: 'id', tier: 2, taskId: 'demo-history', minutes: 140 });
  return { version: 1, seq: vols.length, volunteers: vols, tasks: {}, events, demo: true };
}
