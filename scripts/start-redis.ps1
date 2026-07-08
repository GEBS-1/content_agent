# Start Redis for PREPROMO (tries Docker first, then local redis-server)
# Run: powershell -ExecutionPolicy Bypass -File scripts/start-redis.ps1

$ErrorActionPreference = "Continue"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

if (netstat -ano | Select-String ":6379.*LISTENING") {
  Write-Host "[OK] Redis already running on port 6379" -ForegroundColor Green
  exit 0
}

$dockerPaths = @(
  "$env:ProgramFiles\Docker\Docker\resources\bin\docker.exe",
  "$env:ProgramFiles\Docker\Docker\resources\docker.exe"
)

$docker = $null
foreach ($p in $dockerPaths) {
  if (Test-Path $p) { $docker = $p; break }
}
if (-not $docker) {
  $docker = Get-Command docker -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
}

if ($docker) {
  Write-Host "Starting Redis via Docker: $docker" -ForegroundColor Cyan
  & $docker compose -f docker-compose.redis.yml up -d
  if ($LASTEXITCODE -eq 0) {
    Write-Host "[OK] Redis container started" -ForegroundColor Green
    exit 0
  }
}

$redisServer = @(
  "$env:ProgramFiles\Redis\redis-server.exe",
  "C:\Redis\redis-server.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if ($redisServer) {
  Write-Host "Starting Redis: $redisServer" -ForegroundColor Cyan
  Start-Process -FilePath $redisServer -WindowStyle Hidden
  Start-Sleep -Seconds 2
  if (netstat -ano | Select-String ":6379.*LISTENING") {
    Write-Host "[OK] Redis started" -ForegroundColor Green
    exit 0
  }
}

Write-Host "[FAIL] Could not start Redis." -ForegroundColor Red
Write-Host "  1) Start Docker Desktop, then run this script again"
Write-Host "  2) Or: winget install Redis.Redis"
Write-Host "  3) Or: docker run -d --name prepromo-redis -p 6379:6379 redis:7-alpine"
exit 1
