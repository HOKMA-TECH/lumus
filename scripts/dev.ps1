$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
Write-Host 'Pré-requisito: Node.js 24.14.0'
node --disable-warning=ExperimentalWarning apps/host/src/server.js
