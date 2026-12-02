$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
node scripts/build-web.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node scripts/make-icon.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($env:LUMUS_SKIP_ENGINE -eq '1') {
  Write-Host 'Compilação do stream-server adiada por LUMUS_SKIP_ENGINE=1.'
} else {
  & "$PSScriptRoot\build-stream-server.ps1"
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
Write-Host 'Interface, ícone e motor preparados.'
