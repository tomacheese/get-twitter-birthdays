FROM ghcr.io/pnpm/pnpm:12.28.0-alpine AS pnpm

FROM node:26-alpine AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME/bin:$PATH"

COPY --from=pnpm /opt/pnpm /opt/pnpm
RUN ln -s /opt/pnpm/pnpm /usr/local/bin/pnpm

WORKDIR /app

COPY pnpm-lock.yaml package.json pnpm-workspace.yaml ./

RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch

FROM base AS builder

RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --offline

COPY tsconfig.json tsconfig.build.json ./
COPY src src

RUN pnpm run build

FROM base AS prod-deps

# `pnpm fetch` leaves a virtual store that includes devDependencies, and `install --prod` does not prune it.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  rm -rf node_modules && \
  pnpm install --frozen-lockfile --offline --prod

FROM node:26-alpine AS runner

# cycletls ships a glibc binary, which needs gcompat to run on Alpine
# hadolint ignore=DL3018
RUN apk update && \
  apk upgrade && \
  apk add --update --no-cache gcompat tzdata && \
  cp /usr/share/zoneinfo/Asia/Tokyo /etc/localtime && \
  echo "Asia/Tokyo" > /etc/timezone && \
  apk del tzdata

WORKDIR /app

RUN mkdir -p /app/data

COPY package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --chmod=755 entrypoint.sh ./

ENV NODE_ENV=production
ENV CONFIG_PATH="/data/config.json"
ENV BIRTHDAYS_OUTPUT_PATH="/data/birthdays.json"
ENV BIRTHDAYS_PROGRESS_PATH="/data/birthdays-progress.json"
ENV COOKIE_CACHE_PATH="/data/twitter-cookies.json"
ENV RESPONSES_DIR="/data/responses"

ENTRYPOINT [ "/app/entrypoint.sh" ]
