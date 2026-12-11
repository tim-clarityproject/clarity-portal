#!/bin/bash
#
# Runs the go-live migrations on LIVE from the Terminal, in the run sheet's order
# (~/Downloads/clarity-phase-6a/go-live-run-sheet.md), instead of pasting about 70 files into the SQL Editor one
# at a time. Rehearsed end to end on a copy of live's structure on 3 Dec.
#
#   bash scripts/go-live-migrate.sh who       reads only: which project and database it reaches, nothing else
#   bash scripts/go-live-migrate.sh check     reads only: supabase/check-migrations-run.sql (what has run)
#   bash scripts/go-live-migrate.sh baseline  reads only: supabase/024_baseline_test.sql (live still as 024 describes)
#   bash scripts/go-live-migrate.sh list      shows the files of each part; connects to nothing
#   bash scripts/go-live-migrate.sh part1     024, its check, 025, the ticks for 001 to 024, 022, 023, 026 to 033
#   bash scripts/go-live-migrate.sh part2     034, 036, 037, 035, 038 to 066, 068 to 092 (no 067)
#   bash scripts/go-live-migrate.sh checks    reads only: supabase/go-live-checks.sql (steps 14 to 31's results)
#   bash scripts/go-live-migrate.sh part3     021, only after the new code is live; then ticks it
#   bash scripts/go-live-migrate.sh part4     094 to 188 in number order (the merge of next; MERGE-READY.md section 2)
#   bash scripts/go-live-migrate.sh part2 from 052   carries on from 052 after a stop (any part, any of its files)
#
# Part 4 (cycle 32; NEXT.md 10 Dec 00:22, "On MERGE-READY.md" 1, and 02:22 answer 15): every migration from 094 on,
# in number order, straight after the merge of next, after a backup. It stops at the first error and says the file to
# carry on from ("part4 from 147"). 137 asks for a read-only count on live first (go-live.md); 175 and 186 must each
# run once, in order, so after a stop carry on from the file that stopped, never from 094. Check it with "check",
# which knows every number up to 193 (scripts/make-migration-checks.mjs). A new migration joins PART4 below
# (tests/performance/go-live-migrate.test.mjs fails otherwise).
#
# Each file runs whole, in one transaction of its own (as the SQL Editor runs a paste): it all happens or none of
# it does. It stops at the first error and says which file. After a stop, carry on FROM THE FILE THAT STOPPED
# ("part2 from 052"), never from the start of the part: each file is safe to run twice straight after itself, but
# an older file run again after newer ones can refuse (the rehearsal: 035 again after 078 stops, because 078
# changed a function 035 makes).
#
# The connection string is read from ~/.clarity-backup.env (DB_URL=..., the file scripts/backup-db.sh uses, chmod
# 600), never typed on the command line and never printed. It refuses the test project. Before part1, part2 or part3
# it shows the project it reached and waits for you to type yes (part4 too).
#
# SAFETY: do not add "set -x", "echo $LIVE_URL" or similar to this file.

set +x
set -euo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$SCRIPT_DIR/.." && pwd)"
# shellcheck source=test-db-common.sh
. "$SCRIPT_DIR/test-db-common.sh"
FAIL_PREFIX="Stopped"
# A rehearsal points this at its own file; on go-live day leave it alone.
LIVE_ENV_FILE="${GO_LIVE_ENV_FILE:-$LIVE_ENV_FILE}"
MIG="$REPO/supabase/migrations"

PART1="024 TEST024 025 TICK001-024 022 023 TICK022-023 026 027 028 029 030 031 032 033"
PART2="034 036 037 035 038 039 040 041 TEST041 042 043 044 045 046 047 048 049 050 051 052 053 054 055 056 057 058 059 060 061 062 063 064 065 066 068 069 070 071 072 073 074 075 076 077 078 079 080 081 082 083 084 085 086 087 088 089 090 091 092"
PART3="021 TICK021"
PART4="094 095 096 097 098 099 100 101 102 103 104 105 106 107 111 112 114 116 118 123 125 126 127 128 130 131 132 133 134 135 136 137 138 140 142 146 147 148 149 150 151 152 154 155 156 158 159 162 163 164 165 166 167 168 169 170 171 172 173 174 175 176 179 180 181 182 183 184 185 186 187 188 189 191 192 193 194 195 196 197 198 199 200 201 202 203 204"

file_of() {
  local f
  f=$(cd "$MIG" && ls "$1"_*.sql 2>/dev/null | head -1)
  [ -n "$f" ] || fail "no migration file starts with $1 in supabase/migrations."
  printf '%s' "$MIG/$f"
}

usage() {
  sed -n '6,16p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 2
}

WHAT="${1:-}"
FROM=""
if [ "$#" -eq 3 ] && [ "$2" = "from" ]; then
  FROM="$3"
  case "$FROM" in [0-9][0-9][0-9]) ;; *) usage ;; esac
elif [ "$#" -ne 1 ]; then
  usage
fi

if [ "$WHAT" = "list" ]; then
  for part in part1 part2 part3 part4; do
    case "$part" in part1) items="$PART1" ;; part2) items="$PART2" ;; part3) items="$PART3" ;; part4) items="$PART4" ;; esac
    echo "$part:"
    for item in $items; do
      case "$item" in
        TEST024) echo "  supabase/024_baseline_test.sql (reads only; must say ALL CHECKS PASSED)" ;;
        TEST041) echo "  supabase/041_confidence_bank_labels_test.sql (reads only)" ;;
        TICK*) echo "  ticks ${item#TICK} in public.migration_log" ;;
        *) echo "  supabase/migrations/$(basename "$(file_of "$item")")" ;;
      esac
    done
  done
  exit 0
fi

case "$WHAT" in who|check|baseline|checks|part1|part2|part3|part4) ;; *) usage ;; esac

find_pg_tools
read_db_url "$LIVE_ENV_FILE" "the connection file"
LIVE_URL="$READ_URL"
LIVE_PASS="$READ_PASS"
READ_URL=""
READ_PASS=""
case "$(url_without_password "$LIVE_URL" "$LIVE_PASS")" in
  *"$TEST_PROJECT_REF"*) fail "the connection file points at the test project, not live, so nothing was done." ;;
esac

ERR=$(mktemp -t clarity-go-live)
OUT=$(mktemp -t clarity-go-live)
trap 'rm -f "$ERR" "$OUT"' EXIT

psql_run() {
  # psql_run [psql options...]: connects to the database in the connection file, stops at the first error.
  "$PG_BIN/psql" --dbname="$LIVE_URL" --no-psqlrc --quiet --set=ON_ERROR_STOP=1 "$@"
}

# The project reached, from the connection string without its password (the reference is not a secret).
project_ref() {
  local bare ref
  bare="$(url_without_password "$LIVE_URL" "$LIVE_PASS")"
  ref=$(printf '%s' "$bare" | sed -n 's#.*://postgres\.\([a-z0-9]*\)[:@].*#\1#p')
  [ -n "$ref" ] || ref=$(printf '%s' "$bare" | sed -n 's#.*@db\.\([a-z0-9]*\)\.supabase\.co.*#\1#p')
  [ -n "$ref" ] || ref="(not a Supabase address)"
  printf '%s' "$ref"
}

who() {
  echo "Project: $(project_ref)"
  if ! psql_run --no-align --tuples-only --field-separator=' ' \
       --command="select 'Database: ' || current_database() || ', signed in as ' || current_user || ', Postgres ' || current_setting('server_version') || ', ' || (select count(*) from auth.users) || ' accounts'" \
       > "$OUT" 2> "$ERR"; then
    show_errors "$ERR"
    fail "couldn't connect. Check the connection file, then try again."
  fi
  cat "$OUT"
}

read_only_file() {
  # Runs one file inside a read-only transaction that is rolled back, and shows its table.
  {
    printf '%s\n' 'begin transaction read only;'
    cat "$1"
    printf '\n%s\n' 'rollback;'
  } | psql_run > "$OUT" 2> "$ERR" || { show_errors "$ERR"; fail "the read stopped with the error above. Nothing was changed."; }
  cat "$OUT"
}

case "$WHAT" in
  who) who; exit 0 ;;
  check) who; echo; read_only_file "$REPO/supabase/check-migrations-run.sql"; exit 0 ;;
  baseline) who; echo; read_only_file "$REPO/supabase/024_baseline_test.sql" | grep -v '^ *NOTE'; exit 0 ;;
  checks) who; echo; read_only_file "$REPO/supabase/go-live-checks.sql"; exit 0 ;;
esac

case "$WHAT" in part1) ITEMS="$PART1" ;; part2) ITEMS="$PART2" ;; part3) ITEMS="$PART3" ;; part4) ITEMS="$PART4" ;; esac
if [ -n "$FROM" ]; then
  case " $ITEMS " in *" $FROM "*) ;; *) fail "$FROM isn't one of $WHAT's files (see: bash scripts/go-live-migrate.sh list)." ;; esac
  kept=""; seen=""
  for item in $ITEMS; do
    [ "$item" = "$FROM" ] && seen=1
    [ -n "$seen" ] && kept="$kept $item"
  done
  ITEMS="${kept# }"
  echo "Carrying on from $FROM: $ITEMS"
fi

who
echo
echo "This CHANGES the database above ($WHAT). Type yes and press Return to go on, anything else to stop."
read -r answer
[ "$answer" = "yes" ] || fail "you didn't type yes, so nothing was done."

start_all=$(date +%s)
for item in $ITEMS; do
  t0=$(perl -MTime::HiRes=time -e 'printf "%.3f", time')
  case "$item" in
    TEST024|TEST041)
      if [ "$item" = "TEST024" ]; then f="$REPO/supabase/024_baseline_test.sql"; else f="$REPO/supabase/041_confidence_bank_labels_test.sql"; fi
      if ! psql_run --no-align --tuples-only --file="$f" > "$OUT" 2> "$ERR"; then
        show_errors "$ERR"; fail "$(basename "$f") stopped with the error above."
      fi
      if [ "$item" = "TEST024" ] && ! grep -q 'ALL CHECKS PASSED' "$OUT"; then
        grep -v '^NOTE' "$OUT" || true
        fail "024's check didn't say ALL CHECKS PASSED (the lines above). Nothing after 024 was run. Send them to Claude."
      fi
      if [ "$item" = "TEST041" ] && ! grep -q 'PASSED' "$ERR"; then
        show_errors "$ERR"; fail "041's check didn't say PASSED (above)."
      fi
      label="$(basename "$f")"
      ;;
    TICK001-024)
      psql_run --command="update public.migration_log set status = 'ran', checked_at = now(), note = coalesce(note, '') || ' Ticked from the 024 baseline check.' where number between 1 and 20 and number not in (3, 12) and status = 'not checked'; update public.migration_log set status = 'ran', checked_at = now() where number = 24 and status = 'not checked'; update public.migration_log set status = 'ran', checked_at = now(), note = coalesce(note, '') || ' Already on live: its column is in 024''s baseline.' where number is null and name in ('add_personal_goal_to_profiles', 'add_show_mission_in_header_to_profiles') and status = 'not checked';" > /dev/null 2> "$ERR" || { show_errors "$ERR"; fail "the ticks stopped with the error above."; }
      label="ticked 001 to 020 (not 003 or 012), 024 and the two profile files"
      ;;
    TICK022-023|TICK021)
      nums="22, 23"; [ "$item" = "TICK021" ] && nums="21"
      psql_run --command="update public.migration_log set status = 'ran', checked_at = now() where number in ($nums) and status = 'not checked';" > /dev/null 2> "$ERR" || { show_errors "$ERR"; fail "the tick stopped with the error above."; }
      label="ticked ${item#TICK}"
      ;;
    *)
      f="$(file_of "$item")"
      label="$(basename "$f")"
      # 021 holds its own begin and commit; every other file runs in one transaction of its own.
      if grep -q -i -E '^[[:space:]]*(begin|commit)[[:space:]]*;' "$f"; then single=(); else single=(--single-transaction); fi
      if ! psql_run ${single[@]+"${single[@]}"} --file="$f" > /dev/null 2> "$ERR"; then
        show_errors "$ERR"
        fail "$label stopped with the error above. Nothing in that file was kept; the files before it were. Send the error to Claude, then carry on from this file: bash scripts/go-live-migrate.sh $WHAT from $item"
      fi
      ;;
  esac
  t1=$(perl -MTime::HiRes=time -e 'printf "%.3f", time')
  printf 'ok   %-48s %5.1f s\n' "$label" "$(echo "$t1 - $t0" | bc)"
  # Messages worth reading (a job not scheduled, Vault missing), never the usual "already exists, skipping".
  said=$(grep -E 'NOTICE|WARNING' "$ERR" | grep -v -E 'already exists|does not exist|skipping|CHECKS PASSED' | sed 's/^psql:[^ ]*: /     /' || true)
  [ -z "$said" ] || redact "$said"
done
echo
echo "Done: $WHAT in $(( $(date +%s) - start_all )) seconds."
