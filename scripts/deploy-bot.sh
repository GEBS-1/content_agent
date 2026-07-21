#!/usr/bin/env bash
# Deploy / run PREPROMO Telegram bot with long-term memory.
# Usage:
#   cp .env.example .env   # fill TELEGRAM_*, ROUTERAI_*, REDIS_URL, DATABASE_URL
#   bash scripts/deploy-bot.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ ! -f .env ]]; then
  echo "ERROR: .env missing at $ROOT/.env"
  echo "Copy .env.example and set TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_ID, ROUTERAI_API_KEY, REDIS_URL, DATABASE_URL"
  exit 1
fi

corepack enable >/dev/null 2>&1 || true
pnpm install
pnpm --filter @prepromo/shared build
pnpm --filter @prepromo/ai-core build
pnpm --filter @prepromo/database generate
pnpm --filter @prepromo/database build
pnpm --filter @prepromo/telegram build
pnpm --filter @prepromo/queue build
pnpm --filter @prepromo/bot build
pnpm --filter @prepromo/bot smoke:agent

mkdir -p apps/bot/data/memories
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
mkdir -p "$UNIT_DIR"
cat >"$UNIT_DIR/prepromo-bot.service" <<EOF
[Unit]
Description=PREPROMO Telegram bot (factory + personal + memory)
After=network.target

[Service]
Type=simple
WorkingDirectory=$ROOT/apps/bot
EnvironmentFile=$ROOT/.env
Environment=BOT_STANDALONE=${BOT_STANDALONE:-0}
ExecStart=$(command -v node) $ROOT/apps/bot/dist/bot.js
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
EOF

if command -v systemctl >/dev/null 2>&1; then
  systemctl --user daemon-reload
  systemctl --user enable --now prepromo-bot.service
  systemctl --user status prepromo-bot.service --no-pager || true
  echo "DEPLOY_OK: systemctl --user status prepromo-bot"
else
  echo "systemctl not available — starting in background with nohup"
  pkill -f 'apps/bot/dist/bot.js' 2>/dev/null || true
  nohup node "$ROOT/apps/bot/dist/bot.js" >>"$ROOT/apps/bot/data/bot.log" 2>&1 &
  echo "DEPLOY_OK: pid $! log=$ROOT/apps/bot/data/bot.log"
fi
