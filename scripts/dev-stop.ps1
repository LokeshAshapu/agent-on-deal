# AGENT ON DEAL — Stop Local Dev Servers & Optional Docker Services
param(
  [switch]$StopDocker,
  [switch]$StopWsl
)

Write-Host 'Stopping local dev listeners on ports 3000, 3001, 3002, 4000...' -ForegroundColor Yellow
$pids = Get-NetTCPConnection -LocalPort 3000,3001,3002,4000 -State Listen -ErrorAction SilentlyContinue |
  Select-Object -ExpandProperty OwningProcess -Unique

foreach ($procId in $pids) {
  try {
    $proc = Get-Process -Id $procId -ErrorAction Stop
    Write-Host "Stopping $($proc.ProcessName) (PID $procId)"
    Stop-Process -Id $procId -Force
  } catch {
    # Process already exited
  }
}

if ($StopDocker -and (Get-Command docker -ErrorAction SilentlyContinue)) {
  $RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
  Set-Location $RepoRoot
  docker compose down
}

if ($StopWsl -and (Get-Command wsl -ErrorAction SilentlyContinue)) {
  Write-Host 'Stopping WSL2 Ubuntu infrastructure VM...' -ForegroundColor Yellow
  wsl --terminate Ubuntu
}

Write-Host 'Local dev shutdown complete.' -ForegroundColor Green
