FROM node:24.22.3-bookworm-slim

ARG NODE_VERSION=26.15.1
ARG PNPM_VERSION=12.26.0
ARG PLAYWRIGHT_VERSION=1.64.1

RUN apt-get update -q \
  && apt-get install -y --no-install-recommends git procps libatomic1 ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && git config --global --add safe.directory '*'

RUN npm i --prefix /tools "node-linux-x64@${NODE_VERSION}" "pnpm@${PNPM_VERSION}" "playwright@${PLAYWRIGHT_VERSION}" --no-audit --no-fund

ENV PATH="/tools/node_modules/node-linux-x64/bin:/tools/node_modules/.bin:${PATH}" \
    CI=1 \
    OTEL_SDK_DISABLED=true \
    T3CODE_SERVER_BROWSER_SANDBOX=0 \
    PNPM_STORE_DIR=/pnpm-store

RUN /tools/node_modules/.bin/playwright install --with-deps chromium --only-shell \
  && rm -rf /var/lib/apt/lists/*
