#!/usr/bin/env bash
# Shared by backup.sh, restore-drill.sh and alert-check.sh (RUNBOOK.md). Sourced, never run.
#
# The database is reached through the libpq variables (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE), so the same
# scripts run in the tools container and against any PostgreSQL 16 with its client programs on the PATH.
#
# The backup key. Its value is never in git, in .env, in an argument or in a log. Either
#   BACKUP_KEY_FILE  names a file that holds it (the compose stack mounts a secret at /run/secrets/backup_key), or
#   BACKUP_KEY_VAR   names the environment variable that holds it (default BACKUP_ENCRYPTION_KEY).
#
# The cipher is a port: BACKUP_CIPHER=gpg (default; AES256, symmetric) or openssl (AES-256-CBC, PBKDF2). Either reads the
# key through a file descriptor, never from its command line.

BACKUP_CIPHER="${BACKUP_CIPHER:-gpg}"
BACKUP_KEY_VAR="${BACKUP_KEY_VAR:-BACKUP_ENCRYPTION_KEY}"

log() { printf '[%s] %s\n' "${LOG_TAG:-saas}" "$*"; }
die() {
  printf '[%s] %s\n' "${LOG_TAG:-saas}" "$*" >&2
  exit 1
}

now_ms() { date +%s%3N; }
elapsed() { awk -v a="$1" -v b="$(now_ms)" 'BEGIN { printf "%.1f s", (b - a) / 1000 }'; }
size_of() { wc -c < "$1" | tr -d ' '; }
human() { awk -v n="$1" 'BEGIN { split("B KB MB GB TB", u); i = 1; while (n >= 1024 && i < 5) { n /= 1024; i++ } printf "%.1f %s", n, u[i] }'; }

# The key, on standard output, for a process substitution only.
backup_key() {
  local key=''
  if [ -n "${BACKUP_KEY_FILE:-}" ]; then
    [ -r "${BACKUP_KEY_FILE}" ] || die "the key file named by BACKUP_KEY_FILE cannot be read"
    key="$(tr -d '\r\n' < "${BACKUP_KEY_FILE}")"
  else
    key="${!BACKUP_KEY_VAR:-}"
  fi
  [ "${#key}" -ge 32 ] || die "no backup key of at least 32 characters (BACKUP_KEY_FILE, or the variable named by BACKUP_KEY_VAR)"
  printf '%s' "${key}"
}

# Called first by every script that uses the key: a missing or short key stops the run here, in this shell, and never
# reaches the cipher as an empty passphrase (a process substitution cannot stop its parent).
# It also makes the private GnuPG home here, in the script's own shell: the cipher runs in a pipeline's subshell, where a
# home made there would be lost to the clean-up.
require_key() {
  backup_key > /dev/null
  if [ "${BACKUP_CIPHER}" = gpg ]; then gpg_home > /dev/null; fi
}

# The file name ending of an encrypted dump.
cipher_suffix() {
  case "${BACKUP_CIPHER}" in
    gpg) echo gpg ;;
    openssl) echo enc ;;
    *) die "BACKUP_CIPHER must be gpg or openssl" ;;
  esac
}

# A private GnuPG home for this run: nothing is kept between runs and no agent caches the key.
gpg_home() {
  if [ -z "${GNUPG_RUN_HOME:-}" ]; then
    GNUPG_RUN_HOME="$(mktemp -d)"
    chmod 700 "${GNUPG_RUN_HOME}"
  fi
  printf '%s' "${GNUPG_RUN_HOME}"
}
gpg_cleanup() {
  if [ -n "${GNUPG_RUN_HOME:-}" ]; then
    gpgconf --homedir "${GNUPG_RUN_HOME}" --kill all > /dev/null 2>&1 || true
    rm -rf "${GNUPG_RUN_HOME}"
  fi
}

# stdin -> stdout. The key comes in on descriptor 3.
encrypt_stream() {
  case "${BACKUP_CIPHER}" in
    gpg)
      gpg --homedir "$(gpg_home)" --batch --yes --quiet --no-symkey-cache --pinentry-mode loopback \
        --passphrase-fd 3 --symmetric --cipher-algo AES256 --s2k-digest-algo SHA512 --s2k-count 65011712 \
        --compress-algo none --output - 3< <(backup_key)
      ;;
    openssl)
      openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass fd:3 3< <(backup_key)
      ;;
    *) die "BACKUP_CIPHER must be gpg or openssl" ;;
  esac
}

# stdin -> stdout. KEY_SOURCE=wrong decrypts with a fresh random key instead: the drill's proof that the file cannot be
# opened without the real one.
decrypt_stream() {
  local source="${1:-real}"
  local key_cmd=(backup_key)
  [ "${source}" = wrong ] && key_cmd=(random_key)
  case "${BACKUP_CIPHER}" in
    gpg)
      gpg --homedir "$(gpg_home)" --batch --yes --quiet --no-symkey-cache --pinentry-mode loopback \
        --passphrase-fd 3 --decrypt --output - 3< <("${key_cmd[@]}")
      ;;
    openssl)
      openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass fd:3 3< <("${key_cmd[@]}")
      ;;
    *) die "BACKUP_CIPHER must be gpg or openssl" ;;
  esac
}

random_key() { head -c 48 /dev/urandom | od -An -tx1 | tr -d ' \n'; }

# The newest encrypted dump in a folder, or nothing.
latest_dump() {
  local dir="$1"
  find "${dir}" -maxdepth 1 -type f -name "datacare-*.dump.$(cipher_suffix)" -printf '%f\n' 2> /dev/null |
    sort | tail -1 | sed "s#^#${dir}/#"
}

sha256_of() {
  if command -v sha256sum > /dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

# The rows of every shop in every table that carries tenant_id, plus the service's own rows of each shop, as sorted
# lines `table|tenant|rows`. Run as the owner: the owner is a superuser and reads past row security.
count_rows() {
  local db="$1" q
  q="$(psql -X -q -A -t -v ON_ERROR_STOP=1 -d "${db}" <<'SQL'
SELECT string_agg(
  format('SELECT %L AS t, tenant_id::text AS shop, count(*) AS n FROM %I.%I GROUP BY tenant_id', c.table_schema || '.' || c.table_name, c.table_schema, c.table_name),
  E'\nUNION ALL ' ORDER BY c.table_schema, c.table_name)
FROM information_schema.columns c
JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
WHERE c.column_name = 'tenant_id' AND t.table_type = 'BASE TABLE' AND c.table_schema IN ('public', 'platform');
SQL
  )"
  [ -n "${q}" ] || die "no table with tenant_id in ${db}"
  printf '%s;\n' "${q}" | psql -X -q -A -t -F '|' -v ON_ERROR_STOP=1 -d "${db}" -f - | LC_ALL=C sort
}
