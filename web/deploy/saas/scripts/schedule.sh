#!/usr/bin/env bash
# When a backup is due, and which files are kept (RUNBOOK.md "Backup"). Sourced, never run. Pure arithmetic on UTC epoch
# seconds and file names, so ci/test-schedule.sh tests it on a faked clock; no function here reads the clock itself.
#
#   BACKUP_AT            the times of the day, UTC, HH:MM, separated by commas or spaces. Default every six hours.
#   BACKUP_RETRY_MINUTES a failed backup is tried again after this long, not at the next time of the day (default 30)
#   KEEP_ALL_DAYS        every file of the last this many days is kept (default 3) ...
#   RETENTION_DAYS       ... then the newest file of each day, up to this many days (default 14); older files go

BACKUP_AT="${BACKUP_AT:-00:00,06:00,12:00,18:00}"
BACKUP_RETRY_MINUTES="${BACKUP_RETRY_MINUTES:-30}"
KEEP_ALL_DAYS="${KEEP_ALL_DAYS:-3}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

# The times of BACKUP_AT as seconds after midnight, sorted, one per line. A malformed entry fails.
slot_seconds() {
  local entry h m out=()
  for entry in ${BACKUP_AT//,/ }; do
    [[ "${entry}" =~ ^([01][0-9]|2[0-3]):([0-5][0-9])$ ]] || {
      echo "BACKUP_AT: '${entry}' is not HH:MM" >&2
      return 1
    }
    h="${BASH_REMATCH[1]}"
    m="${BASH_REMATCH[2]}"
    out+=("$((10#${h} * 3600 + 10#${m} * 60))")
  done
  [ "${#out[@]}" -gt 0 ] || {
    echo "BACKUP_AT is empty" >&2
    return 1
  }
  printf '%s\n' "${out[@]}" | sort -n
}

# The latest scheduled time at or before NOW (epoch seconds): today's, or yesterday's last.
latest_slot() {
  local now="$1" day slots s best=''
  day="$((now - now % 86400))"
  slots="$(slot_seconds)" || return 1
  for s in ${slots}; do
    [ "$((day + s))" -le "${now}" ] && best="$((day + s))"
  done
  if [ -z "${best}" ]; then
    s="$(printf '%s\n' "${slots}" | tail -1)"
    best="$((day - 86400 + s))"
  fi
  echo "${best}"
}

# Prints due, wait or done, for NOW, the time of the last good backup and the time of the last attempt (0 = never).
# A time of the day that has passed without a good backup since is due, however late: a round that took longer than a
# minute, or a container that was down at that minute, does not skip it. A failed attempt waits BACKUP_RETRY_MINUTES.
backup_due() {
  local now="$1" last_ok="${2:-0}" last_try="${3:-0}" slot
  slot="$(latest_slot "${now}")" || return 1
  if [ "${last_ok}" -ge "${slot}" ]; then
    echo "done"
  elif [ "${last_try}" -ge "${slot}" ] && [ "$((now - last_try))" -lt "$((BACKUP_RETRY_MINUTES * 60))" ]; then
    echo wait
  else
    echo due
  fi
}

# Reads file names (datacare-YYYYmmddTHHMMSSZ.dump.<ext>, one folder) on standard input and prints those to delete at NOW
# (the caller deletes each one's .sha256 with it; other names are ignored):
# all files of the last KEEP_ALL_DAYS days stay, then the newest file of each UTC day up to RETENTION_DAYS, and nothing
# older. The time is read from the name, not from the file, so a copy with a new date is judged by its backup time.
retention_victims() {
  local now="$1"
  LC_ALL=C sort -r | awk -v now="${now}" -v all="${KEEP_ALL_DAYS}" -v keep="${RETENTION_DAYS}" '
    function epoch(s,   y, mo, d, h, mi, se, days, m) {
      y = substr(s, 1, 4) + 0; mo = substr(s, 5, 2) + 0; d = substr(s, 7, 2) + 0
      h = substr(s, 10, 2) + 0; mi = substr(s, 12, 2) + 0; se = substr(s, 14, 2) + 0
      # days since 1970-01-01 (civil calendar, proleptic Gregorian)
      if (mo <= 2) { y--; m = mo + 9 } else { m = mo - 3 }
      days = 365 * y + int(y / 4) - int(y / 100) + int(y / 400) + int((153 * m + 2) / 5) + d - 719469
      return days * 86400 + h * 3600 + mi * 60 + se
    }
    {
      if (!match($0, /datacare-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]T[0-9][0-9][0-9][0-9][0-9][0-9]Z\.dump\.[a-z]+$/)) next
      stamp = substr($0, RSTART + 9, 16)
      t = epoch(stamp); age = now - t; day = substr(stamp, 1, 8)
      if (age < all * 86400) { kept[day] = 1; next }
      if (age < keep * 86400 && !(day in kept)) { kept[day] = 1; next }
      print
    }'
}

# What the scheduler does at NOW: dump, resend, wait or done. LAST_DUMP is the time of the last good local dump, LAST_TRY
# the last attempt of either kind, WAITING 1 when a dump waits for its copy off the server (waiting_file).
# A new dump is made only when a time of BACKUP_AT has passed since the last good dump (backup_due). A copy that failed is
# not answered with a new dump: after BACKUP_RETRY_MINUTES the waiting file is sent again, so a far side that is down for
# a day costs one file per time of BACKUP_AT, not one every retry.
backup_action() {
  local now="$1" last_dump="${2:-0}" last_try="${3:-0}" waiting="${4:-0}" due
  due="$(backup_due "${now}" "${last_dump}" "${last_try}")" || return 1
  case "${due}" in
    due) echo dump ;;
    wait) echo wait ;;
    *)
      if [ "${waiting}" = 1 ]; then
        if [ "$((now - last_try))" -ge "$((BACKUP_RETRY_MINUTES * 60))" ]; then echo resend; else echo wait; fi
      else
        echo "done"
      fi
      ;;
  esac
}

# The dumps of DIR (not their .sha256, .copied or .partial), oldest first. A file's name holds its time, so the order of
# the names is the order of time.
local_dumps() {
  find "$1" -maxdepth 1 -type f -name 'datacare-*.dump.*' ! -name '*.sha256' ! -name '*.copied' ! -name '*.partial' \
    2> /dev/null | LC_ALL=C sort
}

# The dumps not yet copied off the server that are newer than the newest copied one, oldest first. backup.sh marks a
# copied dump with an empty <file>.copied. A dump older than the newest copied one is covered by that copy and is no
# longer waiting.
waiting_files() {
  local dir="$1" f newest=''
  while IFS= read -r f; do
    [ -e "${f}.copied" ] && newest="${f}"
  done < <(local_dumps "${dir}")
  local_dumps "${dir}" | while IFS= read -r f; do
    [ -e "${f}.copied" ] && continue
    [[ -n "${newest}" && ! "${f}" > "${newest}" ]] && continue
    echo "${f}"
  done
}

# The one file a resend sends: the newest waiting dump, or nothing.
waiting_file() { waiting_files "$1" | tail -1; }
