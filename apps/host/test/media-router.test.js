import assert from 'node:assert/strict'
import test from 'node:test'
import { decideRoute } from '../src/media-router.js'
import { translateEngineError } from '../src/stream-connector.js'

const engine = { baseUrl: 'http://127.0.0.1:4010' }
const hash = 'ab'.repeat(20)

test('direct MP4 never exposes a filesystem path', () => {
  const route = decideRoute({ file: { id: 'item 1', ext: '.mp4', path: 'C:/Users/ada/filme.mp4' } }, { engine })
  assert.equal(route.kind, 'direct')
  assert.equal(route.url.includes('Users'), false)
  assert.match(route.url, /^\/media\//)
})

test('MKV and HLS use the engine and surface unavailability', () => {
  assert.equal(decideRoute({ file: { id: 'mk', ext: '.mkv' } }, {}).reason, 'engine_unavailable')
  const mkv = decideRoute({ file: { id: 'mk', ext: '.mkv' } }, { engine })
  assert.equal(mkv.kind, 'engine')
  assert.match(mkv.url, /^http:\/\/127\.0\.0\.1:4010\/local\//)
  const hls = decideRoute({ stream: { url: 'https://cdn.example/a.m3u8' } }, { engine })
  assert.equal(hls.kind, 'engine')
  assert.match(hls.url, /proxy/)
})

test('addon HTTPS stays direct and torrent waits for consent', () => {
  const https = decideRoute({ stream: { url: 'https://cdn.example/a.mp4' } }, { engine })
  assert.deepEqual(https, { kind: 'direct', url: 'https://cdn.example/a.mp4' })
  const waiting = decideRoute({ stream: { infoHash: hash, fileIdx: 2 } }, { engine })
  assert.equal(waiting.kind, 'consent')
  assert.equal(waiting.details.fileIdx, 2)
  const ready = decideRoute({ stream: { infoHash: hash.toUpperCase(), fileIdx: 2 } }, { engine, consentAt: '2026-01-01T00:00:00.000Z' })
  assert.equal(ready.url, `http://127.0.0.1:4010/${hash}/2`)
  assert.equal(decideRoute({ stream: { ytId: 'abc' } }, { engine }).kind, 'unsupported')
})

test('cache full and engine errors use stable codes', () => {
  const full = decideRoute({ stream: { infoHash: hash, fileIdx: 0 } }, { engine, consentAt: '2026-01-01T00:00:00.000Z', cacheFull: true })
  assert.equal(full.reason, 'cache_full')
  assert.equal(translateEngineError(507).code, 'cache_full')
  assert.equal(translateEngineError(0).code, 'engine_unavailable')
  const longHash = 'cd'.repeat(32)
  const v2 = decideRoute({ stream: { infoHash: longHash, fileIdx: 0 } }, { engine, consentAt: '2026-01-01T00:00:00.000Z' })
  assert.equal(v2.url, `http://127.0.0.1:4010/${longHash}/0`)
})
