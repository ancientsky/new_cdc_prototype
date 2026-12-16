// @ts-check
// 旅遊疫情建議等級的預約上架（第九十一輪，規格 BE-01「預約上架」）。
//
// 為什麼另開一個檔、不直接把未來日期寫進等級表：等級表（country-epid-level.json）只放「已生效」的建議，
// 前台、API、開放資料 CSV、疾管家都直接讀它；未來的等級混進去，每個讀的地方都得自己判斷「生效了沒」，漏一個就提早公告。
// 所以預約的批次放 travel-level-scheduled.json，到期才交給 publishLevelChanges（與立即調整同一條路、同樣的機器把關與紀錄）。
//
// 流程：
//   1. 後台送出 scheduledFor（臺北日期，明天起、最多 90 天內）→ scheduleLevelChanges() 先用「到期那天」試算一次，
//      全部退回或整批保留就不收；可收的存成一筆預約（含試算摘要，後台列表用）。
//   2. 排程（正式環境由資訊室排程器每小時跑 `npm run travel-levels:due`；原型在建置前跑）→ runDueSchedules() 依日期先後
//      逐批呼叫 publishLevelChanges(startDate=到期日)。成功或退回都從預約檔移除並記在 done[]（保留 30 筆），不會重複套用。
//   3. 到期前可取消（cancelSchedule）。到期時等級表若已被別人改過，publishLevelChanges 會照常判斷（例：已經是同等級 ⇒ 不變）。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DEFAULT_SNAPSHOTS_DIR, LEVEL_FILE, EVENTS_FILE, planLevelChanges, publishLevelChanges, summarizeLevels, LevelPublishError, MAX_CHANGES } from './travel-level-publish.mjs';
import { taipeiToday } from './intl-epidemic.mjs';

export const SCHEDULE_FILE = 'travel-level-scheduled.json';
export const SCHEDULE_MAX_DAYS = 90;
export const SCHEDULE_MAX_PENDING = 50;
const DONE_MAX = 30;

const readJSON = (p, fallback) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; } };
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** 預約檔：{ version, pending: [...], done: [...] } */
export function readSchedules(snapshotsDir = DEFAULT_SNAPSHOTS_DIR) {
  const s = readJSON(path.join(snapshotsDir, SCHEDULE_FILE), null);
  return { version: 1, pending: Array.isArray(s?.pending) ? s.pending : [], done: Array.isArray(s?.done) ? s.done : [] };
}
function writeSchedules(snapshotsDir, data) {
  fs.mkdirSync(snapshotsDir, { recursive: true });
  const p = path.join(snapshotsDir, SCHEDULE_FILE);
  fs.writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`);
  return p;
}

/**
 * 新增一筆預約。
 * @param {{ changes: any[], scheduledFor: string, by?: string|null, note?: string, snapshotsDir?: string, now?: string, today?: string, countries?: object[], diseases?: object[], dry?: boolean }} opt
 */
export function scheduleLevelChanges(opt) {
  const dir = opt.snapshotsDir ?? DEFAULT_SNAPSHOTS_DIR;
  const now = opt.now ?? new Date().toISOString();
  const today = opt.today ?? taipeiToday(new Date(now));
  const when = String(opt.scheduledFor ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(when) || Number.isNaN(Date.parse(`${when}T00:00:00Z`))) throw new LevelPublishError(400, 'bad_schedule', '預約日期（scheduledFor）要是 YYYY-MM-DD');
  if (when <= today) throw new LevelPublishError(400, 'bad_schedule', '預約日期要在明天以後；今天生效請直接送出');
  if (when > addDays(today, SCHEDULE_MAX_DAYS)) throw new LevelPublishError(400, 'bad_schedule', `預約日期最多 ${SCHEDULE_MAX_DAYS} 天內`);
  if (!Array.isArray(opt.changes) || !opt.changes.length) throw new LevelPublishError(400, 'bad_changes', '沒有收到要調整的項目');
  if (opt.changes.length > MAX_CHANGES) throw new LevelPublishError(400, 'too_many', `一次最多 ${MAX_CHANGES} 筆；請分批送`);
  const s = readSchedules(dir);
  if (s.pending.length >= SCHEDULE_MAX_PENDING) throw new LevelPublishError(409, 'too_many_pending', `預約中的批次已有 ${SCHEDULE_MAX_PENDING} 筆；請先讓到期的上線或取消不需要的`);
  // 用到期那天試算：生效日統一是到期日（等級表的「發布日」就是那天）
  const changes = opt.changes.map((c) => ({ ...c, startDate: when }));
  const level = readJSON(path.join(dir, LEVEL_FILE), null);
  const events = readJSON(path.join(dir, EVENTS_FILE), null);
  const plan = planLevelChanges({ level, events, changes, now, today: when, by: opt.by ?? null, ...(opt.countries ? { countries: opt.countries } : {}), ...(opt.diseases ? { diseases: opt.diseases } : {}) });
  const out = summarizeLevels(plan);
  if (plan.held || plan.noop || !plan.changes.length) return { ...out, scheduled: false, schedule: null };
  const item = {
    id: `tls-${when.replace(/-/g, '')}-${crypto.createHash('sha256').update(`${now}|${JSON.stringify(changes)}`).digest('hex').slice(0, 6)}`,
    scheduledFor: when, createdAt: now, by: opt.by ?? null, ...(opt.note ? { note: String(opt.note).slice(0, 200) } : {}),
    // 只存「會改」的項目（退回與不變的不排）；理由（reason）照存：只進調整紀錄與版本訊息，不公開
    changes: plan.changes.map((ch) => ({ iso2: ch.iso2, disease: ch.disease, level: ch.to, ...(ch.area ? { area: ch.area } : {}), ...(ch.summary ? { summary: ch.summary } : {}), ...(ch.summaryEn ? { summaryEn: ch.summaryEn } : {}), ...(ch.reason ? { reason: ch.reason } : {}) })),
    preview: out.changes.map((c) => ({ iso2: c.iso2, country: c.country, disease: c.disease, from: c.from, to: c.to, kind: c.kind })),
  };
  if (!opt.dry) writeSchedules(dir, { ...s, pending: [...s.pending, item].sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor) || a.createdAt.localeCompare(b.createdAt)) });
  return { ...out, scheduled: !opt.dry, schedule: item };
}

/** 取消一筆預約（只限尚未到期的） */
export function cancelSchedule(id, { snapshotsDir = DEFAULT_SNAPSHOTS_DIR, by = null, now = new Date().toISOString() } = {}) {
  const s = readSchedules(snapshotsDir);
  const it = s.pending.find((x) => x.id === id);
  if (!it) throw new LevelPublishError(404, 'notfound', '找不到這筆預約（可能已經上線或被取消）');
  const done = [{ id, scheduledFor: it.scheduledFor, result: 'cancelled', at: now, by }, ...s.done].slice(0, DONE_MAX);
  writeSchedules(snapshotsDir, { ...s, pending: s.pending.filter((x) => x.id !== id), done });
  return { id, cancelled: true };
}

/**
 * 套用到期的預約（scheduledFor ≤ 今天），依日期先後。
 * @param {{ snapshotsDir?: string, now?: string, today?: string, git?: any, audit?: any, publish?: typeof publishLevelChanges }} opt
 */
export async function runDueSchedules(opt = {}) {
  const dir = opt.snapshotsDir ?? DEFAULT_SNAPSHOTS_DIR;
  const now = opt.now ?? new Date().toISOString();
  const today = opt.today ?? taipeiToday(new Date(now));
  const publish = opt.publish ?? publishLevelChanges;
  const s = readSchedules(dir);
  const due = s.pending.filter((x) => x.scheduledFor <= today);
  const results = [];
  for (const it of due) {
    let result;
    try {
      const out = await publish({ changes: it.changes.map((c) => ({ ...c, startDate: it.scheduledFor })), by: it.by, snapshotsDir: dir, now, today, git: opt.git, audit: opt.audit, actor: { account: it.by, name: `預約上架 ${it.id}`, authMode: 'schedule' } });
      result = { id: it.id, scheduledFor: it.scheduledFor, result: out.held ? 'held' : out.noop ? 'noop' : 'applied', counts: out.counts, at: now };
    } catch (e) {
      result = { id: it.id, scheduledFor: it.scheduledFor, result: 'error', error: String(/** @type {any} */ (e)?.message ?? e).slice(0, 200), at: now };
    }
    results.push(result);
  }
  if (due.length) {
    const ids = new Set(due.map((x) => x.id));
    // 錯誤的批次（例：版本紀錄失敗）留在預約檔，下一輪排程再試；其餘移到 done
    const keep = results.filter((r) => r.result === 'error').map((r) => r.id);
    const fresh = readSchedules(dir);
    writeSchedules(dir, { ...fresh, pending: fresh.pending.filter((x) => !ids.has(x.id) || keep.includes(x.id)), done: [...results.filter((r) => r.result !== 'error').reverse(), ...fresh.done].slice(0, DONE_MAX) });
  }
  return { today, due: due.length, results };
}
