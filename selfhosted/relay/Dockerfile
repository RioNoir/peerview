FROM node:22-alpine
LABEL org.opencontainers.image.source="https://github.com/RioNoir/peerview" \
      org.opencontainers.image.description="Peerview signaling relay (minimal Nostr subset, stores nothing)" \
      org.opencontainers.image.licenses="MIT"
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server.mjs ./
USER node
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server.mjs"]
