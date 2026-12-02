export class ProtocolError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'ProtocolError'
    this.code = code
  }
}

const LIMITS = {
  id: 128,
  name: 256,
  version: 64,
  description: 4000,
  catalogs: 40,
  resources: 20,
  url: 2000
}

export function addonBase(manifestUrl) {
  let url
  try {
    url = new URL(manifestUrl)
  } catch {
    throw new ProtocolError('manifest_url', 'Link do manifesto inválido.')
  }
  const local = isLoopback(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new ProtocolError('manifest_url', 'Use um link HTTPS terminado em /manifest.json.')
  }
  if (!url.pathname.endsWith('/manifest.json')) {
    throw new ProtocolError('manifest_url', 'Use um link HTTPS terminado em /manifest.json.')
  }
  return new URL('.', url).href
}

export function parseManifest(value, manifestUrl) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ProtocolError('manifest_invalid', 'Manifesto inválido.')
  }
  const id = requiredString(value.id, 'id', LIMITS.id)
  const name = requiredString(value.name, 'name', LIMITS.name)
  if (value.version != null && (typeof value.version !== 'string' || value.version.length > LIMITS.version)) {
    throw new ProtocolError('manifest_invalid', 'Versão do manifesto inválida.')
  }
  if (value.description != null && (typeof value.description !== 'string' || value.description.length > LIMITS.description)) {
    throw new ProtocolError('manifest_invalid', 'Descrição do manifesto excede o limite.')
  }
  const resources = normalizeResources(value.resources)
  const catalogs = normalizeCatalogs(value.catalogs)
  const types = Array.isArray(value.types) ? value.types.filter((t) => typeof t === 'string').slice(0, 20) : []
  const idPrefixes = normalizePrefixes(value.idPrefixes)
  return {
    id,
    name,
    version: typeof value.version === 'string' ? value.version : '',
    description: typeof value.description === 'string' ? value.description : '',
    base: addonBase(manifestUrl),
    manifestUrl,
    resources,
    catalogs,
    types,
    idPrefixes,
    behaviorHints: value.behaviorHints && typeof value.behaviorHints === 'object' ? { configurable: Boolean(value.behaviorHints.configurable) } : {}
  }
}

export function hasResource(manifest, name) {
  return manifest.resources.some((resource) => resource.name === name)
}

export function resourceUrl(manifest, resource, type, id, extra) {
  const encodedType = encodeURIComponent(type)
  const encodedId = encodeURIComponent(id)
  let path = `${resource}/${encodedType}/${encodedId}`
  const extraPath = encodeExtra(extra)
  if (extraPath) path += `/${extraPath}`
  return new URL(`${path}.json`, manifest.base).href
}

export function catalogUrl(manifest, catalog, extra) {
  return resourceUrl(manifest, 'catalog', catalog.type, catalog.id, extra)
}

export function metaUrl(manifest, type, id) {
  return resourceUrl(manifest, 'meta', type, id)
}

export function streamUrl(manifest, type, id) {
  return resourceUrl(manifest, 'stream', type, id)
}

export function subtitlesUrl(manifest, type, id) {
  return resourceUrl(manifest, 'subtitles', type, id)
}

export function acceptsId(manifest, resourceName, id) {
  const resource = manifest.resources.find((item) => item.name === resourceName)
  const prefixes = resource?.idPrefixes?.length ? resource.idPrefixes : manifest.idPrefixes
  if (!prefixes.length) return true
  return prefixes.some((prefix) => String(id).startsWith(prefix))
}

export function classifyStream(stream, options = {}) {
  if (!stream || typeof stream !== 'object') {
    return { kind: 'unsupported', reason: 'Fonte ausente.' }
  }
  if (typeof stream.url === 'string' && stream.url) {
    let url
    try {
      url = new URL(stream.url)
    } catch {
      return { kind: 'unsupported', reason: 'URL da fonte é inválida.' }
    }
    if (url.protocol === 'https:') return { kind: 'https', url: stream.url }
    if (url.protocol === 'http:' && options.allowHttp && isLoopback(url.hostname)) {
      return { kind: 'http-local', url: stream.url }
    }
    if (url.protocol === 'http:') return { kind: 'unsupported', reason: 'Fonte HTTP só é aceita em origem local autorizada.' }
    return { kind: 'unsupported', reason: 'Esquema de URL não suportado.' }
  }
  if (typeof stream.infoHash === 'string' && /^[a-f0-9]{40}$|^[a-f0-9]{64}$/i.test(stream.infoHash)) {
    return {
      kind: 'infohash',
      infoHash: stream.infoHash.toLowerCase(),
      fileIdx: Number.isInteger(stream.fileIdx) ? stream.fileIdx : 0,
      reason: 'Fonte torrent. A reprodução P2P pede confirmação e pode revelar o IP aos pares.'
    }
  }
  if (stream.ytId) return { kind: 'unsupported', reason: 'Fonte YouTube não é suportada por este reprodutor.' }
  if (stream.externalUrl) return { kind: 'unsupported', reason: 'Abertura externa não é suportada por este reprodutor.' }
  return { kind: 'unsupported', reason: 'Sem fonte HTTPS reproduzível neste reprodutor.' }
}

export function isBlockedHostname(hostname, { allowLan = false } = {}) {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (host === 'localhost' || host.endsWith('.localhost')) return !allowLan
  if (host === 'metadata.google.internal') return true
  const mapped = host.startsWith('::ffff:') ? host.slice(7) : host
  if (isIpv4(mapped)) return isBlockedIpv4(mapped, allowLan)
  if (host.includes(':')) return isBlockedIpv6(host, allowLan)
  return false
}

export async function fetchJson(target, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const timeoutMs = options.timeoutMs ?? 12000
  const maxBytes = options.maxBytes ?? 1_000_000
  const allowHttp = options.allowHttp ?? false
  const allowLan = options.allowLan ?? false
  let current = new URL(target)
  assertAllowed(current, allowHttp, allowLan)
  for (let hop = 0; hop <= 3; hop++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let response
    try {
      response = await fetchImpl(current.href, {
        redirect: 'manual',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
        headers: { accept: 'application/json' }
      })
    } catch (error) {
      if (error?.name === 'AbortError') throw new ProtocolError('timeout', 'O addon não respondeu a tempo.')
      throw new ProtocolError('network', 'O navegador não conseguiu acessar o addon. Verifique a conexão e a permissão CORS do servidor.')
    } finally {
      clearTimeout(timer)
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) throw new ProtocolError('redirect', 'Redirecionamento sem destino.')
      current = new URL(location, current)
      assertAllowed(current, allowHttp, allowLan)
      continue
    }
    if (!response.ok) throw new ProtocolError('http', `O addon respondeu com erro ${response.status}`)
    const length = Number(response.headers.get('content-length') || 0)
    if (length > maxBytes) throw new ProtocolError('too_large', 'Resposta do addon excede o limite.')
    const text = await response.text()
    if (text.length > maxBytes) throw new ProtocolError('too_large', 'Resposta do addon excede o limite.')
    try {
      return JSON.parse(text)
    } catch {
      throw new ProtocolError('json', 'O addon não retornou JSON válido.')
    }
  }
  throw new ProtocolError('redirect', 'Redirecionamentos demais.')
}

function assertAllowed(url, allowHttp, allowLan) {
  const local = isLoopback(url.hostname)
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:' && (local || allowLan))) {
    throw new ProtocolError('scheme', 'Somente HTTPS é aceito para addons.')
  }
  if (isBlockedHostname(url.hostname, { allowLan: allowLan || local })) {
    throw new ProtocolError('blocked_host', 'Destino de rede bloqueado.')
  }
}

function encodeExtra(extra) {
  if (!extra) return ''
  const parts = Object.entries(extra)
    .filter(([, value]) => value != null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
  return parts.join('&')
}

function normalizeResources(resources) {
  if (!Array.isArray(resources)) return []
  return resources.slice(0, LIMITS.resources).map((resource) => {
    if (typeof resource === 'string') return { name: resource, types: [], idPrefixes: [] }
    if (!resource || typeof resource.name !== 'string') {
      throw new ProtocolError('manifest_invalid', 'Recurso de manifesto inválido.')
    }
    return {
      name: resource.name,
      types: Array.isArray(resource.types) ? resource.types.filter((t) => typeof t === 'string') : [],
      idPrefixes: normalizePrefixes(resource.idPrefixes)
    }
  })
}

function normalizeCatalogs(catalogs) {
  if (!Array.isArray(catalogs)) return []
  return catalogs.slice(0, LIMITS.catalogs).map((catalog) => {
    if (!catalog || typeof catalog.type !== 'string' || typeof catalog.id !== 'string') {
      throw new ProtocolError('manifest_invalid', 'Catálogo do manifesto inválido.')
    }
    return {
      type: catalog.type,
      id: catalog.id,
      name: typeof catalog.name === 'string' ? catalog.name.slice(0, LIMITS.name) : catalog.id,
      extra: Array.isArray(catalog.extra) ? catalog.extra.filter((item) => item && typeof item.name === 'string').map((item) => ({ name: item.name })) : []
    }
  })
}

function normalizePrefixes(prefixes) {
  if (!Array.isArray(prefixes)) return []
  return prefixes.filter((prefix) => typeof prefix === 'string' && prefix.length <= 32).slice(0, 20)
}

function requiredString(value, field, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new ProtocolError('manifest_invalid', 'Manifesto inválido.')
  }
  return value.trim()
}

function isLoopback(hostname) {
  const host = hostname.toLowerCase()
  return host === 'localhost' || host === '127.0.0.1' || host === '::1'
}

function isIpv4(value) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(value)
}

function isBlockedIpv4(ip, allowLan) {
  const [a, b] = ip.split('.').map(Number)
  if ([a, b].some((part) => part > 255)) return true
  if (a === 127 || a === 0 || a === 10) return !allowLan
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return !allowLan
  if (a === 192 && b === 168) return !allowLan
  if (a === 100 && b >= 64 && b <= 127) return !allowLan
  return false
}

function isBlockedIpv6(host, allowLan) {
  if (host === '::1' || host === '::') return !allowLan
  if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) return !allowLan
  return false
}
