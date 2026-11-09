#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/019-superwork"
LOG_FILE="$STATE_DIR/desktop.log"

mkdir -p "$STATE_DIR"
exec >>"$LOG_FILE" 2>&1
printf '\n[%s] 桌面入口启动。\n' "$(date --iso-8601=seconds)"

# Desktop launchers do not start an interactive shell, so load the user's Node
# version manager explicitly before launching the existing Electron supervisor.
if [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  # shellcheck disable=SC1090
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js was not found. Install Node.js or configure NVM, then reopen 019 Superwork." >&2
  command -v notify-send >/dev/null 2>&1 && notify-send -u critical "019 Superwork 启动失败" "没有找到 Node.js。详情见 $LOG_FILE" || true
  exit 1
fi

# Desktop launchers may terminate the process group they created when the
# activation helper exits. Put the app supervisor in its own session and keep
# this launcher attached to it so desktop environments track the real lifetime.
if command -v setsid >/dev/null 2>&1; then
  exec setsid --wait node "$PROJECT_ROOT/Frontend/src/WorkspaceLayout/Desktop/desktop-dev.mjs" "$@"
fi
exec node "$PROJECT_ROOT/Frontend/src/WorkspaceLayout/Desktop/desktop-dev.mjs" "$@"
