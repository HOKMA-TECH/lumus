$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$profileDir = Join-Path $env:TEMP ("lumus-smoke-" + [guid]::NewGuid().ToString('n'))
New-Item -ItemType Directory -Force -Path $profileDir | Out-Null
$env:LUMUS_LIBRARY = Join-Path $profileDir 'library.sqlite'
$env:PORT = '0'
$env:LUMUS_OPEN = '0'
$proc = Start-Process -FilePath (Get-Command node).Source -ArgumentList '--disable-warning=ExperimentalWarning','apps/host/src/server.js' -PassThru -NoNewWindow -RedirectStandardOutput (Join-Path $profileDir 'out.txt') -RedirectStandardError (Join-Path $profileDir 'err.txt')
$deadline = (Get-Date).AddSeconds(15)
$url = $null
do {
  Start-Sleep -Milliseconds 200
  if (Test-Path (Join-Path $profileDir 'out.txt')) {
    $text = Get-Content (Join-Path $profileDir 'out.txt') -Raw -ErrorAction SilentlyContinue
    if ($text -match 'LUMUS_HOST_URL=(http://127\.0\.0\.1:\d+)') { $url = $Matches[1] }
  }
} while (-not $url -and (Get-Date) -lt $deadline)
if (-not $url) {
  Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
  Write-Error 'O host não publicou a URL local.'
  exit 1
}
try {
  $state = Invoke-RestMethod -Uri "$url/local/v1/state"
  if ($null -eq $state.items) { throw 'Estado sem biblioteca.' }
  if ($state.items.Count -ne 0) { throw 'Instalação limpa não está vazia.' }
  Write-Host "SMOKE_OK $url"
} finally {
  Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
  Remove-Item $profileDir -Recurse -Force -ErrorAction SilentlyContinue
}
