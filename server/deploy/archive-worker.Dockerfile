FROM python:3.13-slim-bookworm AS tools
ARG TARGETARCH
COPY server/deploy/archive-tools.py /build/tools.py
RUN python /build/tools.py "$TARGETARCH" /out

FROM aquasec/trivy:0.69.3 AS trivy
FROM node:24.11.1-bookworm-slim
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends clamav \
    && rm -rf /var/lib/apt/lists/* \
    && corepack enable && corepack prepare pnpm@10.10.0 --activate
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY server/api/package.json server/api/package.json
RUN pnpm install --frozen-lockfile --filter @diplom/scan-api... --ignore-scripts
COPY --from=trivy /usr/local/bin/trivy /usr/local/bin/trivy
COPY --from=tools /out/ /usr/local/bin/
COPY server/api/src/archive server/api/src/archive
COPY server/api/src/image-config server/api/src/image-config
COPY server/api/tsconfig.json server/api/tsconfig.json
WORKDIR /app/server/api
ENV ARCHIVE_CLAMAV_BIN=/usr/bin/clamscan
USER 65532:65532
CMD ["node", "--import", "tsx", "src/archive/worker.main.ts"]
