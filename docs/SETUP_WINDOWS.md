# PREPROMO AI OS — Windows setup (Phase 2)

## Your machine

- **PostgreSQL 17** — already running on port `5432` (use it, do not start Postgres in Docker).
- **Redis** — needed on port `6379` (Docker or Redis for Windows).
- **Docker Desktop** — use only for Redis: `pnpm redis:start` or `pnpm docker:up`.

## One-time setup

### 1. Create database

In PowerShell (replace `YOUR_POSTGRES_PASSWORD`):

```powershell
cd d:\Python\Github\content-ferm
$env:PGPASSWORD = "YOUR_POSTGRES_PASSWORD"
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -h localhost -d postgres -f scripts/init-db.sql
```

Creates user `prepromo` / password `prepromo` and database `prepromo_ai_os` (matches `.env`).

### 2. Environment

```powershell
copy .env.example .env   # if missing
```

Edit `.env`:
- `ROUTERAI_API_KEY` — your key from routerai.ru
- JWT secrets — run `pnpm setup` to auto-generate

### 3. Redis

**Option A — Docker Desktop (recommended):**

1. Start **Docker Desktop** (wait until Engine is running).
2. Open a **new** PowerShell window.
3. Run:

```powershell
cd d:\Python\Github\content-ferm
pnpm redis:start
```

**Option B — Redis for Windows:**

```powershell
winget install Redis.Redis
redis-server
```

### 4. Install & database schema

```powershell
npx pnpm install
npx pnpm db:push
```

### 5. Run (3 terminals)

```powershell
npx pnpm dev:api
npx pnpm dev:worker
npx pnpm dev:dashboard
```

### 6. Verify

```powershell
npx pnpm verify
```

Open http://localhost:3000/login — register or login, then **Тренды** → **Запустить pipeline**.

## VK (Phase 3, later)

Add to `.env` when ready:

```
VK_ACCESS_TOKEN=...
VK_GROUP_ID=...
```

## Redis without Docker

**Option A — Upstash (recommended, free tier):**
1. Create database at https://upstash.com
2. Copy Redis URL to `.env` as `REDIS_URL=rediss://...`

**Option B — Redis for Windows:**
```powershell
winget install Redis.Redis
redis-server
```

## Phase 3 — VK

When ready, add to `.env`:
```
VK_ACCESS_TOKEN=your_group_token
VK_GROUP_ID=123456789
```

Group ID is numeric (without minus; API adds it automatically).

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `docker` not found | Start Docker Desktop, reopen terminal |
| Port 5432 conflict | Do not run full `docker compose up` (includes Postgres) |
| `DATABASE_URL` / auth failed | Run `scripts/init-db.sql` with postgres password |
| Pipeline does nothing | Start `dev:worker` + Redis on 6379 |
| AI errors | Set `ROUTERAI_API_KEY` in `.env` |
