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
echo "${SCHEDULER_NOW}" > "${BACKUP_DIR}/.last-dump"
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

# ---- what to do: dump, resend, wait, done -----------------------------------------------------------------------------
D="$(at '2027-01-02 06:00:20')"
check 'action: a new time without a dump is a dump' dump "$(backup_action "$(at '2027-01-02 12:00:05')" "${D}" "${D}" 1)"
check 'action: a waiting file right after the failed copy waits' wait "$(backup_action "$(at '2027-01-02 06:10')" "${D}" "${D}" 1)"
check 'action: a waiting file is sent again after 30 min' resend "$(backup_action "$(at '2027-01-02 06:30:30')" "${D}" "${D}" 1)"
check 'action: and again 30 min after the last resend' resend "$(backup_action "$(at '2027-01-02 07:01')" "${D}" "$(at '2027-01-02 06:30:30')" 1)"
check 'action: nothing waits, nothing due' 'done' "$(backup_action "$(at '2027-01-02 07:01')" "${D}" "${D}" 0)"

# ---- the far side down for a day: the real backup.sh and scheduler.sh on a faked clock ---------------------------------
# pg_dump and pg_restore are stand-ins; the cipher (gpg) and the checksums are real. The far side is a folder that refuses
# every file while DOWN exists. A round every 30 minutes.
if command -v gpg > /dev/null 2>&1; then
  F="${T}/far-test"
  mkdir -p "${F}/bin" "${F}/b" "${F}/far"
  # shellcheck disable=SC2016 # the stand-in's own variables, expanded when it runs
  printf '%s\n' '#!/usr/bin/env bash' 'echo dump >> "${DUMP_LOG}"' 'printf "PGDMP stand-in %s\n" "${SCHEDULER_NOW:-0}"' \
    'head -c 4096 /dev/urandom' > "${F}/bin/pg_dump"
  printf '%s\n' '#!/usr/bin/env bash' 'cat > /dev/null' > "${F}/bin/pg_restore"
  chmod +x "${F}/bin/pg_dump" "${F}/bin/pg_restore"
  # shellcheck disable=SC2016 # expanded by the inner shell of backup.sh, with the file as $1
  FAR_COPY='echo "copy $(basename "$1")" >> "$COPY_LOG"; [ ! -e "$FAR/DOWN" ] && cp "$1" "$FAR/"'
  TEST_KEY="test-key-0123456789abcdef0123456789abcdef"
  far_round() {
    PATH="${F}/bin:${PATH}" DUMP_LOG="${F}/dumps.log" COPY_LOG="${F}/copies.log" FAR="${F}/far" \
      BACKUP_ENCRYPTION_KEY="${TEST_KEY}" BACKUP_COPY_COMMAND="${FAR_COPY}" \
      BACKUP_DIR="${F}/b" SCHEDULER_NOW="$(at "$1")" SCHEDULER_ONCE=1 ALERT_SCRIPT="${T}/alert.sh" \
      BACKUP_AT='00:00,06:00,12:00,18:00' BACKUP_RETRY_MINUTES=30 BACKUP_DISK_USED=10 \
      "${HERE}/scripts/scheduler.sh" > /dev/null 2>&1
  }
  lines() { if [ -f "$1" ]; then grep -c "$2" "$1"; else echo 0; fi; }
  files_in() { find "$1" -maxdepth 1 -name 'datacare-*.dump.gpg' | wc -l | tr -d ' '; }

  far_round '2027-01-05 05:40'
  check 'far: the first round dumps and copies' '1 1' "$(lines "${F}/dumps.log" dump) $(files_in "${F}/far")"
  touch "${F}/far/DOWN"
  T0="$(at '2027-01-05 06:00:10')"
  for k in $(seq 0 45); do far_round "$(date -u -d "@$((T0 + k * 1800))" '+%F %T')"; done
  # 46 rounds, 06:00:10 to 05:00:10 the next day. 06:00, 12:00, 18:00 and 00:00: four dumps, the first round's makes five.
  check 'far down a day: one dump per time of BACKUP_AT, not one per retry' 5 "$(lines "${F}/dumps.log" dump)"
  # 4 dumps, each followed by one failed copy; the 42 other rounds each send the waiting file once.
  check 'far down a day: the other rounds only send the waiting file again' 46 \
    "$(($(lines "${F}/copies.log" 'copy datacare-.*\.dump\.gpg$') - 1))"
  check 'far down a day: the disk holds 5 dumps, not 46' 5 "$(files_in "${F}/b")"
  check 'far down a day: nothing new reached the far side' 1 "$(files_in "${F}/far")"
  check 'far down a day: four files wait for their copy' 4 "$(waiting_files "${F}/b" | wc -l | tr -d ' ')"
  rm -f "${F}/far/DOWN"
  DUMPS_BEFORE="$(lines "${F}/dumps.log" dump)"
  far_round '2027-01-06 05:30:30'
  NEWEST="$(local_dumps "${F}/b" | tail -1)"
  check 'far back: the waiting file is copied, without a new dump' "${DUMPS_BEFORE} yes" \
    "$(lines "${F}/dumps.log" dump) $([ -e "${F}/far/$(basename "${NEWEST}")" ] && echo yes)"
  check 'far back: and marked copied, with .last-copy' "yes $(at '2027-01-06 05:30:30')" \
    "$([ -e "${NEWEST}.copied" ] && echo yes) $(cat "${F}/b/.last-copy")"
  check 'far back: the older waiting files are covered by it' 0 "$(waiting_files "${F}/b" | wc -l | tr -d ' ')"
  far_round '2027-01-06 05:55'
  check 'far back: then nothing until the next time' "${DUMPS_BEFORE}" "$(lines "${F}/dumps.log" dump)"

  # The clean-up never deletes a waiting file, unless the disk is full; then only the newest waiting file stays.
  P="${T}/prune-test"
  mkdir -p "${P}"
  for st in 20261210T060000Z 20261211T060000Z 20261212T060000Z; do
    echo "x ${st}" > "${P}/datacare-${st}.dump.gpg"
    printf '%s  %s\n' "$(sha256sum "${P}/datacare-${st}.dump.gpg" | cut -d' ' -f1)" "datacare-${st}.dump.gpg" \
      > "${P}/datacare-${st}.dump.gpg.sha256"
  done
  : > "${P}/datacare-20261210T060000Z.dump.gpg.copied"
  touch "${F}/far/DOWN"
  resend_at_disk() {
    PATH="${F}/bin:${PATH}" COPY_LOG="${F}/copies.log" FAR="${F}/far" BACKUP_DIR="${P}" \
      BACKUP_ENCRYPTION_KEY="${TEST_KEY}" BACKUP_COPY_COMMAND="${FAR_COPY}" \
      SCHEDULER_NOW="$(at '2027-01-06 12:00')" BACKUP_DISK_USED="$1" DISK_PERCENT=85 \
      "${HERE}/scripts/backup.sh" --resend > /dev/null 2>&1
  }
  names() { local_dumps "$1" | while IFS= read -r f; do basename "${f}"; done | tr '\n' ' ' | sed 's/ $//'; }
  resend_at_disk 10
  check 'prune: old and copied goes; the two waiting stay (disk 10%)' \
    'datacare-20261211T060000Z.dump.gpg datacare-20261212T060000Z.dump.gpg' "$(names "${P}")"
  resend_at_disk 90
  check 'prune: disk at 90%: only the newest waiting file stays' 'datacare-20261212T060000Z.dump.gpg' "$(names "${P}")"
  rm -f "${F}/far/DOWN"
else
  echo "SKIP the far-side tests: gpg is not installed"
fi

echo "test-schedule: ${PASSES} passed, ${FAILS} failed"
[ "${FAILS}" = 0 ]
