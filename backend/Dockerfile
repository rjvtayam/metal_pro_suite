# syntax=docker/dockerfile:1
# METAL PRO SUITE backend — production image (docs/DEPLOYMENT_PLAN.md P0-2).
#
# Multi-arch: python:3.12-slim ships amd64 + arm64, so the same image runs on
# the Oracle Always Free ARM VM and on any amd64 host. Phase 2 step 4 proves
# the arm64 Chromium bundle renders a real PDF before this ships.

FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    # Browsers install to a shared, chown-able path instead of /root (the
    # container runs as a non-root user).
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

WORKDIR /app

# curl -> image HEALTHCHECK; ca-certificates -> Playwright + outbound TLS;
# libatomic1 -> playwright/driver/node needs libatomic.so.1, which Debian
# trixie slim omits (playwright install --with-deps does not pull it).
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates libatomic1 \
    && rm -rf /var/lib/apt/lists/*

COPY . .

# Install the app (PDF extra pulls Playwright) and Chromium with its system
# dependencies. Run as root so --with-deps can apt-get; runtime keeps the libs.
RUN pip install ".[pdf]" \
    && playwright install --with-deps chromium \
    && rm -rf /var/lib/apt/lists/*

# Non-root runtime user; owns the app and the browser cache.
RUN useradd --create-home --uid 10001 --shell /usr/sbin/nologin mps \
    && chown -R mps:mps /app /ms-playwright

USER mps

EXPOSE 8000

# /readyz verifies DB + object storage (H6), not just that the process
# answers. The Host header must match ALLOWED_HOSTS: TrustedHostMiddleware
# rejects a bare 127.0.0.1 Host with 400 in production (F4 forbids localhost
# in ALLOWED_HOSTS), which would keep the container unhealthy forever.
# ${API_DOMAIN:-localhost} keeps bare dev runs working (dev allows any host);
# compose overrides this healthcheck with its own API_DOMAIN-strict version.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD curl -fsS -H "Host: ${API_DOMAIN:-localhost}" \
        "http://127.0.0.1:${PORT:-8000}/readyz" || exit 1

# Migrations first (plan §8): a failed `alembic upgrade head` fails the
# container start, so the previous container keeps serving. --proxy-headers +
# --forwarded-allow-ips make uvicorn trust Caddy's X-Forwarded-* (the app's
# own client-IP logic reads them too, deps.py P0-4).
CMD ["sh", "-c", "alembic upgrade head && python -m app.cli create-admin --if-env && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
