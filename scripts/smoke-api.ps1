param(
  [string]$BaseUrl = $env:LUMUS_API_BASE
)
$ErrorActionPreference = 'Stop'
if (-not $BaseUrl) { $BaseUrl = 'http://127.0.0.1:18731' }
$live = Invoke-WebRequest -Uri "$BaseUrl/v1/health/live" -UseBasicParsing
$ready = Invoke-WebRequest -Uri "$BaseUrl/v1/health/ready" -UseBasicParsing
Write-Host "live $($live.StatusCode) $($live.Content)"
Write-Host "ready $($ready.StatusCode) $($ready.Content)"
if ($live.StatusCode -ne 200 -or $ready.StatusCode -ne 200) { exit 1 }
