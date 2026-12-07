#!/bin/bash
# The full scenario sets (working rule 11; Tim, 7 Dec): at the start of each session while a branch is waiting, and
# always before any merge to main. Never scheduled. Writes a dated results file, its report, and one summary line.
#   SCEN_POSTGREST_BIN=<path> tests/scenarios/full.sh [--job addClient] [--resume <results.jsonl>]
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT_DIR="${SCEN_OUT_DIR:-$HOME/Downloads/clarity-phase-6a/scenario-runs}"
mkdir -p "$OUT_DIR"
STAMP="$(date +%Y-%m-%d-%H%M)"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
RESULTS="$OUT_DIR/full-$STAMP-$BRANCH.jsonl"
EXTRA=()
while [ $# -gt 0 ]; do
  case "$1" in
    --resume) RESULTS="$2"; EXTRA+=(--resume); shift 2 ;;
    *) EXTRA+=("$1"); shift ;;
  esac
done
node --import ./tests/scores/register.mjs tests/scenarios/stand-in.mjs --set full --out "$RESULTS" --shots "$OUT_DIR/shots-$STAMP" ${EXTRA[@]+"${EXTRA[@]}"}
REPORT="${RESULTS%.jsonl}.md"
node tests/scenarios/report.mjs "$RESULTS" --md "$REPORT" --title "Full scenario run, $BRANCH, $STAMP" > /dev/null
SUMMARY="$(node -e '
const rows = require("fs").readFileSync(process.argv[1], "utf8").split("\n").filter(Boolean).map(JSON.parse);
const by = {}; for (const r of rows) { by[r.job] = by[r.job] || { n: 0, pass: 0 }; by[r.job].n += 1; if (r.status === "pass") by[r.job].pass += 1; }
console.log(Object.entries(by).map(([j, x]) => `${j} ${x.pass}/${x.n} pass`).join(", "));
' "$RESULTS")"
echo "$STAMP $BRANCH full scenarios: $SUMMARY. Report: $REPORT" | tee -a "$OUT_DIR/summary.log"
