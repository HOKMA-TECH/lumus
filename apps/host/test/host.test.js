import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { startHost } from '../src/server.js'

test('importação persiste um item por arquivo, remoção preserva o original e Range funciona', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumus-'))
  const media = path.join(dir, 'oceano.mp4')
  fs.writeFileSync(media, Buffer.from('0123456789'))
  const host = await startHost({ libraryPath: path.join(dir, 'library.sqlite'), allowPrefix: dir, apiBase: 'http://127.0.0.1:9' })
  try {
    const empty = await fetch(`${host.url}/local/v1/state`)
    assert.equal((await empty.json()).items.length, 0)
    const imported = await fetch(`${host.url}/local/v1/import`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paths: [media, media] }) })
    const body = await imported.json()
    assert.equal(body.added, 1)
    const again = await fetch(`${host.url}/local/v1/import`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paths: [media] }) })
    assert.equal((await again.json()).added, 0)
    const outside = await fetch(`${host.url}/local/v1/import`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paths: [path.join(os.tmpdir(), 'nao-autorizado.mp4')] }) })
    assert.equal((await outside.json()).added, 0)
    const id = body.items[0].id
    const ranged = await fetch(`${host.url}/media/${id}`, { headers: { range: 'bytes=0-3' } })
    assert.equal(ranged.status, 206)
    assert.equal(await ranged.text(), '0123')
    const removed = await fetch(`${host.url}/local/v1/items/${id}`, { method: 'DELETE' })
    assert.equal((await removed.json()).preserved, path.resolve(media))
    assert.equal(fs.existsSync(media), true)
    const after = await fetch(`${host.url}/local/v1/state`)
    assert.equal((await after.json()).items.length, 0)
  } finally {
    await host.close()
  }
})
