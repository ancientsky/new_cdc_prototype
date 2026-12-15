#!/usr/bin/env node
// 旅遊疫情建議等級：套用到期的預約（第九十一輪，docs/travel-levels-admin.md 第 3 節）。
//
// 用法：
//   npm run travel-levels:due -- [--list] [--today YYYY-MM-DD] [--snapshots <目錄>]
//   --list：只列出預約中與到期的批次，不套用。
//
// 正式環境由資訊室的排程器每小時跑一次（與 npm run dev 內建的每小時檢查做同一件事）；
// 這支直接寫資料檔、不經寫入閘道的版本紀錄，所以只在「資料檔就是正本」的環境用（原型、建置前），有閘道的環境靠閘道自己的排程。
// 結束碼：0＝完成（含沒有到期的）；1＝參數錯誤；2＝有批次失敗（留在預約檔，下次再試）。
import { readSchedules, runDueSchedules } from './lib/travel-level-schedule.mjs';
import { DEFAULT_SNAPSHOTS_DIR } from './lib/travel-level-publish.mjs';
import { taipeiToday } from './lib/intl-epidemic.mjs';

export function parseArgs(argv) {
  const out = { list: false, today: undefined, snapshots: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--list') out.list = true;
    else if (a === '--today' || a === '--snapshots') out[a.slice(2)] = argv[++i];
    else throw new Error(`看不懂的參數：${a}`);
  }
  if (out.today != null && !/^\d{4}-\d{2}-\d{2}$/.test(out.today)) throw new Error('--today 要是 YYYY-MM-DD');
  return out;
}

async function main() {
  let a;
  try { a = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`[travel-levels] ${e.message}`); process.exit(1); }
  const dir = a.snapshots ?? DEFAULT_SNAPSHOTS_DIR;
  const today = a.today ?? taipeiToday();
  if (a.list) {
    const s = readSchedules(dir);
    if (!s.pending.length) console.log('[travel-levels] 沒有預約中的批次');
    for (const p of s.pending) console.log(`[travel-levels] ${p.id} ${p.scheduledFor}${p.scheduledFor <= today ? '（已到期）' : ''}：${p.preview.map((c) => `${c.country} ${c.disease} ${c.from}→${c.to}`).join('、')}`);
    return;
  }
  const r = await runDueSchedules({ snapshotsDir: dir, today });
  if (!r.due) console.log(`[travel-levels] ${today} 沒有到期的預約`);
  for (const x of r.results) console.log(`[travel-levels] ${x.id}（${x.scheduledFor}）→ ${x.result}${x.error ? `：${x.error}` : ''}`);
  if (r.results.some((x) => x.result === 'error')) process.exit(2);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
