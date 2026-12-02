import path from 'node:path'
import { classifyStream } from '../../../packages/protocol/src/index.js'

const DIRECT = new Set(['.mp4', '.webm', '.mov', '.m4v', '.ogv', '.avi'])
const HASH = /^[a-f0-9]{40}$|^[a-f0-9]{64}$/

export function decideRoute(input, context = {}) {
  if (context.cacheFull) return { kind: 'unsupported', reason: 'cache_full' }
  if (input?.file?.id) {
    const ext = String(input.file.ext || '').toLowerCase()
    if (DIRECT.has(ext)) return { kind: 'direct', url: `/media/${encodeURIComponent(input.file.id)}` }
    if (ext === '.mkv' || ext === '.m3u8') {
      if (!context.engine?.baseUrl) return { kind: 'unsupported', reason: 'engine_unavailable' }
      return { kind: 'engine', url: engineUrl(context.engine.baseUrl, `local/${encodeURIComponent(input.file.id)}`) }
    }
    return { kind: 'unsupported', reason: 'Formato não suportado neste reprodutor.' }
  }
  const stream = input?.stream
  if (typeof stream?.url === 'string' && /\.m3u8?($|\?)/i.test(stream.url)) {
    if (!context.engine?.baseUrl) return { kind: 'unsupported', reason: 'engine_unavailable' }
    return { kind: 'engine', url: engineUrl(context.engine.baseUrl, `proxy/?d=${encodeURIComponent(stream.url)}`) }
  }
  const classified = classifyStream(stream, { allowHttp: true })
  if (classified.kind === 'https' || classified.kind === 'http-local') {
    return { kind: 'direct', url: classified.url }
  }
  if (classified.kind === 'infohash') {
    const infoHash = String(classified.infoHash || '').toLowerCase()
    const fileIdx = Number.isInteger(classified.fileIdx) ? classified.fileIdx : 0
    if (!HASH.test(infoHash) || fileIdx < 0 || fileIdx > 65535) {
      return { kind: 'unsupported', reason: 'Identificador torrent inválido.' }
    }
    if (!context.consentAt) {
      return { kind: 'consent', details: { infoHash, fileIdx, reason: classified.reason } }
    }
    if (!context.engine?.baseUrl) return { kind: 'unsupported', reason: 'engine_unavailable' }
    return { kind: 'engine', url: engineUrl(context.engine.baseUrl, `${infoHash}/${fileIdx}`) }
  }
  return { kind: 'unsupported', reason: classified.reason || 'Sem fonte reproduzível neste reprodutor.' }
}

function engineUrl(base, suffix) {
  const url = new URL(suffix, base.endsWith('/') ? base : `${base}/`)
  if (url.protocol !== 'http:' || !/^(127\.0\.0\.1|localhost)$/.test(url.hostname)) {
    throw Object.assign(new Error('Motor fora do loopback.'), { code: 'engine' })
  }
  if (/[A-Za-z]:\\|\/Users\/|\/home\//.test(url.pathname)) {
    throw Object.assign(new Error('Caminho local na URL do motor.'), { code: 'engine' })
  }
  return url.href
}

export function extensionOf(filePath) {
  return path.extname(filePath || '').toLowerCase()
}
