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

test('pasta concedida persiste, ignora link externo e continua após reabrir', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumus-grant-'))
  const root = path.join(dir, 'biblioteca')
  const nested = path.join(root, 'sub')
  fs.mkdirSync(nested, { recursive: true })
  const video = path.join(nested, 'vídeo 字幕.mp4')
  fs.writeFileSync(video, 'quadro')
  fs.writeFileSync(path.join(root, 'nota.txt'), 'texto')
  const outside = path.join(dir, 'fora.mp4')
  fs.writeFileSync(outside, 'fora')
  try {
    fs.symlinkSync(outside, path.join(root, 'atalho.mp4'), 'file')
  } catch {
    // Sem privilégio para criar o atalho: a pasta segue só com o vídeo autorizado.
  }
  const db = path.join(dir, 'library.sqlite')
  const host = await startHost({ libraryPath: db, sessionToken: 'token-local' })
  try {
    const denied = await fetch(`${host.url}/local/v1/grants/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ paths: [root], kind: 'folder' })
    })
    assert.equal(denied.status, 401)
    const imported = await fetch(`${host.url}/local/v1/grants/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer token-local' },
      body: JSON.stringify({ paths: [root], kind: 'folder' })
    })
    const body = await imported.json()
    assert.equal(body.added, 1)
    assert.equal(body.items.some((item) => item.name.includes('vídeo')), true)
    assert.equal(JSON.stringify(body).includes(video), false)
    const missing = await fetch(`${host.url}/local/v1/grants/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer token-local' },
      body: JSON.stringify({ paths: [path.join(root, 'ausente.mp4')], kind: 'files' })
    })
    assert.equal((await missing.json()).errors.some((error) => error.code === 'missing'), true)
    const again = await fetch(`${host.url}/local/v1/grants/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer token-local' },
      body: JSON.stringify({ paths: [root], kind: 'folder' })
    })
    assert.equal((await again.json()).added, 0)
    await fetch(`${host.url}/local/v1/progress`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: 'Bearer token-local' },
      body: JSON.stringify({ ref: 'local:movie:1', position: 12, duration: 40 })
    })
  } finally {
    await host.close()
  }
  const reopened = await startHost({ libraryPath: db, sessionToken: 'token-local' })
  try {
    const state = await (await fetch(`${reopened.url}/local/v1/state`, { headers: { authorization: 'Bearer token-local' } })).json()
    assert.equal(state.items.length, 1)
    const progress = await (await fetch(`${reopened.url}/local/v1/progress/${encodeURIComponent('local:movie:1')}`, { headers: { authorization: 'Bearer token-local' } })).json()
    assert.equal(progress.position, 12)
  } finally {
    await reopened.close()
  }
})
