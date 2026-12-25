#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "Usage: scripts/agent/heavy.sh <command> [args...]" >&2
  exit 2
fi

LOCK_DIR="${CLIENTSPACE_HEAVY_LOCK:-/tmp/clientspace-heavy.lock}"
PID_FILE="$LOCK_DIR/pid"
MAX_WAIT_SECONDS="${CLIENTSPACE_HEAVY_MAX_WAIT:-900}"
WAIT_INTERVAL=2
elapsed=0
waited=0

cleanup() {
  if [ -d "$LOCK_DIR" ]; then
    current_pid=""
    if [ -f "$PID_FILE" ]; then
      current_pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    fi
    if [ "$current_pid" = "$$" ] || [ -z "$current_pid" ]; then
      rm -rf "$LOCK_DIR"
    fi
  fi
}

while ! mkdir "$LOCK_DIR" 2>/dev/null; do
  if [ -f "$PID_FILE" ]; then
    holder_pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [ -n "$holder_pid" ] && ! kill -0 "$holder_pid" 2>/dev/null; then
      echo "[heavy.sh] Clearing stale lock from dead PID $holder_pid" >&2
      rm -rf "$LOCK_DIR"
      continue
    fi
  fi

  if [ "$waited" -eq 0 ]; then
    echo "[heavy.sh] Waiting for lock $LOCK_DIR..." >&2
    waited=1
  fi

  if [ "$elapsed" -ge "$MAX_WAIT_SECONDS" ]; then
    echo "[heavy.sh] Timed out after ${MAX_WAIT_SECONDS}s waiting for $LOCK_DIR" >&2
    exit 1
  fi

  sleep "$WAIT_INTERVAL"
  elapsed=$((elapsed + WAIT_INTERVAL))
done

echo "$$" > "$PID_FILE"
trap cleanup EXIT INT TERM

"$@"
