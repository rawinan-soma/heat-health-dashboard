# syntax=docker/dockerfile:1
# One image for both services: `web` runs the adapter-node server (the default command), and
# `fetch` runs `node src/lib/server/fetch/main.ts` once and exits. Both migrate the database when
# they start. The image holds no data and no secret; Compose passes them in at run time.
FROM node:24-slim AS base
ENV COREPACK_HOME=/corepack
RUN corepack enable pnpm
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack install && pnpm install --prod --frozen-lockfile --ignore-scripts

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack install && pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm build

FROM node:24-slim
ENV NODE_ENV=production PORT=3000 DATABASE_PATH=/data/heat-health.db
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY package.json ./
COPY --from=deps /app/node_modules node_modules
COPY --from=build /app/build build
COPY drizzle drizzle
# The fetch entry runs as TypeScript through Node's type stripping, so it ships as source with the
# files it imports.
COPY src/lib/server/fetch/main.ts src/lib/server/fetch/
COPY src/lib/server/db/client.ts src/lib/server/db/schema.ts src/lib/server/db/
USER node
VOLUME /data
EXPOSE 3000
CMD ["node", "build"]
