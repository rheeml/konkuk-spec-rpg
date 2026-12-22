#!/usr/bin/env bash
# Run the nine copied suites on one HTML bundle. Logs stay next to this script.
set -euo pipefail
here="$(cd -- "$(dirname -- "$0")" && pwd)"
target="${1:-$here/../Kujunhi-Final.html}"
[[ -f "$target" ]] || { printf 'Missing target %s\n' "$target" >&2; exit 2; }
target="$(realpath -- "$target")"
cd "$here"
unset KU_FLOW KU_CAREER_DIR PROMPT_OUT
export NO_COLOR=1
out="$here/logs/$(basename -- "$target" .html)"
mkdir -p "$out"
sha256sum "$target" > "$out/input.sha256"
cat "$out/input.sha256"
failed=0
total=0
for suite in study_test career.test transfer.test mirror.test flow check1 check2 check3 check4; do
  report="$out/$suite.log"
  status=0
  node "$suite.cjs" "$target" > "$report" 2>&1 || status=$?
  case "$suite" in
    study_test) expected=11 ;;
    career.test) expected=20 ;;
    transfer.test|mirror.test) expected=3 ;;
    flow) expected=1 ;;
    check1) expected=15 ;;
    check2) expected=12 ;;
    check3|check4) expected=10 ;;
  esac
  case "$suite" in
    check1)
      passed="$(grep -c '^통과 ' "$report" || true)"
      if grep -Eq '^(검토|오류) ' "$report"; then status=1; fi ;;
    flow) passed="$(grep -c '^PASS ' "$report" || true)" ;;
    *) passed="$(awk '$2=="pass" {print $3}' "$report" | tail -1)" ;;
  esac
  passed="${passed:-0}"
  total=$((total+passed))
  if ((status==0 && passed==expected)); then
    printf 'PASS %-16s %d/%d\n' "$suite" "$passed" "$expected"
  else
    failed=$((failed+1))
    printf 'FAIL %-16s %d/%d - %s\n' "$suite" "$passed" "$expected" "$report"
    grep -Em 5 '^(검토|오류|✖|not ok|[^ ]*Error:)' "$report" | cut -c1-240 || head -n8 "$report" | cut -c1-240
  fi
done
sha256sum -c "$out/input.sha256"
printf '%d/85 checks passed (including one integration scenario), %d suites failed.\n' "$total" "$failed"
((failed==0))
