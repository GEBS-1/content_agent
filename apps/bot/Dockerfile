# Dockerfile for @prepromo/bot (Telegram agent)
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/bot ./apps/bot
COPY agents ./agents
RUN pnpm install --frozen-lockfile

FROM deps AS build
RUN pnpm --filter @prepromo/shared build \
 && pnpm --filter @prepromo/ai-core build \
 && pnpm --filter @prepromo/database generate \
 && pnpm --filter @prepromo/database build \
 && pnpm --filter @prepromo/telegram build \
 && pnpm --filter @prepromo/queue build \
 && pnpm --filter @prepromo/bot build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY --from=build /app /app
WORKDIR /app/apps/bot
RUN mkdir -p data/memories
VOLUME ["/app/apps/bot/data"]
CMD ["node", "dist/bot.js"]
