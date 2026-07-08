# PREPROMO AI OS — Architecture

**Version:** 1.0  
**Last updated:** 2026-07-05

---

## 1. System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                         Client Layer                            │
│   Landing (Next.js)  │  Dashboard (Next.js)  │  VK (external)  │
└──────────────┬──────────────────┬───────────────────────────────┘
               │                  │
               ▼                  ▼
┌─────────────────────────────────────────────────────────────────┐
│                      API Gateway (Fastify)                      │
│         Auth  │  AI Proxy  │  Agent Triggers  │  Webhooks      │
└──────────────┬──────────────────┬───────────────────────────────┘
               │                  │
     ┌─────────┴────────┐    ┌─────┴──────┐
     ▼                  ▼    ▼            ▼
┌─────────┐      ┌──────────┐  ┌───────┐  ┌────────────┐
│PostgreSQL│      │  Redis   │  │BullMQ │  │ RouterAI   │
│ (Prisma) │      │ (cache)  │  │queues │  │ VK API     │
└─────────┘      └──────────┘  └───┬───┘  └────────────┘
                                   │
                    ┌──────────────┼──────────────┐
                    ▼              ▼              ▼
              Trend Agent   Content Agent   Media Agent
                    │              │              │
                    └──────────────┼──────────────┘
                                   ▼
                          Publisher Agent
                                   │
                                   ▼
                          Analytics Agent
```

---

## 2. Clean Architecture (API App)

```
apps/api/src/
├── domain/           # Entities, value objects, repository interfaces
│   ├── entities/
│   └── repositories/
├── application/      # Use cases (business logic)
│   └── use-cases/
├── infrastructure/   # External implementations
│   ├── database/
│   ├── auth/
│   └── config/
└── presentation/     # HTTP routes, middleware, DTOs
    ├── routes/
    └── middleware/
```

**Dependency rule:** presentation → application → domain ← infrastructure

Infrastructure implements domain interfaces; application orchestrates use cases.

---

## 3. Monorepo Structure

```
prepromo-ai-os/
├── apps/
│   ├── api/              @prepromo/api
│   ├── dashboard/        @prepromo/dashboard
│   └── landing/          @prepromo/landing
├── packages/
│   ├── ai-core/          @prepromo/ai-core
│   ├── prompts/          @prepromo/prompts
│   ├── database/         @prepromo/database
│   ├── integrations/     @prepromo/integrations
│   └── shared/           @prepromo/shared
├── agents/
│   ├── personality/      @prepromo/agent-personality
│   ├── trend/            @prepromo/agent-trend
│   ├── content/          @prepromo/agent-content
│   ├── media/            @prepromo/agent-media
│   ├── publisher/        @prepromo/agent-publisher
│   └── analytics/        @prepromo/agent-analytics
├── docs/
├── docker-compose.yml
├── turbo.json
├── pnpm-workspace.yaml
└── package.json
```

---

## 4. Agent Pipeline (Future Phases)

```
Daily Cron (BullMQ)
       │
       ▼
┌──────────────┐
│ Trend Agent  │  Discover & score AI trends
└──────┬───────┘
       ▼
┌──────────────┐
│Content Agent │  Generate editorial post draft
└──────┬───────┘
       ▼
┌──────────────┐
│ Media Agent  │  Generate prompts + assets (2-3 videos)
└──────┬───────┘
       ▼
┌──────────────┐     ┌──────────────┐
│  Dashboard   │────▶│Publisher Agent│──▶ VK
│  (review)    │     └──────────────┘
└──────────────┘
       │
       ▼
┌──────────────┐
│Analytics Agent│  Collect VK metrics
└──────────────┘
```

Each agent is a standalone package with:
- `src/agent.ts` — main entry
- `src/prompts.ts` — uses `@prepromo/prompts`
- `src/queue.ts` — BullMQ worker registration

---

## 5. Authentication Flow

```
Client                    API                     Database
  │                        │                          │
  │── POST /auth/login ───▶│                          │
  │                        │── verify password ──────▶│
  │                        │◀─ user record ───────────│
  │                        │── store refresh token ──▶│
  │◀─ {access, refresh} ───│                          │
  │                        │                          │
  │── GET /auth/me ───────▶│ (Bearer access token)    │
  │◀─ user profile ────────│                          │
  │                        │                          │
  │── POST /auth/refresh ─▶│                          │
  │                        │── validate + rotate ────▶│
  │◀─ {access, refresh} ───│                          │
```

---

## 6. RouterAI Integration

`@prepromo/ai-core` wraps the OpenAI-compatible RouterAI API:

- Base URL: `https://api.routerai.ru/v1`
- Endpoint: `POST /chat/completions`
- Auth: `Authorization: Bearer ROUTERAI_API_KEY`
- Retries: 3 attempts with exponential backoff
- Timeout: 60s default

The API app exposes `POST /api/v1/ai/chat` as an authenticated proxy — the RouterAI key never leaves the server.

---

## 7. Database Schema (Phase 1)

See `packages/database/prisma/schema.prisma`.

Key design decisions:
- UUID primary keys
- `UserRole` enum: ADMIN, EDITOR, VIEWER
- Refresh tokens stored hashed in DB for revocation
- Timestamps on all entities

---

## 8. Docker Services (Dev)

| Service | Image | Port |
|---------|-------|------|
| postgres | postgres:16-alpine | 5432 |
| redis | redis:7-alpine | 6379 |
| api | built from apps/api | 3001 |
| dashboard | built from apps/dashboard | 3000 |

Phase 1 runs postgres + redis via compose; apps run locally with `pnpm dev`.

---

## 9. Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `REDIS_URL` | Yes | Redis connection string |
| `JWT_SECRET` | Yes | Access token signing secret |
| `JWT_REFRESH_SECRET` | Yes | Refresh token signing secret |
| `ROUTERAI_API_KEY` | Yes | RouterAI API key |
| `ROUTERAI_BASE_URL` | No | Default: `https://api.routerai.ru/v1` |
| `API_PORT` | No | Default: 3001 |
| `CORS_ORIGIN` | No | Default: `http://localhost:3000` |

---

## 10. Testing Strategy

| Layer | Tool | Scope |
|-------|------|-------|
| Use cases | Vitest | Unit tests with mocked repos |
| API routes | Vitest + supertest | Integration tests |
| Packages | Vitest | Pure function tests |
| E2E | Playwright (Phase 2+) | Dashboard flows |

Run: `pnpm test` (turbo orchestrates all packages).
