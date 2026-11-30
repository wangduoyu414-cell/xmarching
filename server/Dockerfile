FROM node:24.22.1-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@11.25.0
WORKDIR /app/server
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=xmarching-pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store --network-concurrency 8 --fetch-timeout 300000
COPY . .
# Runtime keeps migration/seed tools, but not compiler, tests or portable media binaries.
RUN pnpm build && CI=true pnpm prune --prod

FROM node:24.22.1-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates fontconfig fonts-noto-cjk ffmpeg && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@11.25.0
WORKDIR /app/server
COPY --from=build --chown=node:node /app/server ./
# Dependencies are immutable in this image; pnpm must not reinstall after pruning.
RUN printf '\nverifyDepsBeforeRun: false\n' >> pnpm-workspace.yaml
USER node
EXPOSE 3000
CMD ["node", "dist/src/main.js"]
