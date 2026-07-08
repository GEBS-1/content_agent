# Verify Phase 2 infrastructure and API
# Run: powershell -ExecutionPolicy Bypass -File scripts/verify-phase2.ps1

$ErrorActionPreference = "Continue"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

Write-Host ""
Write-Host "=== Phase 2 Verification ===" -ForegroundColor Cyan

$ok = $true

# PostgreSQL port
if (netstat -ano | Select-String ":5432.*LISTENING") {
  Write-Host "[OK] PostgreSQL port 5432" -ForegroundColor Green
} else {
  Write-Host "[FAIL] PostgreSQL not listening on 5432" -ForegroundColor Red
  $ok = $false
}

# Redis port
if (netstat -ano | Select-String ":6379.*LISTENING") {
  Write-Host "[OK] Redis port 6379" -ForegroundColor Green
} else {
  Write-Host "[FAIL] Redis not listening on 6379 (start Redis for pipeline)" -ForegroundColor Red
  $ok = $false
}

# .env secrets
if (Test-Path ".env") {
  $envRaw = Get-Content ".env" -Raw
  if ($envRaw -match "ROUTERAI_API_KEY=your-routerai") {
    Write-Host "[WARN] ROUTERAI_API_KEY not set - pipeline AI will fail" -ForegroundColor Yellow
  }
  if ($envRaw -match "change-me-in-production") {
    Write-Host "[WARN] JWT secrets still default - run scripts/setup.ps1" -ForegroundColor Yellow
  } else {
    Write-Host "[OK] JWT secrets configured" -ForegroundColor Green
  }
}

# API health
try {
  $health = Invoke-RestMethod -Uri "http://localhost:3001/api/v1/health" -TimeoutSec 5
  if ($health.status -eq "ok") {
    Write-Host "[OK] API health: $($health.status) (db=$($health.services.database), redis=$($health.services.redis))" -ForegroundColor Green
  } else {
    Write-Host "[WARN] API health degraded" -ForegroundColor Yellow
  }
} catch {
  Write-Host "[INFO] API not running at :3001 (start: npx pnpm dev:api)" -ForegroundColor DarkGray
}

Write-Host ""
if ($ok) {
  Write-Host "Infrastructure looks ready. Start api + worker + dashboard." -ForegroundColor Green
} else {
  Write-Host "Fix items above, then run this script again." -ForegroundColor Yellow
}
