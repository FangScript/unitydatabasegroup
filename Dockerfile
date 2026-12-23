# syntax=docker/dockerfile:1

FROM node:22-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS builder
COPY . .
RUN NODE_ENV=production npm run build \
  && npx esbuild src/server/email/worker.ts --bundle --platform=node --format=esm --packages=external --outfile=.output/email-worker.mjs \
  && npx esbuild scripts/seed-db.ts --bundle --platform=node --format=esm --packages=external --outfile=.output/seed-prod.mjs

FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM base AS runner
RUN apk upgrade --no-cache \
  && apk add --no-cache dumb-init curl \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* \
  && addgroup -S -g 1001 unity \
  && adduser -S -u 1001 -G unity unity

ENV NODE_ENV=production \
    PORT=8080 \
    NITRO_PORT=8080 \
    UPLOAD_DIR=/var/lib/unity/uploads \
    RESUME_DIR=/var/lib/unity/private/resumes \
    EMAIL_ATTACHMENT_DIR=/var/lib/unity/private/email-attachments

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/.output ./.output
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/drizzle.config.ts ./drizzle.config.ts
COPY --from=builder /app/scripts/migrate-prod.mjs ./scripts/migrate-prod.mjs
COPY --from=builder /app/src/db/migrations ./src/db/migrations

RUN mkdir -p /var/lib/unity/private/contracts /var/lib/unity/uploads /var/lib/unity/private/resumes /var/lib/unity/private/email-attachments /app/.data \
  && chown -R unity:unity /app /var/lib/unity

USER unity
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8080/api/health/live || exit 1

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", ".output/server/index.mjs"]
