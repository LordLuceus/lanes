# syntax=docker/dockerfile:1
# Production image for Toralane. Three stages keep the final image small:
# build (all dependencies, compiles the app), prod-deps (runtime dependencies
# only) and runtime (what actually ships).

FROM node:24-slim AS base
# pnpm comes from the packageManager field in package.json, via corepack.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable pnpm
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

FROM base AS build
RUN pnpm install --frozen-lockfile
COPY . .
# Builds the server and client (dist/server, dist/client) and bundles the
# maintenance scripts (dist/scripts).
RUN pnpm build

FROM base AS prod-deps
RUN pnpm install --frozen-lockfile --prod --ignore-scripts

FROM node:24-slim AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# Never run as root.
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/login').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
# Bring the database schema up to date, then serve. A failed migration stops
# the container instead of serving on an old schema.
CMD ["sh", "-c", "node dist/scripts/migrate.mjs && exec node dist/server/node.js"]
