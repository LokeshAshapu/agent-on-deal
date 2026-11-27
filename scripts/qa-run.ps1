# AGENT ON DEAL — Repeatable Enterprise QA Runner (Windows PowerShell)
param(
  [ValidateSet('all', 'health', 'static', 'unit', 'integration', 'security', 'e2e', 'a11y', 'perf')]
  [string]$Suite = 'all'
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
Set-Location $RepoRoot

Write-Host "=== AGENT ON DEAL — Enterprise QA Suite ($Suite) ===" -ForegroundColor Cyan
node scripts/qa-runner.mjs --suite $Suite
exit $LASTEXITCODE
