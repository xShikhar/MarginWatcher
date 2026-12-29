FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV npm_config_audit=false npm_config_fund=false npm_config_fetch_retries=3 npm_config_fetch_timeout=180000 npm_config_maxsockets=8
COPY package*.json ./
FROM base AS deps
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev
FROM base AS build
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
RUN npm run build && npm test
FROM node:24-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4173 MW_STATE=/data
# Reclaim large, short-lived SQLite/PDF buffers after each collection pass.
# Keep the old generation and per-worker safety limits available for real bursts.
ENV MALLOC_ARENA_MAX=2 MALLOC_MMAP_THRESHOLD_=131072 MALLOC_TRIM_THRESHOLD_=131072 \
    NODE_OPTIONS="--max-semi-space-size=4"
RUN mkdir -p /data && chown node:node /data
COPY --from=build /app/model ./model
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/var ./var
COPY --from=build /app/research/MarginWatch.html ./research/MarginWatch.html
COPY --from=build /app/server/*.mjs ./server/
COPY --from=build /app/server/evidence42.json ./server/
COPY --from=build /app/server/transfer42.json ./server/
COPY --from=build /app/server/evidence43.json ./server/
COPY --from=build /app/server/evidence45.json ./server/
COPY --from=build /app/server/followup45.json ./server/
COPY --from=build /app/package.json ./
USER node
EXPOSE 4173
HEALTHCHECK --interval=20s --timeout=5s --start-period=10s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:'+process.env.PORT+'/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","server/main.mjs"]
