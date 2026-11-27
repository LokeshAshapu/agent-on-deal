# AGENT ON DEAL — Windows Local Development Startup Script
param(
  [switch]$CleanPorts,
  [switch]$SkipSeed,
  [switch]$FullDocker
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
Set-Location $RepoRoot

Write-Host '=== AGENT ON DEAL — Local Development Launcher ===' -ForegroundColor Cyan

if (-not (Test-Path '.env')) {
  Copy-Item '.env.example' '.env'
  Write-Host 'Created .env from .env.example with local development defaults.' -ForegroundColor Green
}

if ($CleanPorts) {
  Write-Host 'Stopping existing listeners on ports 3000, 3001, 3002, 4000...' -ForegroundColor Yellow
  Get-NetTCPConnection -LocalPort 3000,3001,3002,4000 -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique |
    ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
} else {
  $busy = Get-NetTCPConnection -LocalPort 3000,3001,3002,4000 -State Listen -ErrorAction SilentlyContinue
  if ($busy) {
    Write-Warning 'One or more dev ports (3000, 3001, 3002, 4000) are already in use. Re-run with -CleanPorts or run scripts\dev-stop.ps1 first.'
  }
}

$dockerCmd = Get-Command docker -ErrorAction SilentlyContinue
if (-not $dockerCmd) {
  $wslCmd = Get-Command wsl -ErrorAction SilentlyContinue
  $hasWslUbuntu = $false
  if ($wslCmd) {
    $distros = wsl -l -q 2>$null
    if ($distros -match 'Ubuntu') { $hasWslUbuntu = $true }
  }
  if ($hasWslUbuntu) {
    Write-Host 'Docker CLI not found; starting PostgreSQL + PostGIS, Redis, and Mailpit via WSL2 Ubuntu...' -ForegroundColor Green
    $keepAlive = Get-CimInstance Win32_Process -Filter "Name='wsl.exe'" -ErrorAction SilentlyContinue |
      Where-Object { $_.CommandLine -match 'sleep\s+infinity' }
    if (-not $keepAlive) {
      Start-Process wsl.exe -WindowStyle Hidden -ArgumentList '-d', 'Ubuntu', '-u', 'root', '--', 'sleep', 'infinity'
      Start-Sleep -Seconds 2
    }
    wsl -d Ubuntu -u root -- bash -c "pg_ctlcluster 18 main start 2>/dev/null || service postgresql start; service redis-server start; systemctl start mailpit 2>/dev/null || true"
    if ($LASTEXITCODE -ne 0) {
      Write-Warning 'WSL2 services reported a non-zero exit code; checking health anyway...'
    }
  } else {
    Write-Warning 'Docker CLI was not found on PATH. Ensure Docker Desktop is installed and running, or ensure local PostgreSQL+PostGIS (5432), Redis (6379), and Mailpit (1025/8025) are running.'
  }
} else {
  docker info 1>$null 2>$null
  if ($LASTEXITCODE -ne 0) {
    Write-Error 'Docker Desktop is installed but the engine is not running. Start Docker Desktop first and retry.'
    exit 1
  }

  if ($FullDocker) {
    Write-Host 'Starting full containerized stack (postgres, redis, mailpit, api, worker, web, business, admin)...' -ForegroundColor Green
    docker compose up --build -d
    exit $LASTEXITCODE
  }

  Write-Host 'Starting local infrastructure services (postgres, redis, mailpit)...' -ForegroundColor Green
  docker compose up -d postgres redis mailpit
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

  Write-Host 'Waiting for PostgreSQL healthcheck...'
  for ($i = 0; $i -lt 30; $i++) {
    $pgOk = docker compose exec -T postgres pg_isready -U aod_user -d agent_on_deal 2>$null
    if ($LASTEXITCODE -eq 0) { break }
    Start-Sleep -Seconds 2
  }
}

Write-Host 'Building shared workspace packages and generating Prisma client...' -ForegroundColor Green
pnpm run build:packages
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

pnpm run prisma:generate
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

pnpm run prisma:deploy
if ($LASTEXITCODE -ne 0) {
  Write-Warning 'Prisma migration failed. Verify PostgreSQL (localhost:5432) is reachable with credentials in .env.'
  exit $LASTEXITCODE
}

if (-not $SkipSeed) {
  Write-Host 'Seeding development data...' -ForegroundColor Green
  pnpm run prisma:seed
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host ''
Write-Host 'Local URLs once started:' -ForegroundColor Green
Write-Host '  Public Marketplace : http://localhost:3000'
Write-Host '  Business Portal    : http://localhost:3001'
Write-Host '  Super Admin Portal : http://localhost:3002'
Write-Host '  NestJS API         : http://localhost:4000/api/v1'
Write-Host '  Swagger OpenAPI    : http://localhost:4000/api/docs'
Write-Host '  Mailpit Email UI   : http://localhost:8025'
Write-Host ''
Write-Host 'Starting workspace apps via pnpm run dev...' -ForegroundColor Cyan
pnpm run dev
