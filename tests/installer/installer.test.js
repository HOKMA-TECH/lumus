import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

test('o instalador NSIS é por usuário, x64 e não assinado', () => {
  const config = fs.readFileSync('apps/desktop/electron-builder.yml', 'utf8')
  const pack = fs.readFileSync('scripts/package-windows.ps1', 'utf8')
  assert.match(config, /target: nsis/)
  assert.match(config, /x64/)
  assert.match(config, /perMachine: false/)
  assert.match(config, /signExecutable: false/)
  assert.match(config, /productName: Lumus/)
  assert.match(config, /0\.1\.0-rc\.1/)
  assert.match(config, /stream-server/)
  assert.match(config, /demo-data\.js/)
  assert.match(pack, /SHA256/)
  assert.equal(config.includes('CSC_LINK'), false)
  assert.equal(fs.existsSync('apps/desktop/assets/lumus.ico'), true)
})
