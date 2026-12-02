import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

const read = (file) => fs.readFileSync(file, 'utf8')

test('infra da API fica no loopback, com papel próprio e sem segredo', () => {
  const unit = read('infra/systemd/lumus-api.service')
  const proxy = read('infra/nginx/lumus-api.conf')
  const backup = read('infra/backup/lumus-backup.sh')
  const restore = read('infra/backup/lumus-restore-test.sh')
  const deploy = read('scripts/deploy-api.ps1')
  assert.match(unit, /User=lumus/)
  assert.match(unit, /MemoryMax=512M/)
  assert.match(unit, /EnvironmentFile=\/etc\/lumus\/api.env/)
  assert.match(proxy, /127\.0\.0\.1:18731/)
  assert.match(proxy, /lumus-api\.hokmatech\.com/)
  assert.match(proxy, /health\/ready/)
  assert.match(backup, /pg_dump/)
  assert.match(backup, /NR>7/)
  assert.match(backup, /NR>4/)
  assert.match(restore, /CREATE DATABASE/)
  assert.match(restore, /DROP DATABASE/)
  assert.match(deploy, /Inventory/)
  assert.equal(deploy.includes('password='), false)
  assert.equal(unit.includes('TOKEN_SECRET='), false)
  const example = read('.env.example')
  assert.match(example, /BIND_HOST=127\.0\.0\.1/)
  assert.equal(example.includes('senha-real'), false)
})
