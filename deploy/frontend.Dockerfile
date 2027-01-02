FROM node:24.22.1-bookworm-slim AS dependencies
RUN npm install -g pnpm@11.25.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY apps/admin/package.json apps/admin/package.json
COPY apps/learn/package.json apps/learn/package.json
COPY packages/api-types/package.json packages/api-types/package.json
COPY packages/community-ui/package.json packages/community-ui/package.json
COPY packages/image-editor/package.json packages/image-editor/package.json
COPY packages/timeline/package.json packages/timeline/package.json
RUN --mount=type=cache,id=xmarching-ui-pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store --network-concurrency 4 --fetch-timeout 300000
COPY tsconfig.base.json ./
COPY apps/web apps/web
COPY apps/admin apps/admin
COPY apps/learn apps/learn
COPY packages/api-types packages/api-types
COPY packages/community-ui packages/community-ui
COPY packages/image-editor packages/image-editor
COPY packages/timeline packages/timeline

FROM dependencies AS web-build
ARG LEARN_ORIGIN=http://learn:3081
ENV LEARN_ORIGIN=$LEARN_ORIGIN
ARG API_ORIGIN=http://server:3000
ARG SITE_ORIGIN
ARG SITE_NOINDEX=false
ARG NEXT_PUBLIC_CAPTCHA_PROVIDER
ENV NEXT_TELEMETRY_DISABLED=1 \
    API_ORIGIN=$API_ORIGIN \
    SITE_ORIGIN=$SITE_ORIGIN \
    SITE_NOINDEX=$SITE_NOINDEX \
    NEXT_PUBLIC_CAPTCHA_PROVIDER=$NEXT_PUBLIC_CAPTCHA_PROVIDER
RUN test -n "$SITE_ORIGIN" && (pnpm --filter @xmarching/web build || pnpm --filter @xmarching/web build)

FROM node:24.22.1-bookworm-slim AS web
ARG SOURCE_REVISION
LABEL org.opencontainers.image.revision=$SOURCE_REVISION
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3001 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=web-build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=web-build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=web-build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3001
CMD ["node", "apps/web/server.js"]

FROM dependencies AS learn-build
ARG API_ORIGIN=http://server:3000
ARG SITE_ORIGIN
ARG NEXT_PUBLIC_AGENT_WORKSPACE=false
ENV NEXT_TELEMETRY_DISABLED=1 API_ORIGIN=$API_ORIGIN SITE_ORIGIN=$SITE_ORIGIN NEXT_PUBLIC_AGENT_WORKSPACE=$NEXT_PUBLIC_AGENT_WORKSPACE
RUN test -n "$SITE_ORIGIN" && (pnpm --filter @xmarching/learn build || pnpm --filter @xmarching/learn build)

FROM node:24.22.1-bookworm-slim AS learn
ARG SOURCE_REVISION
LABEL org.opencontainers.image.revision=$SOURCE_REVISION
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3081 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=learn-build --chown=node:node /app/apps/learn/.next/standalone ./
COPY --from=learn-build --chown=node:node /app/apps/learn/.next/static ./apps/learn/.next/static
COPY --from=learn-build --chown=node:node /app/apps/learn/public ./apps/learn/public
USER node
EXPOSE 3081
CMD ["node", "apps/learn/server.js"]

FROM dependencies AS admin-build
COPY contracts/openapi.json contracts/openapi.json
ARG VITE_WEB_ORIGIN
ARG VITE_CAPTCHA_PROVIDER
ARG VITE_AGENT_WORKSPACE=false
ENV VITE_WEB_ORIGIN=$VITE_WEB_ORIGIN VITE_CAPTCHA_PROVIDER=$VITE_CAPTCHA_PROVIDER VITE_AGENT_WORKSPACE=$VITE_AGENT_WORKSPACE
RUN test -n "$VITE_WEB_ORIGIN" && pnpm --filter @xmarching/admin build

FROM nginx@sha256:0e52bd054126cdc040b1276c0af347aeb02a41b9cfe305d6094767ac30e97949 AS admin
ARG SOURCE_REVISION
LABEL org.opencontainers.image.revision=$SOURCE_REVISION
COPY deploy/nginx/admin.conf /etc/nginx/nginx.conf
COPY --from=admin-build /app/apps/admin/dist /usr/share/nginx/html
USER nginx
EXPOSE 3002
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]
