import { mergeSearch } from './logic.js'

export function previewAddon(manifest, manifestUrl) {
  const url = new URL(manifestUrl)
  const resources = (manifest.resources || []).map((resource) => resource.name || resource)
  return {
    name: manifest.name,
    origin: url.origin,
    resources,
    types: manifest.types || [],
    configurationWarning: isConfigured(manifest, manifestUrl)
  }
}

export function isDuplicateAddon(existing, manifest) {
  return existing.some((item) => item.id === manifest.id && item.base === manifest.base)
}

export function protectConfiguredUrl(manifest, manifestUrl, vault) {
  if (!isConfigured(manifest, manifestUrl)) return { manifestUrl, protected: false }
  const key = `addon:${manifest.id}`
  vault.set(key, manifestUrl)
  const url = new URL(manifestUrl)
  return { manifestUrl: `${url.origin}/manifest.json`, protected: true, vaultKey: key }
}

export function isConfigured(manifest, manifestUrl) {
  if (manifest?.behaviorHints?.configurable) return true
  const parts = new URL(manifestUrl).pathname.split('/').filter(Boolean)
  const token = parts.length >= 2 ? parts[parts.length - 2] : ''
  return token.length >= 16
}

export async function collectSearch({ query, localItems, addons, fetchCatalog, signal }) {
  const local = (localItems || []).filter((item) => String(item.name || '').toLocaleLowerCase().includes(query.toLocaleLowerCase()))
    .map((item) => ({ ...item, type: item.type || 'movie' }))
  const parts = [{ ok: true, origin: 'Minhas mídias', items: local }]
  for (const addon of addons || []) {
    if (signal?.aborted) break
    const catalogs = (addon.catalogs || []).filter((catalog) => (catalog.extra || []).some((extra) => extra.name === 'search'))
    if (!catalogs.length) continue
    try {
      const data = await fetchCatalog(addon, catalogs[0], { search: query }, signal)
      parts.push({
        ok: true,
        origin: addon.name,
        items: (data.metas || []).map((meta) => ({ ...meta, type: meta.type || catalogs[0].type }))
      })
    } catch (error) {
      if (error?.name === 'AbortError') throw error
      parts.push({ ok: false, origin: addon.name, message: error.message || 'fonte indisponível' })
    }
  }
  return mergeSearch(parts)
}

export function createSearchScheduler(wait, run) {
  let timer
  let controller
  let cancel
  return (query) => {
    clearTimeout(timer)
    controller?.abort()
    cancel?.(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    controller = new AbortController()
    const signal = controller.signal
    return new Promise((resolve, reject) => {
      cancel = reject
      timer = setTimeout(() => {
        cancel = null
        run(query, signal).then(resolve, reject)
      }, wait)
    })
  }
}
