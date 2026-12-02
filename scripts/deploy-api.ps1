param(
  [ValidateSet('Inventory', 'Apply')]
  [string]$Mode = 'Inventory'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$configPath = Join-Path $env:USERPROFILE '.lumus\deploy.json'
if (-not (Test-Path $configPath)) {
  Write-Host 'INVENTARIO acesso ausente: configure o destino SSH fora do repositório.'
  exit 2
}
$config = Get-Content $configPath -Raw | ConvertFrom-Json
if (-not $config.host -or -not $config.user) { Write-Error 'Configuração SSH incompleta.'; exit 2 }
$remote = "$($config.user)@$($config.host)"
Write-Host "INVENTARIO destino=$remote modo=$Mode"
ssh -o BatchMode=yes -o ConnectTimeout=8 $remote "id lumus; systemctl cat lumus-api.service; ss -ltn"
if ($Mode -eq 'Inventory') {
  Write-Host 'INVENTARIO somente leitura. Nenhuma unidade, banco ou proxy foi alterado.'
  exit 0
}
Write-Error 'Apply permanece bloqueado até o inventário registrar ausência de colisão nesta sessão.'
exit 3
