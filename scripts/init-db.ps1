# Create prepromo database on local PostgreSQL
# Usage: powershell -ExecutionPolicy Bypass -File scripts/init-db.ps1 -Password "your_postgres_password"

param(
  [Parameter(Mandatory = $true)]
  [string]$Password
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$sqlFile = Join-Path $PSScriptRoot "init-db.sql"

$psql = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $psql) {
  Write-Host "ERROR: psql not found. Install PostgreSQL or adjust path." -ForegroundColor Red
  exit 1
}

$env:PGPASSWORD = $Password
Write-Host "Creating user prepromo and database prepromo_ai_os..." -ForegroundColor Cyan

$output = & $psql.FullName -U postgres -h localhost -d postgres -f $sqlFile 2>&1
$output | ForEach-Object {
  if ($_ -match "already exists") { Write-Host "[OK] $_" -ForegroundColor DarkGray }
  elseif ($_ -match "ERROR") { Write-Host $_ -ForegroundColor Red }
  else { Write-Host $_ }
}
Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue

if ($LASTEXITCODE -ne 0 -and ($output -notmatch "already exists")) {
  Write-Host "Failed. Check postgres password." -ForegroundColor Red
  exit 1
}

Write-Host "[OK] Database ready. Run: npx pnpm db:push" -ForegroundColor Green
