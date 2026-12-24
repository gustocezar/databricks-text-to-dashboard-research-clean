# syntax=docker/dockerfile:1

# Destinos:
#   producao (padrão)  app compilado; exige SESSION_SECRET e HTTPS na frente
#   local              demonstração com dados sintéticos ou OAuth local, sem HTTPS

FROM node:22-bookworm-slim AS dependencias
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM dependencias AS compilacao
COPY . .
RUN npm run build

FROM compilacao AS local
# O Vite grava cache dentro de node_modules; o restante continua somente leitura.
RUN mkdir -p node_modules/.vite node_modules/.vite-temp \
  && chown node:node node_modules/.vite node_modules/.vite-temp
USER node
EXPOSE 7100
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 7100}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--import", "tsx", "server/index.ts"]

FROM node:22-bookworm-slim AS producao
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY tsconfig*.json ./
COPY server ./server
COPY shared ./shared
COPY --from=compilacao /app/dist ./dist
COPY --from=compilacao /app/offline-runtime ./offline-runtime
USER node
EXPOSE 7100
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 7100}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--import", "tsx", "server/index.ts"]
