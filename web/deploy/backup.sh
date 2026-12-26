#!/usr/bin/env bash
# Nightly backup of the whole database: every shop, every year, passwords included (DEPLOY.md §9). Run on the host, from web/:
#   0 1 * * *  cd /path/to/web && deploy/backup.sh >> /var/log/datacare-backup.log 2>&1
#
# A file gets its name only after it has been read through to its end, so a full disk or a stopped server never leaves a
# half file that looks like a backup, and the old files are deleted only after a good new one. Any failure ends with a
# status other than 0: let cron or the monitor report that.
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/datacare}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
PGUSER="${PGUSER:-datacare}"
PGDATABASE="${PGDATABASE:-datacare}"
# How to run a command in the database container.
read -r -a PG_EXEC <<< "${PG_EXEC:-docker compose exec -T postgres}"

umask 077
mkdir -p "${BACKUP_DIR}"
OUT="${BACKUP_DIR}/datacare-$(date +%Y%m%d-%H%M%S).dump"
PART="${OUT}.partial"
trap 'rm -f "${PART}"' EXIT

echo "[backup] ${OUT}"
"${PG_EXEC[@]}" pg_dump -U "${PGUSER}" -d "${PGDATABASE}" -Fc > "${PART}"
"${PG_EXEC[@]}" pg_restore -f /dev/null < "${PART}"
mv "${PART}" "${OUT}"
echo "[backup] size: $(du -h "${OUT}" | cut -f1)"

find "${BACKUP_DIR}" -name 'datacare-*.dump' -mtime "+${RETENTION_DAYS}" -delete
echo "[backup] done; files older than ${RETENTION_DAYS} days deleted. Copy ${BACKUP_DIR} to another place."
