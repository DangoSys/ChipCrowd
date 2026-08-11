#!/usr/bin/env bash
# Restart public-tunnel.sh whenever it exits.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
LOG=/tmp/chipcrowd-tunnel-watch.log
while true; do
  echo "$(date -Is) starting tunnel" | tee -a "$LOG"
  "$SCRIPT_DIR/public-tunnel.sh" >>"$LOG" 2>&1 || true
  echo "$(date -Is) tunnel exited; retry in 5s" | tee -a "$LOG"
  sleep 5
done
