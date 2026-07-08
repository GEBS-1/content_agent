# PREPROMO AI OS — Windows setup script (Phase 2)
# Run: powershell -ExecutionPolicy Bypass -File scripts/setup.ps1

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

Write-Host "`n=== PREPROMO AI OS Setup ===" -ForegroundColor Cyan

# --- 1. Check Node ---
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "ERROR: Node.js not found. Install Node 20+ from https://nodejs.org" -ForegroundColor Red
  exit 1
}
Write-Host "[OK] Node $(node --version)"

# --- 2. .env file ---
$envFile = Join-Path $Root ".env"
$envExample = Join-Path $Root ".env.example"
if (-not (Test-Path $envFile)) {
  Copy-Item $envExample $envFile
  Write-Host "[OK] Created .env from .env.example"
}

# Generate JWT secrets if still default
$envContent = Get-Content $envFile -Raw
if ($envContent -match "change-me-in-production") {
  function New-Secret { -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 48 | ForEach-Object { [char]$_ }) }
  $jwt1 = New-Secret
  $jwt2 = New-Secret
  $envContent = $envContent -replace "JWT_SECRET=.*", "JWT_SECRET=$jwt1"
  $envContent = $envContent -replace "JWT_REFRESH_SECRET=.*", "JWT_REFRESH_SECRET=$jwt2"
  Set-Content $envFile $envContent -NoNewline
  Write-Host "[OK] Generated random JWT secrets in .env"
}

# --- 3. RouterAI key ---
$lines = Get-Content $envFile
$routerLine = $lines | Where-Object { $_ -match "^ROUTERAI_API_KEY=" }
if ($routerLine -match "your-routerai-api-key") {
  Write-Host ""
  Write-Host "ROUTERAI_API_KEY is not set in .env" -ForegroundColor Yellow
  $key = Read-Host "Enter your RouterAI API key (or press Enter to skip for now)"
  if ($key) {
    ($lines | ForEach-Object { if ($_ -match "^ROUTERAI_API_KEY=") { "ROUTERAI_API_KEY=$key" } else { $_ } }) | Set-Content $envFile
    Write-Host "[OK] RouterAI key saved"
  } else {
    Write-Host "[SKIP] Pipeline AI steps will fail until you set ROUTERAI_API_KEY" -ForegroundColor Yellow
  }
}

# --- 4. PostgreSQL ---
Write-Host "`n--- PostgreSQL ---" -ForegroundColor Cyan
$pgService = Get-Service -Name "postgresql*" -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq "Running" } | Select-Object -First 1
if ($pgService) {
  Write-Host "[OK] PostgreSQL service running: $($pgService.Name)"
} else {
  Write-Host "[WARN] PostgreSQL service not detected. Use Docker or install PostgreSQL 17." -ForegroundColor Yellow
}

$psql = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
if ($psql) {
  Write-Host "Found psql: $($psql.FullName)"
  Write-Host "Create database (if not exists). You need postgres superuser password."
  $pgPass = Read-Host "PostgreSQL password for user 'postgres' (Enter to skip DB creation)"
  if ($pgPass) {
    $env:PGPASSWORD = $pgPass
    $sql = @"
CREATE USER prepromo WITH PASSWORD 'prepromo';
CREATE DATABASE prepromo_ai_os OWNER prepromo;
GRANT ALL PRIVILEGES ON DATABASE prepromo_ai_os TO prepromo;
"@
    $sql | & $psql.FullName -U postgres -h localhost -d postgres 2>&1 | ForEach-Object {
      if ($_ -match "already exists") { Write-Host "[OK] $_" -ForegroundColor DarkGray }
      elseif ($_ -match "ERROR") { Write-Host $_ -ForegroundColor Yellow }
      else { Write-Host $_ }
    }
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    Write-Host "[OK] Database setup attempted (user: prepromo, db: prepromo_ai_os)"
  }
} else {
  Write-Host "[INFO] psql not found. Use Docker: docker compose up -d" -ForegroundColor Yellow
}

# --- 5. Redis ---
Write-Host "`n--- Redis ---" -ForegroundColor Cyan
$redis6379 = netstat -ano | Select-String ":6379.*LISTENING"
if ($redis6379) {
  Write-Host "[OK] Port 6379 is listening (Redis)"
} else {
  Write-Host "[WARN] Redis not running on port 6379" -ForegroundColor Yellow
  Write-Host "  Options:"
  Write-Host "  1) winget install Redis.Redis  then start redis-server"
  Write-Host "  2) powershell -File scripts/start-redis.ps1  (Docker Redis only)"
  Write-Host "  3) docker compose -f docker-compose.redis.yml up -d"
  Write-Host "  3) Free cloud Redis: https://upstash.com  -> set REDIS_URL in .env"
}

# --- 6. pnpm install + prisma ---
Write-Host "`n--- Dependencies ---" -ForegroundColor Cyan
if (Get-Command pnpm -ErrorAction SilentlyContinue) {
  pnpm install
} else {
  npx pnpm@9.15.0 install
}
Write-Host "[OK] Dependencies installed"

Write-Host "Running prisma generate + db push..."
if (Get-Command pnpm -ErrorAction SilentlyContinue) {
  pnpm db:generate
  pnpm db:push
} else {
  npx pnpm db:generate
  npx pnpm db:push
}
Write-Host "[OK] Database schema pushed"

# --- 7. Done ---
Write-Host "`n=== Setup complete ===" -ForegroundColor Green
Write-Host @"

Start in 3 terminals:
  npx pnpm dev:api
  npx pnpm dev:worker
  npx pnpm dev:dashboard

Then verify:
  powershell -ExecutionPolicy Bypass -File scripts/verify-phase2.ps1

Dashboard: http://localhost:3000/login
API health: http://localhost:3001/api/v1/health

VK token: add later to .env as VK_ACCESS_TOKEN (Phase 3)
"@
