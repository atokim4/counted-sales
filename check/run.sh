#!/usr/bin/env bash
# check/run.sh WORKBOOK.xlsx [SEED] [CASES]: compares the built page with the separate Python calculator.
set -euo pipefail
book=$(realpath "$1"); seed=${2:-$RANDOM}; n=${3:-200}
cd "$(dirname "$0")/.."; mkdir -p .cache
[ -s .cache/lines.tsv ] || python3 -I check/dump.py "$book" .cache/lines.tsv
python3 -I check/cases.py "$seed" "$n" .cache/cases.json .cache/lines.tsv
python3 -I check/expected.py --xlsx "$book" --cases .cache/cases.json --out .cache/expected.json --jobs 3
echo "seed $seed"
node check/score.mjs dist .cache/cases.json .cache/expected.json .cache/result.json "${TZ_CHECK:-Pacific/Auckland}" 2
