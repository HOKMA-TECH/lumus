import assert from 'node:assert/strict'
import test from 'node:test'
import { addUnique, groupEpisodes, mergeSearch, progressKey, searchItems } from './logic.js'

test('instalação sem itens começa vazia e reimportar não duplica', () => {
  const first = addUnique([], [
    { name: 'filme.mp4', size: 10, lastModified: 1, type: 'video/mp4' },
    { name: 'leia.txt', size: 2, lastModified: 1, type: 'text/plain' },
    { name: 'filme.mp4', size: 10, lastModified: 1, type: 'video/mp4' }
  ])
  assert.equal(first.local.length, 1)
  const second = addUnique(first.local, [{ name: 'filme.mp4', size: 10, lastModified: 1, type: 'video/mp4' }])
  assert.equal(second.added, 0)
  assert.equal(second.local.length, 1)
})

test('falha de uma fonte de busca preserva as outras', () => {
  const result = mergeSearch([
    { ok: true, origin: 'Minhas mídias', items: [{ name: 'Maré alta', type: 'movie' }] },
    { ok: false, origin: 'Addon lento', message: 'timeout' },
    { ok: true, origin: 'Catálogo', items: [{ name: 'Maré alta', type: 'series' }] }
  ])
  assert.equal(result.items.length, 2)
  assert.equal(result.errors.length, 1)
  assert.equal(searchItems(result.items, 'maré').length, 2)
  assert.equal(searchItems(result.items, 'inexistente').length, 0)
})

test('episódio guarda progresso próprio', () => {
  const item = { addonId: 'com.serie', type: 'series', id: 'show' }
  const seasons = groupEpisodes([
    { id: 'show:2:1', season: 2, episode: 1 },
    { id: 'show:1:2', season: 1, episode: 2 },
    { id: 'show:1:1', season: 1, episode: 1 }
  ])
  assert.deepEqual(seasons.map((season) => season.season), [1, 2])
  assert.notEqual(progressKey(item, seasons[0].episodes[0]), progressKey(item, seasons[0].episodes[1]))
})
