# Production image for the AI API Directory.
#
# Targets:
#   runner   - minimal Next.js standalone server (default image for the app service)
#   migrator - drizzle-kit + migrations, run once before the app starts
#
# Build the app image (SITE_URL is required and baked into static metadata):
#   docker build --target runner --build-arg SITE_URL=https://directory.example.com -t ai-api-directory .
#
# Repository CI builds and publishes both targets; see deploy/README.md.

ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-alpine AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1
# libc6-compat keeps the glibc-based Next.js binaries happy on Alpine.
RUN apk add --no-cache libc6-compat \
 && npm install --global pnpm@10.14.0 \
 && pnpm config set store-dir /pnpm/store
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ARG SITE_URL
RUN test -n "$SITE_URL" || (echo "SITE_URL build arg is required" >&2; exit 1)
ENV SITE_URL=$SITE_URL
RUN pnpm build
RUN node scripts/build-jobs.mjs

# One-shot migration image. Keeps drizzle-kit (a devDependency) and the
# checked-in migrations, so `pnpm db:migrate` runs exactly as documented.
FROM base AS migrator
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml drizzle.config.ts ./
COPY drizzle ./drizzle
CMD ["pnpm", "db:migrate"]

FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
# The standalone server.js serves public/ and .next/static from these copies.
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/jobs ./.next/jobs
# The standalone trace does not include dependencies of the separately compiled worker.
COPY --from=builder --chown=node:node /app/node_modules/.pnpm/postgres@3.4.9/node_modules/postgres ./node_modules/postgres
COPY --from=builder --chown=node:node /app/node_modules/.pnpm/drizzle-orm@0.45.2_@electric-sql+pglite@0.6.1_postgres@3.4.9/node_modules/drizzle-orm ./node_modules/drizzle-orm
COPY --from=builder --chown=node:node /app/node_modules/.pnpm/zod@4.4.3/node_modules/zod ./node_modules/zod
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/directory || exit 1
CMD ["node", "server.js"]
