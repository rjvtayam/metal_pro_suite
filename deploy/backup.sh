#!/bin/sh
# METAL PRO SUITE — nightly database backup (docs/DEPLOYMENT_PLAN.md §10).
#
# Neon is the system of record, but a restore drill or a bad truncate should
# never depend on a single vendor's retention: backup.timer runs this nightly
# and keeps BACKUP_KEEP_DAYS (default 14) days of `pg_dump --format=custom`
# dumps on the VM. The VM itself stays disposable (§10) — these files are the
# one thing on it worth copying offsite (future: OCI Object Storage, plan §13).
#
# pg_dump runs inside the official postgres container so the host never needs
# a client package and the dump version tracks Neon's server: pg_dump can
# dump the SAME or an OLDER server, never a newer one — bump BACKUP_PG_IMAGE
# when Neon upgrades (a version mismatch fails the run, which systemd alerts
# on, so it cannot rot silently).
#
# Exits non-zero on any failure so systemd mails a real alert.

set -eu

env_file="$(dirname "$0")/.env"
backup_dir="${BACKUP_DIR:-/var/backups/metalpro}"
keep_days="${BACKUP_KEEP_DAYS:-14}"
pg_image="${BACKUP_PG_IMAGE:-postgres:17-alpine}"

log() {
	printf '%s metalpro-backup: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

[ -f "$env_file" ] || {
	log "ERROR: $env_file not found (DATABASE_URL lives there, chmod 600)"
	exit 1
}

# Same extraction watchdog.sh uses; .env is compose's env_file (plan §6).
raw="$(sed -n 's/^DATABASE_URL=//p' "$env_file" | head -n1 | tr -d '"')"
case "$raw" in
postgresql+asyncpg://*) url="$(printf '%s' "$raw" | sed 's|^postgresql+asyncpg://|postgresql://|')" ;;
postgresql://*) url="$raw" ;;
*)
	log "ERROR: DATABASE_URL missing or not a postgres:// URL in $env_file"
	exit 1
	;;
esac

mkdir -p "$backup_dir"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
tmp="$backup_dir/.metalpro-${stamp}.partial"
final="$backup_dir/metalpro-${stamp}.dump"
trap 'rm -f "$tmp"' EXIT

log "dumping to ${final} (image=${pg_image})"
# --no-owner/--no-privileges: the restore target may be a fresh Neon branch
# with a different role name; grants are meaningless in the single-role DB.
docker run --rm \
	"${pg_image}" \
	pg_dump --dbname="$url" --format=custom --no-owner --no-privileges >"$tmp"

[ -s "$tmp" ] || {
	log "ERROR: dump is empty"
	exit 1
}
mv "$tmp" "$final"
trap - EXIT

# Prune by age; keep at least the newest file regardless of age.
find "$backup_dir" -name 'metalpro-*.dump' -mtime "+$keep_days" -delete
count="$(find "$backup_dir" -name 'metalpro-*.dump' | wc -l | tr -d ' ')"
size="$(du -h "$final" | cut -f1)"
log "ok: ${final} (${size}), ${count} dump(s) retained (keep ${keep_days}d)"
