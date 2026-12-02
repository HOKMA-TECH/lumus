export function translateEngineError(status, body = {}) {
  if (status === 507 || body.code === 'cache_full') {
    return { code: 'cache_full', message: 'O cache do motor está cheio. Libere espaço e tente de novo.' }
  }
  if (status === 0 || status === 503) {
    return { code: 'engine_unavailable', message: 'O motor de mídia não está disponível.' }
  }
  if (status === 415) {
    return { code: 'unsupported', message: 'Formato ou fonte incompatível com este reprodutor.' }
  }
  return { code: 'engine_error', message: 'O motor não conseguiu abrir esta fonte.' }
}

export async function readEngineStatus(baseUrl, fetchImpl = globalThis.fetch) {
  if (!baseUrl) return { available: false, code: 'engine_unavailable' }
  try {
    const response = await fetchImpl(`${baseUrl}/heartbeat`)
    return { available: response.ok, code: response.ok ? 'ready' : 'engine_unavailable' }
  } catch {
    return { available: false, code: 'engine_unavailable' }
  }
}

export async function clearEngineCache(baseUrl, fetchImpl = globalThis.fetch) {
  if (!baseUrl) return translateEngineError(0)
  try {
    const response = await fetchImpl(`${baseUrl}/cache`, { method: 'DELETE' })
    if (!response.ok) return translateEngineError(response.status)
    return { cleared: true }
  } catch {
    return translateEngineError(0)
  }
}
