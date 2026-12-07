# syntax=docker/dockerfile:1
# The public site: built with Eleventy, served by nginx.
# Stage 1: Build
FROM node:24-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm,id=npm npm ci

COPY . .
# Processed images are named by content hash, so reusing them across builds
# is always safe: a changed photo gets a new filename.
RUN --mount=type=cache,target=/tmp/img-cache,id=eleventy-img-v2 \
    mkdir -p _site/img && \
    cp -r /tmp/img-cache/. _site/img/ 2>/dev/null ; \
    npm run build && \
    cp -r _site/img/. /tmp/img-cache/ && \
    node scripts/prune-images.mjs && \
    npm run check

# Stage 2: Serve
FROM nginx:alpine

COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/_site /usr/share/nginx/html

EXPOSE 80
