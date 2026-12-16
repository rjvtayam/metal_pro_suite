#!/bin/sh
# METAL PRO SUITE — nightly watchdog for the Oracle Always Free VM
# (docs/DEPLOYMENT_PLAN.md §4-D1, §12).
#
# OCI may reclaim an Always Free instance whose 7-day 95th-percentile CPU,
# network AND memory all sit below 20% — roughly under 1.2 h/day of real
# activity. This script, run nightly by watchdog.timer, does two things:
#   1. health-checks the app through Caddy (inbound HTTP + real work),
#   2. burns WATCHDOG_MINUTES (default 120) of CPU with a tiny network
#      touch every minute, so both metrics stay above the idle threshold.
# It writes nothing outside its own log line and exits non-zero only when
# the health check fails, so systemd mails a real alert on real trouble.

set -eu

MINUTES="${WATCHDOG_MINUTES:-120}"

log() {
	printf '%s metalpro-watchdog: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

# 1. Health through the local proxy — exercises app + Caddy together.
code="$(curl -fsS -o /dev/null -w '%{http_code}' --max-time 30 \
	http://127.0.0.1/healthz 2>/dev/null || printf 000)"
log "healthz=$code"
[ "$code" = "200" ] || {
	log "ERROR: health check failed (http=$code)"
	exit 1
}

# 2. Network touches in the background: one tiny HTTPS request per minute.
i=0
(
	while [ "$i" -lt "$MINUTES" ]; do
		sleep 60
		curl -fsS -o /dev/null --max-time 10 \
			https://cp.cloudflare.com/generate_204 2>/dev/null || true
		i=$((i + 1))
	done
) &
net_pid=$!

# 3. CPU burn: `yes | sha256sum` is a single process pair pinned at ~100%
#    of one core (~50% of the 2-OCPU box) for exactly MINUTES minutes.
log "burning CPU for ${MINUTES} min (keepalive, plan §12)"
timeout "$((MINUTES * 60))" sh -c 'yes | sha256sum >/dev/null' || true

kill "$net_pid" 2>/dev/null || true
wait "$net_pid" 2>/dev/null || true
log "done"
