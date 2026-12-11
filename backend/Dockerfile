# DevEngine backend image: one image, two commands (API and worker), plus a migrate target.
# Build from the repository root:   docker build -f backend/Dockerfile -t devengine-backend .
#   API:      docker run devengine-backend                       (node dist/main.js)
#   worker:   docker run devengine-backend node --enable-source-maps dist/worker.js
#   migrate:  docker build -f backend/Dockerfile --target migrate -t devengine-migrate .

ARG NODE_IMAGE=node:26-alpine

# ---- dependencies (backend + shared packages only, not the web app) -----------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/contracts/package.json packages/contracts/
COPY backend/package.json backend/
COPY backend/prisma.config.ts backend/
COPY backend/prisma backend/prisma
RUN npm ci --workspace @devengine/backend --ignore-scripts \
 && npm run db:generate --workspace @devengine/backend

# ---- build ------------------------------------------------------------------------------
FROM deps AS build
COPY packages/core/src packages/core/src
COPY packages/contracts/src packages/contracts/src
COPY backend/.swcrc backend/
COPY backend/src backend/src
RUN npm run build --workspace @devengine/backend

# ---- migrate (one-off container, runs as devengine_owner) --------------------------------
FROM deps AS migrate
WORKDIR /app/backend
CMD ["npx", "prisma", "migrate", "deploy"]

# ---- runtime ----------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/contracts/package.json packages/contracts/
COPY backend/package.json backend/
RUN npm ci --workspace @devengine/backend --omit=dev --ignore-scripts && npm cache clean --force
COPY packages/core/src packages/core/src
COPY packages/contracts/src packages/contracts/src
COPY --from=build /app/backend/dist backend/dist
WORKDIR /app/backend
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT:-3000}/api/v1/health/live || exit 1
CMD ["node", "--enable-source-maps", "dist/main.js"]
