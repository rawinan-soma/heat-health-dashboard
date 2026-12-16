# syntax=docker/dockerfile:1
# Two images. The default, the last stage, serves every service of compose.yaml but one: `web` runs
# the adapter-node server (the default command), `fetch` runs `node src/lib/server/fetch/fetch-tmd.ts`
# once and exits, and `backup` runs the sqlite3 shell of ops/backup.sh and ops/restore.sh. web and
# fetch migrate the database when they start. The `dashboard-image` stage is the job of that name
# (ADR 0005), built with `--target dashboard-image`, so the app image carries no Chromium. Neither
# image holds data or a secret; Compose passes them in at run time.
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

# Chromium from the @playwright/test version pnpm-lock.yaml pins, the one the e2e tests run, with
# the system libraries it needs. The job imports only that package and Node, so nothing else is
# installed. /images is the image volume's mount point; owning it here gives a new volume the node
# user's ownership.
FROM node:24-slim AS dashboard-image
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
WORKDIR /app
COPY pnpm-lock.yaml ./
RUN version=$(sed -n "/^      '@playwright\/test':$/{n;n;s/^ *version: //p;q}" pnpm-lock.yaml) \
	&& test -n "$version" \
	&& echo '{"type":"module","private":true}' >package.json \
	&& npm install --no-audit --no-fund "@playwright/test@$version" \
	&& npx playwright install --with-deps --only-shell chromium \
	&& rm -rf pnpm-lock.yaml /root/.npm /var/lib/apt/lists/* \
	&& mkdir /images && chown node:node /images
# The job's source and all of src/lib, so any file of src/lib the job comes to import is there
# without a change here. An npm package other than @playwright/test is not: CI's image job runs the
# job against web and fails on a missing one.
COPY src/lib src/lib
COPY src/jobs src/jobs
USER node
CMD ["node", "src/jobs/dashboard-image.ts"]

FROM node:24-slim
ENV NODE_ENV=production PORT=3000 DATABASE_PATH=/data/heat-health.db
WORKDIR /app
# sqlite3 makes the nightly backup with its online .backup command, which copies a consistent
# database while web reads and fetch writes. /backups and /images are the backup and image volumes'
# mount points; owning them here gives a new volume the node user's ownership, whichever container
# mounts it first.
RUN apt-get update \
	&& apt-get install -y --no-install-recommends sqlite3 \
	&& rm -rf /var/lib/apt/lists/* \
	&& mkdir /data /backups /images && chown node:node /data /backups /images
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
