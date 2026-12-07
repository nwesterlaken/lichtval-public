# syntax=docker/dockerfile:1
# The web server of a self-hosted Lichtval (see compose.yaml): the site from
# the builder's /data/current, and the admin at /admin.
FROM nginx:alpine
COPY deploy/nginx.conf /etc/nginx/nginx.conf
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1/healthz >/dev/null || exit 1
