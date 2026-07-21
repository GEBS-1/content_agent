# Sync content_agent into content-ferm tree (Windows)
# Run in PowerShell:
#   Set-ExecutionPolicy -Scope Process Bypass
#   .\scripts\sync-into-content-ferm.ps1

$ErrorActionPreference = "Stop"
$GithubRoot = "D:\Python\Github"
$FermRoot = Join-Path $GithubRoot "content-ferm"
$Target = Join-Path $FermRoot "content_agent"
$RepoUrl = "https://github.com/GEBS-1/content_agent.git"
$Branch = "cursor/personal-agent-modes-b988"

if (-not (Test-Path $FermRoot)) {
  Write-Host "Создаю $FermRoot (content-ferm не найден — будет только content_agent внутри)"
  New-Item -ItemType Directory -Force -Path $FermRoot | Out-Null
}

if (Test-Path (Join-Path $Target ".git")) {
  Write-Host "==> Обновляю существующий $Target"
  Push-Location $Target
  git fetch origin
  git checkout $Branch
  git pull origin $Branch
  Pop-Location
} else {
  Write-Host "==> Клонирую в $Target"
  git clone -b $Branch $RepoUrl $Target
}

$EnvExample = Join-Path $Target ".env.example"
$EnvFile = Join-Path $Target ".env"
if (-not (Test-Path $EnvFile)) {
  Copy-Item $EnvExample $EnvFile
  Write-Host "Создан $EnvFile — заполни TELEGRAM_*, ROUTERAI_*, SERVER_*"
} else {
  Write-Host ".env уже есть — не трогаю"
}

Write-Host ""
Write-Host "Готово. Открой в Cursor Desktop папку:"
Write-Host "  $Target"
Write-Host "Дальше деплой: см. docs\LOCAL_WINDOWS_SETUP.md и apps\bot\docs\DEPLOY.md"
