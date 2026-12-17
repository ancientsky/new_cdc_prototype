#!/usr/bin/env bash
# 第一百零六輪：在自己的 Ubuntu 桌機安裝「採購公告本機同步」排程（systemd 使用者計時器，不需要 sudo）。docs/tender-sync.md §8。
#
#   bash scripts/local/install-tender-sync.sh              # 安裝或更新（可重複執行，不會覆寫已有的設定檔與金鑰）
#   bash scripts/local/install-tender-sync.sh --uninstall  # 移除計時器與程式（保留設定檔、金鑰與紀錄）
#
# 安裝後：
#   1. 先手動試一次：cdc-tender-sync --dry
#   2. 要推回 GitHub：把印出的公鑰加成有寫入權的部署金鑰，再把 ~/.config/cdc-tender-sync/env 的 PUSH 改成 yes
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONF_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/cdc-tender-sync"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
BIN="$HOME/.local/bin/cdc-tender-sync"
REPO_SLUG="ancientsky/new_cdc_prototype"

if [ "${1:-}" = "--uninstall" ]; then
  systemctl --user disable --now cdc-tender-sync.timer 2>/dev/null || true
  rm -f "$UNIT_DIR/cdc-tender-sync.timer" "$UNIT_DIR/cdc-tender-sync.service" "$BIN"
  systemctl --user daemon-reload
  echo "已移除計時器與程式。設定檔與金鑰留在 $CONF_DIR，工作目錄與紀錄在 ~/.local/share/cdc-tender-sync、~/.local/state/cdc-tender-sync，需要時自行刪除。"
  exit 0
fi

need() { command -v "$1" >/dev/null 2>&1 || { echo "缺少 $1：$2" >&2; exit 1; }; }
need git "sudo apt install git"
need ssh-keygen "sudo apt install openssh-client"
need flock "sudo apt install util-linux"
need systemctl "這台電腦沒有 systemd，請改用 cron（docs/tender-sync.md §8.5）"
need node "請安裝 Node.js 22.13 以上（建議 26；Ubuntu 套件庫版本若太舊，可用 NodeSource 或 nvm，見 docs/tender-sync.md §8.1）"
need npm "請安裝 npm（通常跟 Node.js 一起裝）"
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' \
  || { echo "Node.js $(node -v) 太舊，需要 22.13 以上" >&2; exit 1; }

mkdir -p "$CONF_DIR" "$UNIT_DIR" "$(dirname "$BIN")"
chmod 700 "$CONF_DIR"

# 1. 程式：複製一份到 ~/.local/bin（不直接執行 repo 裡的版本：排程用的工作目錄每次都會對齊 main，持有金鑰的這支程式不跟著自動換）
install -m 755 "$HERE/cdc-tender-sync.sh" "$BIN"

# 2. 設定檔（已存在就不動）
if [ ! -f "$CONF_DIR/env" ]; then
  cat > "$CONF_DIR/env" <<'EOF'
# 採購公告本機同步的設定（docs/tender-sync.md §8）。改完不用重新安裝，下一次排程就生效。
# 來源：auto＝先直連政府電子採購網，失敗或 0 筆再讀官網 PDF；pcc＝只用採購網；cdc-pdf＝只用官網 PDF
TENDER_SYNC_SOURCE=auto
# 推回 GitHub：先確認 cdc-tender-sync --dry 正常、部署金鑰已加好（§8.3），再改成 yes
PUSH=no
# 資料沒變時，最多隔幾小時仍推一次（讓 GitHub 上的建置知道直連資料還新鮮；GitHub 端 36 小時沒更新就改回讀 PDF）
HEARTBEAT_HOURS=12
# 失敗時跳桌面通知
NOTIFY=yes
EOF
  chmod 600 "$CONF_DIR/env"
  echo "已建立設定檔 $CONF_DIR/env（PUSH=no）"
fi

# 3. 部署金鑰（已存在就不動）：只給這個 repo、只用來推快照
if [ ! -f "$CONF_DIR/deploy_key" ]; then
  ssh-keygen -q -t ed25519 -N '' -C "cdc-tender-sync@$(hostname)" -f "$CONF_DIR/deploy_key"
  chmod 600 "$CONF_DIR/deploy_key"
  NEW_KEY=1
fi

# 4. systemd 使用者服務與計時器
cat > "$UNIT_DIR/cdc-tender-sync.service" <<EOF
[Unit]
Description=採購公告本機同步（政府電子採購網 → GitHub 快照）
Documentation=https://github.com/$REPO_SLUG/blob/main/docs/tender-sync.md
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
ExecStart=$BIN
Nice=10
TimeoutStartSec=20min
EOF

# 平日與假日都跑：07:10 到 21:10 每兩小時（採購網公告、更正通常在上班時間；Persistent＝關機錯過的那次開機後補跑）
cat > "$UNIT_DIR/cdc-tender-sync.timer" <<'EOF'
[Unit]
Description=採購公告本機同步（每兩小時，07:10–21:10）

[Timer]
OnCalendar=*-*-* 07,09,11,13,15,17,19,21:10:00
Persistent=true
RandomizedDelaySec=5min

[Install]
WantedBy=timers.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now cdc-tender-sync.timer >/dev/null

echo
echo "✓ 已安裝：$BIN"
echo "✓ 計時器：$(systemctl --user list-timers cdc-tender-sync.timer --no-legend | awk '{print "下次執行 "$1" "$2" "$3}')"
if [ "$(loginctl show-user "$USER" -p Linger --value 2>/dev/null)" != "yes" ]; then
  echo
  echo "提醒：目前要登入桌面時排程才會跑。想在登出後也照跑，執行一次："
  echo "  sudo loginctl enable-linger $USER"
fi
if [ "${NEW_KEY:-}" = "1" ]; then
  echo
  echo "部署金鑰已產生。要讓排程把快照推回 GitHub，請到"
  echo "  https://github.com/$REPO_SLUG/settings/keys/new"
  echo "Title 填「desktop tender sync」，Key 貼下面這一行，勾選「Allow write access」："
  echo
  cat "$CONF_DIR/deploy_key.pub"
  echo
  echo "加好後把 $CONF_DIR/env 的 PUSH=no 改成 PUSH=yes。"
fi
echo
echo "下一步：先手動試一次（只抓、不寫檔、不推送）："
echo "  cdc-tender-sync --dry"
echo "紀錄：~/.local/state/cdc-tender-sync/sync.log，或 journalctl --user -u cdc-tender-sync"
