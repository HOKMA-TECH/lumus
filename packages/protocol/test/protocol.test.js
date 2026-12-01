import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { addonBase, catalogUrl, classifyStream, fetchJson, parseManifest, streamUrl, subtitlesUrl } from '@lumus/protocol'

const manifestUrl = 'https://addon.example/cfg-secret/manifest.json'
const manifest = {
  id: 'com.example.catalog',
  version: '1.0.0',
  name: 'Catálogo Exemplo',
  description: 'Texto',
  resources: ['catalog', 'meta', { name: 'stream', types: ['movie'], idPrefixes: ['tt'] }, 'subtitles'],
  types: ['movie', 'series'],
  catalogs: [{ type: 'movie', id: 'top', name: 'Top', extra: [{ name: 'search' }, { name: 'skip' }] }],
  idPrefixes: ['tt']
}

test('preserva o prefixo de configuração do manifesto', () => {
  const parsed = parseManifest(manifest, manifestUrl)
  assert.equal(parsed.base, 'https://addon.example/cfg-secret/')
  assert.equal(catalogUrl(parsed, parsed.catalogs[0]), 'https://addon.example/cfg-secret/catalog/movie/top.json')
  assert.equal(catalogUrl(parsed, parsed.catalogs[0], { search: 'maré alta', skip: 10 }), 'https://addon.example/cfg-secret/catalog/movie/top/search=mar%C3%A9%20alta&skip=10.json')
  assert.equal(streamUrl(parsed, 'movie', 'tt1'), 'https://addon.example/cfg-secret/stream/movie/tt1.json')
  assert.equal(subtitlesUrl(parsed, 'movie', 'tt1'), 'https://addon.example/cfg-secret/subtitles/movie/tt1.json')
})

test('rejeita manifesto sem identidade e URL que não é manifesto', () => {
  assert.throws(() => parseManifest({ name: 'x' }, manifestUrl), /Manifesto inválido/)
  assert.throws(() => addonBase('https://addon.example/manifest'), /manifest.json/)
  assert.throws(() => addonBase('http://addon.example/manifest.json'), /HTTPS/)
})

test('classifica HTTPS, torrent e tipos não suportados', () => {
  assert.deepEqual(classifyStream({ url: 'https://cdn.example/a.mp4' }), { kind: 'https', url: 'https://cdn.example/a.mp4' })
  const torrent = classifyStream({ infoHash: 'A'.repeat(40), fileIdx: 1 })
  assert.equal(torrent.kind, 'infohash')
  assert.equal(torrent.fileIdx, 1)
  assert.match(torrent.reason, /P2P/)
  assert.equal(classifyStream({ ytId: 'abc' }).reason, 'Fonte YouTube não é suportada por este reprodutor.')
  assert.equal(classifyStream({ url: 'http://cdn.example/a.mp4' }).kind, 'unsupported')
})

test('busca JSON com timeout, JSON inválido e bloqueio de rede privada', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/slow.json') return
    if (req.url === '/bad.json') {
      res.setHeader('content-type', 'application/json')
      res.end('{')
      return
    }
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ ok: true, path: req.url }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  const base = `http://127.0.0.1:${port}`
  try {
    const ok = await fetchJson(`${base}/ok.json`, { allowHttp: true })
    assert.equal(ok.ok, true)
    await assert.rejects(fetchJson(`${base}/bad.json`, { allowHttp: true }), /JSON válido/)
    await assert.rejects(fetchJson(`${base}/slow.json`, { allowHttp: true, timeoutMs: 50 }), /tempo/)
    await assert.rejects(fetchJson('http://169.254.169.254/latest', { allowHttp: true, allowLan: true }), /bloqueado/)
    await assert.rejects(fetchJson('https://10.1.1.1/manifest.json'), /bloqueado|HTTPS/)
  } finally {
    server.close()
  }
})
