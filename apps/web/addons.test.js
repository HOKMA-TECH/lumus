import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { collectSearch, createSearchScheduler, isDuplicateAddon, previewAddon, protectConfiguredUrl } from './addons.js'
import { chooseAndImport, playbackUrl } from './native.js'

test('produção não carrega catálogo de demonstração', () => {
  const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8')
  const app = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8')
  assert.equal(fs.existsSync(new URL('./demo-data.js', import.meta.url)), false)
  assert.equal(html.includes('demo-data.js'), false)
  assert.equal(app.includes('Explorar catálogo de demonstração'), false)
  assert.equal(app.includes('LUMUS_DEMO'), false)
  assert.match(html, /Aqui começa o nosso show|id="app"/)
})

test('preview confirma instalação e protege URL configurada', () => {
  const manifest = {
    id: 'com.exemplo',
    name: 'Arquivo Norte',
    base: 'https://addon.example/',
    resources: [{ name: 'catalog' }, { name: 'stream' }],
    types: ['movie'],
    behaviorHints: { configurable: true }
  }
  const preview = previewAddon(manifest, 'https://addon.example/segredo-longo-123456/manifest.json')
  assert.equal(preview.name, 'Arquivo Norte')
  assert.equal(preview.origin, 'https://addon.example')
  assert.deepEqual(preview.resources, ['catalog', 'stream'])
  assert.equal(preview.configurationWarning, true)
  assert.equal(isDuplicateAddon([{ id: 'com.exemplo', base: 'https://addon.example/' }], manifest), true)
  const stored = {}
  const vault = { set(key, value) { stored[key] = value } }
  const protectedUrl = protectConfiguredUrl(manifest, 'https://addon.example/segredo-longo-123456/manifest.json', vault)
  assert.equal(protectedUrl.manifestUrl, 'https://addon.example/manifest.json')
  assert.equal(Object.values(stored)[0].includes('segredo-longo'), true)
  assert.equal(protectedUrl.manifestUrl.includes('segredo'), false)
})

test('busca isola falha, cancela a consulta anterior e não pagina extra ausente', async () => {
  const calls = []
  const result = await collectSearch({
    query: 'maré',
    localItems: [{ name: 'Maré alta', id: '1' }],
    addons: [
      { name: 'Lento', catalogs: [{ type: 'movie', id: 'top', extra: [{ name: 'search' }] }] },
      { name: 'Catálogo', catalogs: [{ type: 'series', id: 'top', extra: [{ name: 'search' }] }] },
      { name: 'Sem busca', catalogs: [{ type: 'movie', id: 'top', extra: [] }] }
    ],
    fetchCatalog: async (addon) => {
      calls.push(addon.name)
      if (addon.name === 'Lento') throw new Error('timeout')
      return { metas: [{ name: 'Maré baixa', id: 's1' }] }
    }
  })
  assert.equal(result.items.length, 2)
  assert.equal(result.errors.length, 1)
  assert.equal(calls.includes('Sem busca'), false)
  assert.equal(result.items.every((item) => item.origin && item.type), true)
  let ran = 0
  const schedule = createSearchScheduler(20, async () => {
    ran += 1
    return ran
  })
  const first = schedule('a')
  const ignored = first.catch(() => {})
  const second = schedule('b')
  assert.equal(await second, 1)
  await ignored
})

test('importação nativa cancelada não cria blob e a reprodução usa o host', async () => {
  const cancelled = await chooseAndImport({
    bridge: { pickFiles: async () => [], pickFolder: async () => [] },
    kind: 'files',
    importGrant: () => { throw new Error('não deveria importar') }
  })
  assert.equal(cancelled.cancelled, true)
  const imported = await chooseAndImport({
    bridge: { pickFiles: async () => ['C:/videos/a.mp4'], pickFolder: async () => [] },
    kind: 'files',
    importGrant: async (paths) => ({ added: paths.length, items: [{ id: 'abc' }] })
  })
  assert.equal(imported.added, 1)
  assert.equal(playbackUrl({ id: 'abc' }).startsWith('/media/'), true)
  assert.equal(playbackUrl({ id: 'abc' }).includes('blob:'), false)
})
