FROM node:24.22.1-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@11.25.0
WORKDIR /app/server
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=xmarching-pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store --network-concurrency 8 --fetch-timeout 300000
COPY . .
# Portable media tools are for local tests; runtime uses Debian ffmpeg/ffprobe.
RUN pnpm build && rm -rf node_modules/.pnpm/ffmpeg-static@* node_modules/.pnpm/ffprobe-static@*

FROM node:24.22.1-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates fontconfig fonts-noto-cjk ffmpeg && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@11.25.0
WORKDIR /app/server
COPY --from=build --chown=node:node /app/server ./
USER node
EXPOSE 3000
CMD ["node", "dist/src/main.js"]
