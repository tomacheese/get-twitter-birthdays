FROM ghcr.io/pnpm/pnpm:12.24.0-alpine AS pnpm

FROM node:26-alpine AS runner

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME/bin:$PATH"

# hadolint ignore=DL3018
RUN apk update && \
  apk upgrade && \
  apk add --update --no-cache tzdata && \
  cp /usr/share/zoneinfo/Asia/Tokyo /etc/localtime && \
  echo "Asia/Tokyo" > /etc/timezone && \
  apk del tzdata

COPY --from=pnpm /opt/pnpm /opt/pnpm
RUN ln -s /opt/pnpm/pnpm /usr/local/bin/pnpm

WORKDIR /app

COPY pnpm-lock.yaml package.json pnpm-workspace.yaml ./

RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch

COPY tsconfig.json ./
COPY src src

RUN mkdir -p /app/data

RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --offline

ENV NODE_ENV=production
ENV CONFIG_PATH="/data/config.json"
ENV BIRTHDAYS_OUTPUT_PATH="/data/birthdays.json"
ENV BIRTHDAYS_PROGRESS_PATH="/data/birthdays-progress.json"
ENV COOKIE_CACHE_PATH="/data/twitter-cookies.json"
ENV RESPONSES_DIR="/data/responses"

ENTRYPOINT [ "pnpm", "start" ]
