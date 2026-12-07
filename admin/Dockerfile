# syntax=docker/dockerfile:1
# The admin: a small Node server. Build from the repository root:
#   docker build -f admin/Dockerfile .
# compose.yaml builds it with ADMIN_BASE=/admin, to live under the site's address.

FROM node:24-alpine AS deps
WORKDIR /app/admin
COPY admin/package.json admin/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm,id=npm-admin npm ci

FROM deps AS build
# Optional: the admin's public address, so Astro trusts the forwarded host.
ARG ADMIN_URL
# Optional: the path the admin lives under, e.g. /admin. Default: its own address.
ARG ADMIN_BASE=/
COPY admin/ ./
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
ARG ADMIN_BASE=/
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321 ADMIN_BASE=${ADMIN_BASE}
WORKDIR /app/admin
COPY --from=build /app/admin/dist ./dist
COPY --from=build /app/admin/node_modules ./node_modules
COPY admin/package.json ./
USER node
EXPOSE 4321
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:4321${ADMIN_BASE%/}/api/health" >/dev/null || exit 1
# Set at runtime, never in the image (see docs/setup.md):
#   GITHUB_TOKEN, GITHUB_REPO, and ADMIN_PASSWORD or SMTP_URL + EDITORS + ADMIN_URL
CMD ["node", "./dist/server/entry.mjs"]
