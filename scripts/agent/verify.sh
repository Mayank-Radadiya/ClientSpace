#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

BASELINE_FILE=".agents/lint-baseline"

echo "==> [1/5] Typecheck (bunx tsc --noEmit)"
bunx tsc --noEmit

echo "==> [2/5] Lint baseline gate (eslint src)"
if [ ! -f "$BASELINE_FILE" ]; then
  echo "Missing $BASELINE_FILE" >&2
  exit 1
fi
baseline="$(tr -d '[:space:]' < "$BASELINE_FILE")"
case "$baseline" in
  ''|*[!0-9]*)
    echo "Invalid baseline value in $BASELINE_FILE: '$baseline'" >&2
    exit 1
    ;;
esac

lint_json="$(mktemp)"
trap 'rm -f "$lint_json"' EXIT
# ESLint exits 1 when errors exist; still parse JSON and fail only if > baseline or parse fails.
set +e
bunx eslint src --format json > "$lint_json"
eslint_exit=$?
set -e
if [ "$eslint_exit" -gt 1 ]; then
  echo "ESLint failed fatally (exit $eslint_exit)" >&2
  exit "$eslint_exit"
fi

error_count="$(bun -e '
import fs from "node:fs";
const raw = fs.readFileSync(process.argv[1], "utf8");
const results = JSON.parse(raw);
if (!Array.isArray(results)) {
  throw new Error("Unexpected ESLint JSON output");
}
const errors = results.reduce((sum, r) => sum + (r.errorCount ?? 0), 0);
const warnings = results.reduce((sum, r) => sum + (r.warningCount ?? 0), 0);
console.log(`${errors} ${warnings}`);
' "$lint_json")"

errors="${error_count%% *}"
warnings="${error_count##* }"
echo "ESLint: ${errors} errors, ${warnings} warnings (baseline: ${baseline} errors)"
if [ "$errors" -gt "$baseline" ]; then
  echo "FAIL: lint error count ($errors) exceeds baseline ($baseline)." >&2
  exit 1
fi

echo "==> [3/5] Unit tests (bun run test)"
bun run test

echo "==> [4/5] Production build (bun run build)"
# Use non-routable placeholders only when real env vars are unset so fresh clones can build.
export NEXT_PUBLIC_SUPABASE_URL="${NEXT_PUBLIC_SUPABASE_URL:-http://127.0.0.1:54321}"
export NEXT_PUBLIC_SUPABASE_ANON_KEY="${NEXT_PUBLIC_SUPABASE_ANON_KEY:-placeholder-anon-key}"
export DATABASE_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
export RESEND_API_KEY="${RESEND_API_KEY:-re_placeholder_build_only}"
export STRIPE_SECRET_KEY="${STRIPE_SECRET_KEY:-sk_test_placeholder_build_only}"
export NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY="${NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:-pk_test_placeholder_build_only}"
export NEXT_PUBLIC_APP_URL="${NEXT_PUBLIC_APP_URL:-http://localhost:3100}"
bun run build

echo "==> [5/5] E2E tests (bun run test:e2e)"
bun run test:e2e

echo "==> verify.sh PASSED"
