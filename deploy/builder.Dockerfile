# syntax=docker/dockerfile:1
# The builder of a self-hosted Lichtval (see compose.yaml and deploy/builder.mjs).
# Build from the repository root: docker build -f deploy/builder.Dockerfile .
FROM node:24-alpine
RUN apk add --no-cache git

# The site's packages, so the first build needs no download. When the
# repository's package-lock.json changes later, the builder installs anew.
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm,id=npm npm ci --no-audit --no-fund
COPY deploy/builder.mjs ./

# Builds, the copy of the repository and the photo cache live in /data,
# shared with the web server.
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
ENV DATA_DIR=/data PRESET_MODULES=/app PORT=8090
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- http://127.0.0.1:8090/health >/dev/null || exit 1
CMD ["node", "/app/builder.mjs"]
