#!/usr/bin/env bash
# Tests of when a backup runs and which files are kept (scripts/schedule.sh, scripts/scheduler.sh), on a faked clock.
# Needs only bash and GNU coreutils; runs in the CI job `SaaS stack` before the stack, and on any machine:
#   web/deploy/saas/ci/test-schedule.sh
set -uo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=../scripts/schedule.sh
. "${HERE}/scripts/schedule.sh"

FAILS=0
PASSES=0
check() { # name expected actual
  if [ "$2" = "$3" ]; then
    PASSES=$((PASSES + 1))
  else
    FAILS=$((FAILS + 1))
    echo "FAIL $1: expected [$2], got [$3]"
  fi
}
at() { date -u -d "$1" +%s; } # a UTC time as epoch seconds

# ---- the times of the day ---------------------------------------------------------------------------------------------
BACKUP_AT='00:00,06:00,12:00,18:00'
check 'slots parsed and sorted' '0 21600 43200 64800' "$(BACKUP_AT='18:00 06:00,00:00,12:00' slot_seconds | tr '\n' ' ' | sed 's/ $//')"
check 'a bad time is refused' 'refused' "$(BACKUP_AT='25:00' slot_seconds 2> /dev/null || echo refused)"
check 'an empty list is refused' 'refused' "$(BACKUP_AT=' ' slot_seconds 2> /dev/null || echo refused)"
check 'latest slot: just after 06:00' "$(at '2027-01-02 06:00')" "$(latest_slot "$(at '2027-01-02 06:00:01')")"
check 'latest slot: on the minute' "$(at '2027-01-02 12:00')" "$(latest_slot "$(at '2027-01-02 12:00')")"
check 'latest slot: before the first of the day is yesterday'"'"'s last' "$(at '2027-01-01 18:00')" \
  "$(BACKUP_AT='01:30,18:00' latest_slot "$(at '2027-01-02 01:00')")"
check 'latest slot: one time a day' "$(at '2027-01-02 01:30')" "$(BACKUP_AT='01:30' latest_slot "$(at '2027-01-02 23:59')")"

# ---- due, wait, done --------------------------------------------------------------------------------------------------
BACKUP_RETRY_MINUTES=30
N="$(at '2027-01-02 06:00:20')"
check 'due at the time' due "$(backup_due "${N}" "$(at '2027-01-02 00:00:40')" 0)"
# The old scheduler ran only while the clock read the minute of BACKUP_AT. A round that ends at 06:01:05, or a container
# that starts at 06:07, must still start the 06:00 backup.
check 'due after the minute has gone (long round)' due "$(backup_due "$(at '2027-01-02 06:01:05')" "$(at '2027-01-02 00:00:40')" 0)"
check 'due after a restart hours later' due "$(backup_due "$(at '2027-01-02 09:47')" "$(at '2027-01-02 00:00:40')" 0)"
check 'due at the first start (never a backup)' due "$(backup_due "${N}" 0 0)"
check 'done once a good backup is made after the time' 'done' "$(backup_due "$(at '2027-01-02 07:00')" "$(at '2027-01-02 06:02')" "$(at '2027-01-02 06:00:20')")"
check 'a failed try waits' wait "$(backup_due "$(at '2027-01-02 06:10')" "$(at '2027-01-02 00:01')" "$(at '2027-01-02 06:00:20')")"
check 'a failed try is retried after 30 min, not tomorrow' due "$(backup_due "$(at '2027-01-02 06:30:30')" "$(at '2027-01-02 00:01')" "$(at '2027-01-02 06:00:20')")"
check 'a try before this time does not hold it back' due "$(backup_due "$(at '2027-01-02 12:00:10')" "$(at '2027-01-02 06:02')" "$(at '2027-01-02 11:59:50')")"
check 'one backup a day: done until the next day' 'done' "$(BACKUP_AT='01:30' backup_due "$(at '2027-01-02 23:00')" "$(at '2027-01-02 01:31')" 0)"
check 'one backup a day: due the next day' due "$(BACKUP_AT='01:30' backup_due "$(at '2027-01-03 01:30:05')" "$(at '2027-01-02 01:31')" 0)"

# ---- the scheduler itself on a faked clock ----------------------------------------------------------------------------
T="$(mktemp -d)"
trap 'rm -rf "${T}"' EXIT
cat > "${T}/backup.sh" << 'EOF'
#!/usr/bin/env bash
# fake backup: fails while FAIL exists, else writes the mark like backup.sh
echo run >> "${BACKUP_DIR}/runs"
[ -f "${BACKUP_DIR}/FAIL" ] && exit 1
echo "${SCHEDULER_NOW}" > "${BACKUP_DIR}/.last-success"
EOF
printf '#!/usr/bin/env bash\nexit 0\n' > "${T}/alert.sh"
chmod +x "${T}/backup.sh" "${T}/alert.sh"
round() { # one round at a faked time
  BACKUP_DIR="${T}/b" SCHEDULER_NOW="$(at "$1")" SCHEDULER_ONCE=1 BACKUP_SCRIPT="${T}/backup.sh" ALERT_SCRIPT="${T}/alert.sh" \
    BACKUP_AT='00:00,06:00,12:00,18:00' BACKUP_RETRY_MINUTES=30 "${HERE}/scripts/scheduler.sh" > /dev/null 2>&1
}
runs() { wc -l < "${T}/b/runs" 2> /dev/null | tr -d ' ' || echo 0; }
mkdir -p "${T}/b"
round '2027-01-02 05:59:50'
check 'scheduler: first start runs the missed 00:00 backup' 1 "$(runs)"
round '2027-01-02 05:59:55'
check 'scheduler: nothing more before 06:00' 1 "$(runs)"
round '2027-01-02 06:03:10'
check 'scheduler: 06:00 caught up at 06:03 (missed minute)' 2 "$(runs)"
round '2027-01-02 06:03:40'
check 'scheduler: not twice for one time' 2 "$(runs)"
touch "${T}/b/FAIL"
round '2027-01-02 12:00:05'
check 'scheduler: the 12:00 backup is tried' 3 "$(runs)"
round '2027-01-02 12:10:00'
check 'scheduler: a failed one waits' 3 "$(runs)"
rm -f "${T}/b/FAIL"
round '2027-01-02 12:30:10'
check 'scheduler: and is tried again 30 min later' 4 "$(runs)"
round '2027-01-02 12:40:00'
check 'scheduler: then done' 4 "$(runs)"

# ---- which files are kept ---------------------------------------------------------------------------------------------
KEEP_ALL_DAYS=3
RETENTION_DAYS=14
NOW="$(at '2027-01-20 07:00')"
FILES=()
for day in 20 19 18 17 16 15 10 7 6 5 4; do
  for hh in 00 06 12 18; do
    t="$(at "2027-01-${day} ${hh}:00:07")"
    [ "${t}" -le "${NOW}" ] && FILES+=("/b/datacare-$(date -u -d "@${t}" +%Y%m%dT%H%M%S)Z.dump.gpg")
  done
done
FILES+=("/b/datacare-20270105T180007Z.dump.gpg.sha256" "/b/notes.txt" "/b/datacare-20270101T000007Z.dump.gpg.partial")
VICTIMS="$(printf '%s\n' "${FILES[@]}" | retention_victims "${NOW}" | LC_ALL=C sort)"
KEPT="$(printf '%s\n' "${FILES[@]}" | grep -E '\.dump\.gpg$' | LC_ALL=C sort | comm -23 - <(printf '%s\n' "${VICTIMS}"))"
count() { if [ -z "$1" ]; then echo 0; else printf '%s\n' "$1" | wc -l | tr -d ' '; fi; }
# 17 Jan 07:00 and later: all (20th: 2, 19th: 4, 18th: 4, 17th: 18:00 and 12:00), the rest of the 17th and 16th, 15th, 10th,
# 7th: the newest of the day; 6 Jan 07:00 is 14 days back: the 6th's 18:00 still stays, 4th and 5th go.
check 'retention: every file of the last 3 days' 12 "$(printf '%s\n' "${KEPT}" | awk -F'datacare-' '$2 >= "20270117T070000Z"' | wc -l | tr -d ' ')"
check 'retention: one a day from 3 to 14 days' '20270116T180007Z 20270115T180007Z 20270110T180007Z 20270107T180007Z 20270106T180007Z' \
  "$(printf '%s\n' "${KEPT}" | awk -F'datacare-' '$2 < "20270117T000000Z" { sub(/\.dump\.gpg$/, "", $2); print $2 }' | LC_ALL=C sort -r | tr '\n' ' ' | sed 's/ $//')"
check 'retention: nothing older than 14 days' 0 "$(count "$(printf '%s\n' "${KEPT}" | awk -F'datacare-' '$2 < "20270106T070000Z"')")"
check 'retention: the 17th before 07:00 keeps only its newest outside the 3 days' '20270117T120007Z 20270117T180007Z' \
  "$(printf '%s\n' "${KEPT}" | grep -o '20270117T[0-9]*Z' | LC_ALL=C sort | tr '\n' ' ' | sed 's/ $//')"
check 'retention: other names are never touched' 0 "$(count "$(printf '%s\n' "${VICTIMS}" | grep -vE '\.dump\.gpg$')")"
# The age is read from the name, across a leap day: exactly 14 days old goes, one second younger stays.
LEAP=/x/datacare-20240229T131415Z.dump.gpg
check 'retention: 14 days to the second across 29 Feb (goes)' "${LEAP}" \
  "$(echo "${LEAP}" | KEEP_ALL_DAYS=0 retention_victims "$(at '2024-03-14 13:14:15')")"
check 'retention: 14 days less a second (stays)' '' \
  "$(echo "${LEAP}" | KEEP_ALL_DAYS=0 retention_victims "$(($(at '2024-03-14 13:14:15') - 1))")"

echo "test-schedule: ${PASSES} passed, ${FAILS} failed"
[ "${FAILS}" = 0 ]
