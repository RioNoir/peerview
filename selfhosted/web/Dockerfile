# Pagina per gli spettatori da browser + reverse proxy HTTPS (Caddy)
FROM node:22-alpine AS build
WORKDIR /src/app
COPY app/package.json app/package-lock.json ./
RUN ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci
COPY app/ ./
COPY viewer-web/ ../viewer-web/
RUN npm run build:web

FROM caddy:2-alpine
COPY selfhosted/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/viewer-web/dist /srv
