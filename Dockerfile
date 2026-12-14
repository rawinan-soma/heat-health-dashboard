# syntax=docker/dockerfile:1
# One image for every service of compose.yaml: `web` runs the adapter-node server (the default
# command), `fetch` runs `node src/lib/server/fetch/main.ts` once and exits, and `backup` runs the
# sqlite3 shell of ops/backup.sh and ops/restore.sh. web and fetch migrate the database when they
# start. The image holds no data and no secret; Compose passes them in at run time.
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
# sqlite3 makes the nightly backup with its online .backup command, which copies a consistent
# database while web reads and fetch writes. /backups is the backup volume's mount point; owning it
# here gives a new volume the node user's ownership.
RUN apt-get update \
	&& apt-get install -y --no-install-recommends sqlite3 \
	&& rm -rf /var/lib/apt/lists/* \
	&& mkdir /data /backups && chown node:node /data /backups
COPY package.json ./
COPY --from=deps /app/node_modules node_modules
COPY --from=build /app/build build
COPY drizzle drizzle
# The fetch entry runs as TypeScript through Node's type stripping, so it ships as source. It may
# import anything under src/lib; .dockerignore keeps the tests out.
COPY src/lib src/lib
USER node
VOLUME /data
EXPOSE 3000
CMD ["node", "build"]
