$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error 'Node.js 24.14.0 é obrigatório.'
  exit 1
}
$node = node -v
if ($node -ne 'v24.14.0') {
  Write-Error "Node.js 24.14.0 é obrigatório. Encontrado: $node"
  exit 1
}
npm test
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host 'Testes de unidade, integração e contrato do repositório passaram.'
