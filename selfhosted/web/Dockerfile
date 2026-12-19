# Browser viewer page + HTTPS reverse proxy (Caddy)
# The page is static, so it is built once on the build platform and copied into every architecture.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /src/app
COPY app/package.json app/package-lock.json ./
RUN ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci
COPY app/ ./
COPY viewer-web/ ../viewer-web/
RUN npm run build:web

FROM caddy:2-alpine
LABEL org.opencontainers.image.source="https://github.com/RioNoir/peerview" \
      org.opencontainers.image.description="Peerview browser viewer page with automatic HTTPS (Caddy)" \
      org.opencontainers.image.licenses="MIT"
COPY selfhosted/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/viewer-web/dist /srv
