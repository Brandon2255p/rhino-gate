# The Rhino Gate review worker, with its scanners. Build from the repo root:
#   docker build -f worker/Dockerfile -t rhino-gate-worker .
# Scanner versions are pinned below; bump them on purpose and let CI (worker image job) prove the build.

FROM debian:bookworm-slim AS tools
ARG GITLEAKS_VERSION=8.28.0
ARG OSV_SCANNER_VERSION=2.2.2
ARG OPENGREP_VERSION=1.10.2
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl tar \
 && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz" \
      | tar -xz -C /usr/local/bin gitleaks \
 && curl -fsSL -o /usr/local/bin/osv-scanner "https://github.com/google/osv-scanner/releases/download/v${OSV_SCANNER_VERSION}/osv-scanner_linux_amd64" \
 && curl -fsSL -o /usr/local/bin/opengrep "https://github.com/opengrep/opengrep/releases/download/v${OPENGREP_VERSION}/opengrep_manylinux_x86" \
 && chmod +x /usr/local/bin/gitleaks /usr/local/bin/osv-scanner /usr/local/bin/opengrep

FROM python:3.13-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv
COPY --from=tools /usr/local/bin/gitleaks /usr/local/bin/osv-scanner /usr/local/bin/opengrep /usr/local/bin/

# an unprivileged user: customer code is untrusted
RUN useradd --create-home --uid 10001 worker
WORKDIR /app
COPY worker/pyproject.toml worker/uv.lock worker/README.md ./
RUN uv sync --frozen --no-dev --no-install-project
COPY worker/src ./src
COPY worker/rules ./rules
RUN uv sync --frozen --no-dev && chown -R worker /app
USER worker
ENV PATH="/app/.venv/bin:$PATH" RG_WORKDIR=/tmp/rhino-gate PYTHONUNBUFFERED=1
CMD ["rhino-gate-worker", "run"]
