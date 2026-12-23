# Base images are pinned by digest; Dependabot updates the tag and the digest together.
FROM ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f AS uv

# ─── Stage 1: Build Angular Frontend ──────────────────────────────────────
FROM --platform=$BUILDPLATFORM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS web

WORKDIR /web/web

COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

COPY frontend/ ./
RUN npm run build

# ─── Stage 2: Build Fastapi Backend ──────────────────────────────────────
FROM python:3.15-slim@sha256:614f36057c9e5cc2d5e0f537d9e6986170e27bc010d05aefe969ab3e11da9f5f AS builder

COPY --from=uv /uv /bin/uv

# Byte-compile for faster start-up, copy files out of the cache, never download a Python
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=0

WORKDIR /app

# Dependencies first: this layer is reused as long as uv.lock does not change
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=bind,source=uv.lock,target=uv.lock \
    --mount=type=bind,source=pyproject.toml,target=pyproject.toml \
    uv sync --locked --no-install-project --no-editable

# Then the project itself (README.md is required by the setuptools build)
COPY pyproject.toml uv.lock README.md ./
COPY backend ./backend
COPY --from=web /web/backend/app/webui ./backend/app/webui
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-editable

# ─── Stage 3: Final container ─────────────────────────────────────────────
FROM python:3.15-slim@sha256:614f36057c9e5cc2d5e0f537d9e6986170e27bc010d05aefe969ab3e11da9f5f AS runtime

LABEL maintainer="cyr-ius <https://github.com/cyr-ius>"
LABEL org.opencontainers.image.title="Docker Mailserver UI"
LABEL org.opencontainers.image.description="Webinterface for Docker Mailserver "
LABEL org.opencontainers.image.source="https://github.com/cyr-ius/mailserver-ui"
LABEL org.opencontainers.image.url="https://github.com/cyr-ius/mailserver-ui"
LABEL org.opencontainers.image.licenses="MIT"

RUN apt-get update && \
    apt-get install -y --no-install-recommends docker-cli curl ca-certificates && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=builder /app/.venv /app/.venv
COPY --from=builder /app/backend/app /app/mailserver-ui

ENV PATH="/app/.venv/bin:${PATH}" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

# Release version shown by the API (passed by the image workflow)
ARG VERSION
ENV APP_VERSION=${VERSION}

# Administration CLI (reset-password, revoke-tokens, db-upgrade)
RUN printf '#!/bin/sh\ncd /app && exec python -m mailserver-ui.cli "$@"\n' \
        > /usr/local/bin/mailserver-ui-cli && \
    chmod 0755 /usr/local/bin/mailserver-ui-cli

# Unprivileged user (fixed UID/GID so a volume can be prepared for it), owning
# the data directory. A volume created by an older, root-run release must be
# handed over once: chown -R 10001:10001 (see the installation guide).
RUN groupadd --system --gid 10001 mailserver-ui && \
    useradd --system --uid 10001 --gid 10001 --create-home \
        --home-dir /home/mailserver-ui --shell /usr/sbin/nologin mailserver-ui && \
    install -d -o 10001 -g 10001 -m 0750 /var/lib/mailserver-ui

VOLUME ["/var/lib/mailserver-ui"]

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
    CMD curl -f http://localhost:8000/api/health || exit 1

EXPOSE 8000

USER 10001:10001

CMD ["uvicorn", "mailserver-ui.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2"]
