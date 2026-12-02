$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Fail([string]$Message) {
  Write-Error $Message
  exit 1
}

$node = node -v
if ($node -ne 'v24.14.0') { Fail "Node.js 24.14.0 é obrigatório. Encontrado: $node" }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Fail 'Git é obrigatório.' }
if (-not (Get-Command rustc -ErrorAction SilentlyContinue)) { Fail 'Rust estável é obrigatório para compilar o stream-server.' }
if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) { Fail 'Cargo é obrigatório para compilar o stream-server.' }

Write-Host "Node $node"
Write-Host (git --version)
Write-Host (rustc --version)
npm ci
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host 'Dependências instaladas a partir do lockfile.'
