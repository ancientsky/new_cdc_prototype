#!/usr/bin/env bash
# 第一百零六輪：在國內的桌機（Ubuntu）排程同步採購公告，直連政府電子採購網，把快照推回 GitHub（docs/tender-sync.md §8）。
#
# 為什麼要在本機跑：採購網只接受國內連線（第一百零三輪實測，境外連線被採購網防火牆擋下），GitHub Actions 的主機在境外，
# 所以 GitHub 上只能讀官網 PDF。這支程式在國內的電腦上執行同一支同步程式（scripts/fetch-data.mjs --tenders，來源 auto＝先採購網、失敗再官網 PDF），
# 有變更才把 data/snapshots/pcc-tenders.json 推回 main；GitHub 上的建置看到快照是 36 小時內的直連資料就不再用 PDF 覆寫。
#
# 安裝：scripts/local/install-tender-sync.sh（會把這支複製到 ~/.local/bin/cdc-tender-sync，並建立 systemd 使用者計時器）。
# 手動執行：
#   cdc-tender-sync          # 同步一次；設定檔 PUSH=yes 時有變更才推送
#   cdc-tender-sync --dry    # 只抓、只印結果，不寫檔、不 commit、不推送（第一次先用這個確認採購網連得到、解析得出來）
#
# 設定檔：~/.config/cdc-tender-sync/env（安裝時建立；KEY=值，一行一個）
set -euo pipefail

CONF_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/cdc-tender-sync"
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/cdc-tender-sync"
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/cdc-tender-sync"

# 預設值（設定檔可覆寫）
REPO_SLUG="ancientsky/new_cdc_prototype"
BRANCH="main"
REPO_DIR="$DATA_DIR/repo"
DEPLOY_KEY="$CONF_DIR/deploy_key"
PUSH="no"                     # yes：有變更就推回 main（需要有寫入權的部署金鑰）；no：只更新本機的工作目錄
TENDER_SYNC_SOURCE="auto"     # auto：先採購網，失敗或 0 筆再官網 PDF；pcc：只用採購網；cdc-pdf：只用官網 PDF
HEARTBEAT_HOURS="12"          # 資料沒變時，距離上次推送超過這麼久仍推一次（只更新抓取時間），讓 GitHub 知道直連資料還新鮮
NOTIFY="yes"                  # 失敗時跳桌面通知（notify-send）
GIT_NAME="CDC tender sync (desktop)"
GIT_EMAIL="tender-sync@localhost"
CLONE_URL=""                  # 預設 https://github.com/$REPO_SLUG.git（公開 repo，讀取不需要金鑰）
PUSH_URL=""                   # 預設 git@github.com:$REPO_SLUG.git（用部署金鑰）

# shellcheck disable=SC1091
[ -f "$CONF_DIR/env" ] && . "$CONF_DIR/env"
CLONE_URL="${CLONE_URL:-https://github.com/$REPO_SLUG.git}"
PUSH_URL="${PUSH_URL:-git@github.com:$REPO_SLUG.git}"

DRY="no"
for a in "$@"; do
  case "$a" in
    --dry) DRY="yes" ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "不認得的參數：$a（可用 --dry）" >&2; exit 2 ;;
  esac
done

mkdir -p "$STATE_DIR" "$DATA_DIR"
LOG="$STATE_DIR/sync.log"
log() { printf '%s %s\n' "$(date '+%F %T')" "$*" | tee -a "$LOG"; }
fail() {
  log "✗ $*"
  if [ "$NOTIFY" = "yes" ] && command -v notify-send >/dev/null 2>&1; then
    notify-send -a "採購公告同步" -u normal "採購公告同步失敗" "$*" 2>/dev/null || true
  fi
  exit 1
}

# 同一時間只跑一次（計時器補跑與手動執行重疊時）
exec 9>"$STATE_DIR/lock"
flock -n 9 || { log "上一次同步還在跑，這次略過"; exit 0; }

# Node 版本（package.json engines：>=22.13）
command -v node >/dev/null 2>&1 || fail "找不到 node（請先安裝 Node.js 22.13 以上，建議 26）"
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' \
  || fail "Node.js $(node -v) 太舊，需要 22.13 以上"

# 專用的工作目錄：每次都對齊 origin/main（這個資料夾只給排程用，不要在裡面手動改東西）
if [ ! -d "$REPO_DIR/.git" ]; then
  log "第一次執行：clone $REPO_SLUG 到 $REPO_DIR"
  git clone --quiet --branch "$BRANCH" "$CLONE_URL" "$REPO_DIR" || fail "clone 失敗"
fi
cd "$REPO_DIR"
git fetch --quiet origin "$BRANCH" || fail "git fetch 失敗（網路？）"
git checkout --quiet -B "$BRANCH" "origin/$BRANCH"
git reset --quiet --hard "origin/$BRANCH"
git clean --quiet -fd

# 相依套件：package-lock.json 變了才重裝；--ignore-scripts 與 GitHub Actions 相同，不執行任何套件的安裝腳本
LOCK_SUM="$(sha256sum package-lock.json | cut -d' ' -f1)"
if [ ! -d node_modules ] || [ "$(cat "$STATE_DIR/lock.sha256" 2>/dev/null)" != "$LOCK_SUM" ]; then
  log "安裝相依套件（npm ci --ignore-scripts）"
  npm ci --ignore-scripts --no-audit --no-fund --loglevel=error >>"$LOG" 2>&1 || fail "npm ci 失敗（詳見 $LOG）"
  echo "$LOCK_SUM" > "$STATE_DIR/lock.sha256"
fi

SNAP="data/snapshots/pcc-tenders.json"
run_sync() {
  local extra=()
  [ "$DRY" = "yes" ] && extra+=(--dry)
  TENDER_SYNC_SOURCE="$TENDER_SYNC_SOURCE" TENDER_SYNC_DEBUG_DIR="$STATE_DIR/debug" \
    node scripts/fetch-data.mjs --tenders "${extra[@]}" 2>&1 | tee -a "$LOG"
}

log "開始同步（來源 $TENDER_SYNC_SOURCE$([ "$DRY" = "yes" ] && echo '，dry：不寫檔')）"
run_sync
[ "$DRY" = "yes" ] && { log "dry 結束（沒有寫檔、沒有推送）"; exit 0; }

# 同步結果寫在快照的 meta.lastLiveAttempt；失敗時同步程式沿用舊快照（exit 0），這裡要自己看
RESULT="$(node -e '
  const m = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).meta ?? {};
  const a = m.lastLiveAttempt ?? {};
  console.log(a.ok ? `ok ${m.source}` : `fail ${a.reason ?? "未知原因"}`);
' "$SNAP")"
case "$RESULT" in
  ok\ *) log "同步成功（${RESULT#ok }）" ;;
  *) fail "同步失敗：${RESULT#fail }（沿用舊快照；原始頁面在 $STATE_DIR/debug）" ;;
esac

# 只允許這一個檔案有變更；別的檔案被動到就整批放棄（不把意外的東西推上 main）
OTHER="$(git status --porcelain | grep -v " $SNAP\$" || true)"
[ -z "$OTHER" ] || fail "除了快照還有其他檔案被改到，放棄推送：$OTHER"
git diff --quiet -- "$SNAP" && { log "快照沒有變更"; exit 0; }

# 判斷要不要推：案件資料（data）有變 ⇒ 推；只有抓取時間變 ⇒ 超過 HEARTBEAT_HOURS 才推
DECISION="$(node -e '
  const fs = require("fs"); const { execFileSync } = require("child_process");
  const now = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  let before = null; try { before = JSON.parse(execFileSync("git", ["show", `HEAD:${process.argv[1]}`], { encoding: "utf8" })); } catch {}
  if (!before || JSON.stringify(before.data) !== JSON.stringify(now.data)) { console.log("data"); process.exit(0); }
  // 定時確認只對採購網直連有意義（GitHub 端靠 fetchedAt 判斷直連資料新不新鮮）；退回官網 PDF 時資料沒變就不推
  if (now.meta?.source !== "pcc") { console.log("skip"); process.exit(0); }
  const last = before.meta?.source === "pcc" ? Date.parse(before.meta.fetchedAt) : 0;
  console.log(Date.now() - last > Number(process.argv[2]) * 3600e3 ? "heartbeat" : "skip");
' "$SNAP" "$HEARTBEAT_HOURS")"
if [ "$DECISION" = "skip" ]; then
  git checkout --quiet -- "$SNAP"
  log "案件資料沒變（直連資料距上次推送未滿 $HEARTBEAT_HOURS 小時，或這次是官網 PDF），不推送"
  exit 0
fi

if [ "$PUSH" != "yes" ]; then
  log "設定 PUSH=$PUSH：快照已更新在 $REPO_DIR/$SNAP，不推送（要推回 GitHub 請見 docs/tender-sync.md §8.3）"
  exit 0
fi
[ -f "$DEPLOY_KEY" ] || fail "PUSH=yes 但找不到部署金鑰 $DEPLOY_KEY"

SUMMARY="$(node -e '
  const m = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).meta ?? {};
  const c = m.lastChanges ?? {};
  console.log(`來源 ${m.source}，共 ${m.count} 案；新增 ${c.added?.length ?? 0}、更新 ${c.updated?.length ?? 0}、移除 ${c.pruned?.length ?? 0}`);
' "$SNAP")"
MSG="chore(snapshots): 採購公告本機同步（$( [ "$DECISION" = "data" ] && echo '有變更' || echo '定時確認' )）

$SUMMARY
由國內桌機的排程執行（scripts/local/cdc-tender-sync.sh，docs/tender-sync.md §8）。"

export GIT_SSH_COMMAND="ssh -i $DEPLOY_KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
for attempt in 1 2 3; do
  git add -- "$SNAP"
  git -c user.name="$GIT_NAME" -c user.email="$GIT_EMAIL" commit --quiet -m "$MSG"
  if git push --quiet "$PUSH_URL" "HEAD:refs/heads/$BRANCH" 2>>"$LOG"; then
    log "已推送：$SUMMARY"
    exit 0
  fi
  # 被拒（main 在這段時間有新的 commit）：對齊最新的 main 再同步一次（快照是依案號合併，不會掉資料）
  log "推送被拒（第 $attempt 次），對齊最新的 main 後重跑"
  sleep $((attempt * 10))
  git fetch --quiet origin "$BRANCH" && git reset --quiet --hard "origin/$BRANCH"
  run_sync >/dev/null
  git diff --quiet -- "$SNAP" && { log "重跑後快照與 main 相同，不必推送"; exit 0; }
done
fail "推送三次都被拒（部署金鑰沒有寫入權，或不在 main 規則集的繞過名單？詳見 $LOG）"
