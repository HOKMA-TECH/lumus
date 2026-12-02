import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))

test('toolchain and entry points are pinned', () => {
  assert.equal(pkg.engines.node, '24.14.0')
  assert.equal(pkg.version, '0.1.0-rc.1')
  assert.equal(pkg.devDependencies.electron, '45.5.0')
  assert.equal(pkg.devDependencies['electron-builder'], '26.18.0')
  assert.equal(pkg.devDependencies.playwright, '1.65.1')
  assert.equal(pkg.devDependencies['@cyclonedx/cyclonedx-npm'], '7.0.1')
  for (const name of ['desktop:dev', 'desktop:test', 'build:windows', 'package:windows']) {
    assert.equal(typeof pkg.scripts[name], 'string')
  }
  for (const file of [
    'docs/adr/0001-electron-stream-server.md',
    'docs/adr/0002-local-security-boundary.md',
    'scripts/bootstrap.ps1',
    'scripts/test.ps1',
    '.nvmrc',
    '.npmrc'
  ]) assert.equal(fs.existsSync(file), true, file)
  assert.equal(fs.readFileSync('.nvmrc', 'utf8').trim(), '24.14.0')
})
