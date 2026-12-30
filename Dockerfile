# syntax bez externých frontendov, aby build nepotreboval nič navyše
FROM node:22-alpine AS deps
WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --omit=optional --no-audit --no-fund

# docker compose run --rm test
FROM node:22-alpine AS test
WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=optional --no-audit --no-fund
COPY --chown=node:node server ./server
COPY --chown=node:node public ./public
COPY --chown=node:node cards ./cards
COPY --chown=node:node test ./test
USER node
CMD ["sh", "-c", "node test/content.js && node test/simulate.js && node test/party.js && node test/security.js && node test/golf.js 120"]

FROM node:22-alpine AS prod
ENV NODE_ENV=production PORT=3000 STATE_FILE=/data/stav.bin
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node public ./public
COPY --chown=node:node cards ./cards
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
CMD ["node", "server/index.js"]
