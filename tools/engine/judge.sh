#!/bin/sh
# Judges boards START to END of FILE, looking PLIES rolls ahead: judge.sh FILE PLIES START END. Run several at once for speed.
docker run --rm -e FILE="$1" -e PLIES="$2" -e START="$3" -e END="$4" -v "$PWD:/w" -v "$(cd "$(dirname "$0")" && pwd)/judge.py:/judge.py:ro" gnubg \
  sh -c 'cd /s/gnubg-*/ && exec ./gnubg -t -q --pkgdatadir="$PWD" --datadir="$PWD" -p /judge.py' </dev/null 2>&1 | grep -E '^judged|rror'
