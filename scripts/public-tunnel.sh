#!/usr/bin/env bash
# Keep ChipCrowd public via reverse SSH to the VPS.
# Requires: local API :3000, web :5173, and ~/.chipcrowd-tunnel.env with SSHPASS/VPS_HOST/VPS_USER
set -euo pipefail
export PATH="$HOME/.bun/bin:$HOME/.local/bin:$PATH"

ENV_FILE="${CHIPCROWD_TUNNEL_ENV:-$HOME/.chipcrowd-tunnel.env}"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "missing $ENV_FILE" >&2
  exit 1
fi
# shellcheck disable=SC1090
set -a && source "$ENV_FILE" && set +a

: "${SSHPASS:?SSHPASS required}"
: "${VPS_HOST:?VPS_HOST required}"
: "${VPS_USER:?VPS_USER required}"

ROOT="/home/bb-runner/Code/ChipCrowd"
LOG_DIR="/tmp"
mkdir -p "$LOG_DIR"

ensure_api() {
  if curl -sS --max-time 2 "http://127.0.0.1:3000/health" >/dev/null 2>&1; then
    return 0
  fi
  echo "$(date -Is) starting api"
  (
    cd "$ROOT"
    set -a && source .env && set +a
    exec bun run --filter @chipcrowd/api start
  ) >>"$LOG_DIR/chipcrowd-api.log" 2>&1 &
  for _ in $(seq 1 20); do
    curl -sS --max-time 1 "http://127.0.0.1:3000/health" >/dev/null 2>&1 && return 0
    sleep 0.5
  done
  echo "api failed to start" >&2
  exit 1
}

ensure_web() {
  if curl -sS --max-time 2 -o /dev/null "http://127.0.0.1:5173/" >/dev/null 2>&1; then
    return 0
  fi
  echo "$(date -Is) starting web preview"
  (
    cd "$ROOT/apps/web"
    exec bunx vite preview --host 0.0.0.0 --port 5173
  ) >>"$LOG_DIR/chipcrowd-web-preview.log" 2>&1 &
  for _ in $(seq 1 20); do
    curl -sS --max-time 1 -o /dev/null "http://127.0.0.1:5173/" >/dev/null 2>&1 && return 0
    sleep 0.5
  done
  echo "web failed to start" >&2
  exit 1
}

ensure_api
ensure_web

echo "$(date -Is) opening reverse tunnel to ${VPS_USER}@${VPS_HOST}"
exec sshpass -e ssh -N \
  -o StrictHostKeyChecking=accept-new \
  -o PreferredAuthentications=password \
  -o PubkeyAuthentication=no \
  -o ServerAliveInterval=30 \
  -o ServerAliveCountMax=3 \
  -o ExitOnForwardFailure=yes \
  -R "0.0.0.0:5173:127.0.0.1:5173" \
  -R "0.0.0.0:3000:127.0.0.1:3000" \
  "${VPS_USER}@${VPS_HOST}"
