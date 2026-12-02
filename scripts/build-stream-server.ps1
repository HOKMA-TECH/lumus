$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$commit = (Get-Content 'vendor/stream-server/UPSTREAM_COMMIT' -Raw).Trim()
$cache = Join-Path $root '.cache/stream-server'
if (-not (Test-Path (Join-Path $cache '.git'))) {
  New-Item -ItemType Directory -Force -Path (Split-Path $cache) | Out-Null
  git clone --filter=blob:none https://github.com/stremio-native/stream-server.git $cache
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
Push-Location $cache
git checkout --force $commit
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
git clean -fd -e target | Out-Null
$head = (git rev-parse HEAD).Trim()
if ($head -ne $commit) { Write-Error "Commit divergente: $head"; exit 1 }
$patch = Join-Path $root 'vendor/stream-server/patches/0001-lumus-loopback-and-proxy-policy.patch'
git apply --check $patch
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
git apply $patch
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$libclang = $null
foreach ($dir in @($env:LIBCLANG_PATH, "$env:USERPROFILE\scoop\apps\llvm\current\bin", "$env:LOCALAPPDATA\Programs\LLVM\bin", 'C:\Program Files\LLVM\bin')) {
  if (Test-Path (Join-Path $dir 'libclang.dll')) { $libclang = $dir; break }
}
if (-not $libclang) {
  $found = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Filter libclang.dll -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($found) { $libclang = $found.DirectoryName }
}
if (-not $libclang) { Write-Error 'libclang ausente. Instale LLVM para compilar os bindings nativos.'; exit 1 }
$env:LIBCLANG_PATH = $libclang
$env:LUMUS_STREAM_BACKEND = 'librqbit'
cargo build --release -p server --no-default-features --features librqbit
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
cargo test --release -p server --lib lumus_policy --no-default-features --features librqbit
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Pop-Location
$built = Join-Path $cache 'target/release/server.exe'
if (-not (Test-Path $built)) { Write-Error 'Binário do stream-server ausente.'; exit 1 }
$dest = Join-Path $root 'dist/stream-server'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item $built (Join-Path $dest 'stream-server.exe') -Force
Copy-Item (Join-Path $cache 'LICENSE') (Join-Path $dest 'LICENSE') -Force
Copy-Item (Join-Path $root 'vendor/stream-server/LICENSE') (Join-Path $dest 'UPSTREAM-LICENSE.txt') -Force
$hash = Get-FileHash (Join-Path $dest 'stream-server.exe') -Algorithm SHA256
Set-Content -Encoding ascii (Join-Path $dest 'SHA256.txt') "$($hash.Hash)  stream-server.exe"
Write-Host $hash.Hash
