$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
& "$PSScriptRoot\test.ps1"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& "$PSScriptRoot\build-windows.ps1"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
if (Test-Path 'dist/stream-server/stream-server.exe') {
  Remove-Item 'dist/stream-server/AUSENTE.txt' -ErrorAction SilentlyContinue
} elseif (-not (Test-Path 'dist/stream-server')) {
  New-Item -ItemType Directory -Force -Path 'dist/stream-server' | Out-Null
  Set-Content -Encoding utf8 'dist/stream-server/AUSENTE.txt' 'O binário do stream-server não foi produzido nesta execução.'
}
npx electron-builder --projectDir apps/desktop --config electron-builder.yml --win nsis --x64
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$installer = Get-ChildItem 'dist/release' -Filter "*.exe" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $installer) { Write-Error 'Instalador NSIS ausente.'; exit 1 }
$hash = Get-FileHash $installer.FullName -Algorithm SHA256
$line = "$($hash.Hash)  $($installer.Name)"
Set-Content -Encoding ascii (Join-Path $root "dist/release/$($installer.BaseName).sha256") $line
Write-Host $line
Write-Host $installer.FullName
