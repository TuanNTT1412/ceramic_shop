FROM node:22-bookworm-slim AS base
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*

FROM base AS build
ARG APP_DIR
WORKDIR /app/${APP_DIR}
COPY ${APP_DIR}/ ./
RUN npm ci

FROM base AS runtime
ARG APP_DIR
WORKDIR /app/${APP_DIR}
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/ /app/
COPY --chown=node:node infra/projection-publisher.js infra/inventory-queue.js /app/infra/
COPY --chown=node:node docker/verify-fixture-db.cjs /app/docker/
USER node
# npm ci generated the client in the Linux build stage.
RUN if [ -f prisma/schema.prisma ]; then \
      node -e 'if (require("@prisma/client").Prisma.prismaVersion.client !== "5.22.0") process.exit(1)' \
      && ldd node_modules/.prisma/client/libquery_engine-*.so.node > /tmp/prisma-libs \
      && ! grep -q 'not found' /tmp/prisma-libs; \
    fi
CMD ["npm", "start"]
