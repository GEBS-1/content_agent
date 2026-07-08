# PREPROMO AI OS — Product Requirements Document

**Version:** 1.0  
**Status:** Phase 2  
**Last updated:** 2026-07-05

---

## 1. Executive Summary

PREPROMO AI OS is an automated AI media platform that discovers trends, generates editorial content and short-form videos, publishes to VK, tracks performance, and promotes PREPROMO AI services.

The system is built as a TypeScript monorepo with agent-based pipelines orchestrated via BullMQ job queues.

---

## 2. Goals & Success Metrics

| Goal | Metric |
|------|--------|
| Automated daily publishing | ≥1 editorial post + 2–3 videos/day |
| Trend relevance | ≥80% of posts tied to active AI trends |
| VK reach growth | +20% monthly engagement (Phase 3+) |
| Platform reliability | 99.5% uptime for publishing pipeline |
| Time to publish | <30 min from trend detection to draft |

---

## 3. Target Users

| Persona | Need |
|---------|------|
| **Content manager** | Review drafts, approve/reject, schedule posts |
| **Marketing lead** | Analytics dashboard, campaign performance |
| **System operator** | Monitor agents, queues, API health |
| **End audience (VK)** | Educational AI content + product demos |

---

## 4. Core Features

### 4.1 Phase 1 (Current) — Foundation

- Monorepo scaffold with apps, packages, agents
- Docker dev environment (PostgreSQL, Redis)
- User authentication (register, login, JWT refresh)
- RouterAI integration (chat completions proxy)
- Health checks and structured logging
- Prisma data layer with User model

### 4.2 Phase 2 — Trend & Content Agents

- Trend Agent: scrape/monitor AI news sources, score relevance
- Content Agent: generate editorial posts from trends
- Personality Agent: consistent brand voice across content
- Draft review workflow in dashboard

### 4.3 Phase 3 — Media & Publishing

- Media Agent: image/video prompt generation + asset creation
- Publisher Agent: VK API integration, scheduling
- BullMQ job orchestration for daily content pipeline

### 4.4 Phase 4 — Analytics & Optimization

- Analytics Agent: VK post metrics ingestion
- Dashboard charts and performance reports
- A/B testing for post formats (future)

---

## 5. Content Strategy

| Type | Frequency | Purpose |
|------|-----------|---------|
| Editorial AI post | 1/day | Educate audience on AI trends & tools |
| AI demo video | 2–3/day | Showcase PREPROMO AI product capabilities |

**Editorial tone:** Educational, practical, non-hype.  
**Video tone:** Short demos, before/after, tool walkthroughs.

---

## 6. Technical Requirements

### Stack

- **Frontend:** Next.js 14 (App Router), TypeScript
- **API:** Fastify, TypeScript, Clean Architecture
- **Database:** PostgreSQL 16, Prisma ORM
- **Cache/Queue:** Redis 7, BullMQ
- **AI:** RouterAI (OpenAI-compatible API)
- **Social:** VK API
- **Infra:** Docker Compose (dev), Docker (prod)

### Non-Functional Requirements

- Strict TypeScript (`strict: true`)
- SOLID principles, Clean Architecture layers
- All secrets via environment variables
- API rate limiting on public endpoints
- Structured JSON logging
- Unit tests for use-cases; integration tests for API routes

---

## 7. Module Map

```
apps/
  api/         — REST API (auth, AI proxy, future agent triggers)
  dashboard/   — Admin UI for content review & analytics
  landing/     — Public marketing site

packages/
  ai-core/         — RouterAI client, prompt utilities
  prompts/         — Prompt templates per agent
  database/        — Prisma schema & client
  integrations/    — VK API, external services
  shared/          — Types, errors, validation schemas

agents/
  personality/     — Brand voice configuration
  trend/           — Trend discovery pipeline
  content/         — Post generation pipeline
  media/           — Image/video generation pipeline
  publisher/       — VK publishing pipeline
  analytics/       — Metrics collection pipeline
```

---

## 8. Data Model (Phase 1)

| Entity | Key fields |
|--------|------------|
| User | id, email, passwordHash, name, role, createdAt |
| RefreshToken | id, token, userId, expiresAt |
| ApiKey | id, userId, keyHash, name (future) |

Full schema in `packages/database/prisma/schema.prisma`.

---

## 9. API Surface (Phase 1)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/auth/register` | Create account |
| POST | `/api/v1/auth/login` | Get access + refresh tokens |
| POST | `/api/v1/auth/refresh` | Rotate tokens |
| GET | `/api/v1/auth/me` | Current user profile |
| POST | `/api/v1/ai/chat` | RouterAI chat completion |
| GET | `/api/v1/health` | Service health check |

Full contracts in `docs/API_CONTRACTS.md`.

---

## 10. Security

- Passwords hashed with bcrypt (cost factor 12)
- JWT access tokens: 15 min TTL
- Refresh tokens: 7 days, stored in DB, rotatable
- CORS restricted to configured origins
- RouterAI API key never exposed to client
- Role-based access: `admin`, `editor`, `viewer` (Phase 2+)

---

## 11. Out of Scope (Phase 1)

- VK publishing
- Agent pipelines
- Dashboard UI (beyond health stub)
- Landing page content
- Production deployment (K8s, CI/CD)
- Payment/billing

---

## 12. Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| RouterAI API downtime | Retry with exponential backoff; queue jobs |
| VK API rate limits | BullMQ throttling, publish queue |
| Content quality | Human review step before publish |
| Token leakage | HttpOnly cookies option (Phase 2); short TTL |

---

## 13. Milestones

| Phase | Deliverable | Status |
|-------|-------------|--------|
| 1 | PRD, repo, Docker, auth, RouterAI | Done |
| 2 | Trend + Content agents, dashboard review | Done |
| 3 | Media + Publisher | Planned |
| 4 | Analytics dashboard | Planned |
