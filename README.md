# PREPROMO AI OS

Production-ready AI media platform: trend discovery, content generation, VK publishing, analytics.

> **Windows / content-ferm:** Cloud Agent не пишет на `D:\`. Чтобы файлы и `.env` жили у тебя постоянно — см. [docs/LOCAL_WINDOWS_SETUP.md](docs/LOCAL_WINDOWS_SETUP.md) или запусти `scripts/sync-into-content-ferm.ps1` → путь `D:\Python\Github\content-ferm\content_agent`.

## Quick Start

### Prerequisites

- Node.js 20+
- pnpm 9+
- Docker Desktop

### Setup

```bash
# 1. Install dependencies
pnpm install

# 2. Copy environment file
cp .env.example .env
# Edit .env — set JWT secrets and ROUTERAI_API_KEY

# 3. Start Redis (NOT full docker compose — you already have PostgreSQL)
pnpm redis:start

# 4. Initialize database (see docs/SETUP_WINDOWS.md for init-db.sql)
pnpm db:generate
pnpm db:push

# 5. Start services (4 terminals)
pnpm dev:api
pnpm dev:worker
pnpm dev:bot
pnpm dev:dashboard
```

- API: `http://localhost:3001/api/v1`
- Dashboard: `http://localhost:3000` (login → drafts review, trends, pipeline)

### Verify

```bash
# Health check
curl http://localhost:3001/api/v1/health

# Register
curl -X POST http://localhost:3001/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@prepromo.ai","password":"password123","name":"Admin"}'
```

## Project Structure

```
apps/
  api/         REST API (auth, trends, drafts, pipeline)
  worker/      BullMQ worker (trend + content agents)
  dashboard/   Admin UI (draft review, pipeline triggers)
  landing/     Marketing site (Phase 2+)
packages/
  ai-core/     RouterAI client
  prompts/     Prompt templates
  queue/       BullMQ queue helpers
  database/    Prisma schema
  integrations/ VK API (Phase 3)
  shared/      Types, schemas, errors
agents/
  personality/ trend/ content/ media/ publisher/ analytics
docs/
  PRD.md
  ARCHITECTURE.md
  API_CONTRACTS.md
```

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm dev:api` | Start API server |
| `pnpm dev:worker` | Start BullMQ worker + daily scheduler |
| `pnpm dev:bot` | Start Telegram approval bot |
| `pnpm dev:dashboard` | Start Next.js dashboard |
| `pnpm build` | Build all packages |
| `pnpm test` | Run tests |
| `pnpm redis:start` | Start Redis only (Docker) |
| `pnpm setup` | Interactive Windows setup |
| `pnpm verify` | Check ports & API health |
| `pnpm db:push` | Push Prisma schema to DB |

## Phase Status

- [x] Phase 1: PRD, repo, Docker, auth, RouterAI
- [x] Phase 2: Trend + Content agents, BullMQ worker, dashboard review
- [x] Phase 3: Media + Publisher (VK), video render via RouterAI
- [x] Automation: daily cron (09:00 MSK), Telegram approve bot
- [ ] Phase 4: Analytics

## Documentation

- [PRD](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API Contracts](docs/API_CONTRACTS.md)
