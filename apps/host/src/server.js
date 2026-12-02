import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { fetchJson, parseManifest } from '../../../packages/protocol/src/index.js'
import { decideRoute, extensionOf } from './media-router.js'
import { clearEngineCache, readEngineStatus, translateEngineError } from './stream-connector.js'
import { openLibrary } from './library.js'

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web')
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.avi': 'video/x-msvideo',
  '.ogv': 'video/ogg',
  '.srt': 'text/plain; charset=utf-8'
}

export function startHost(options = {}) {
  const library = options.library ?? openLibrary(options.libraryPath ?? defaultLibraryPath())
  const allowPrefix = options.allowPrefix ?? process.env.LUMUS_ALLOW_PATHS ?? ''
  const apiBase = options.apiBase ?? process.env.LUMUS_API_BASE ?? ''
  const server = http.createServer(async (req, res) => {
    try {
      if (!isLocal(req)) return send(res, 403, { code: 'forbidden', message: 'Origem não permitida.' })
      if (options.sessionToken && req.headers.authorization !== `Bearer ${options.sessionToken}`) {
        return send(res, 401, { code: 'unauthorized', message: 'Sessão local inválida.' })
      }
      const url = new URL(req.url, 'http://127.0.0.1')
      if (req.method === 'GET' && url.pathname === '/local/v1/state') {
        return send(res, 200, {
          apiBase,
          persistent: true,
          nativeDialog: options.nativeDialog ?? false,
          items: library.listItems().map(({ id, key, name, size, lastModified, favorite }) => ({ id, key, name, size, lastModified, favorite })),
          addons: library.listAddons().map(publicAddon),
          settings: library.readSettings()
        })
      }
      if (req.method === 'POST' && url.pathname === '/local/v1/pick') {
        const body = await readBody(req)
        const picked = await pickPaths(body.kind === 'folder' ? 'folder' : 'files')
        return send(res, 200, library.importFiles(picked.map((item) => ({ path: item }))))
      }
      if (req.method === 'POST' && url.pathname === '/local/v1/grants/import') {
        const body = await readBody(req)
        const keys = Object.keys(body)
        if (keys.some((key) => key !== 'paths' && key !== 'kind') || !Array.isArray(body.paths) || (body.kind !== 'files' && body.kind !== 'folder')) {
          return send(res, 400, { code: 'invalid', message: 'Pedido de importação inválido.' })
        }
        return send(res, 200, library.importGranted(body.paths, { kind: body.kind }))
      }
      if (req.method === 'POST' && url.pathname === '/local/v1/playback/resolve') {
        const body = await readBody(req)
        const settings = library.readSettings()
        let cacheFull = options.cacheFull === true
        if (body.fileId) {
          const item = library.getItem(String(body.fileId))
          if (!item) return send(res, 404, { code: 'not_found', message: 'Mídia não encontrada.' })
          return send(res, 200, decideRoute({ file: { id: item.id, ext: extensionOf(item.path) } }, routeContext(settings, cacheFull)))
        }
        return send(res, 200, decideRoute({ stream: body.stream }, routeContext(settings, cacheFull)))
      }
      if (req.method === 'POST' && url.pathname === '/local/v1/p2p/consent') {
        return send(res, 200, library.grantConsent())
      }
      if (req.method === 'DELETE' && url.pathname === '/local/v1/p2p/consent') {
        library.revokeConsent()
        return send(res, 204)
      }
      if (req.method === 'GET' && url.pathname === '/local/v1/engine') {
        const status = await readEngineStatus(options.engine?.baseUrl)
        return send(res, 200, status)
      }
      if (req.method === 'POST' && url.pathname === '/local/v1/engine/cache') {
        const result = await clearEngineCache(options.engine?.baseUrl)
        const status = result.code ? 409 : 200
        return send(res, status, result.code ? translateEngineError(result.code === 'cache_full' ? 507 : 0) : result)
      }
      if (req.method === 'POST' && url.pathname === '/local/v1/import') {
        const body = await readBody(req)
        const paths = Array.isArray(body.paths) ? body.paths : []
        return send(res, 200, library.importFiles(paths.map((item) => ({ path: item })), 'local', allowPrefix))
      }
      if (req.method === 'DELETE' && url.pathname.startsWith('/local/v1/items/')) {
        const id = decodeURIComponent(url.pathname.split('/').pop())
        const result = library.removeItem(id)
        return send(res, 200, { removed: result.removed, preserved: result.path })
      }
      if (req.method === 'PUT' && url.pathname === '/local/v1/progress') {
        const body = await readBody(req)
        library.saveProgress(String(body.ref || ''), Number(body.position) || 0, body.duration == null ? null : Number(body.duration))
        return send(res, 204)
      }
      if (req.method === 'GET' && url.pathname.startsWith('/local/v1/progress/')) {
        const ref = decodeURIComponent(url.pathname.slice('/local/v1/progress/'.length))
        return send(res, 200, library.getProgress(ref) || { position: 0 })
      }
      if (req.method === 'PUT' && url.pathname === '/local/v1/settings') {
        library.writeSettings(await readBody(req))
        return send(res, 204)
      }
      if (req.method === 'POST' && url.pathname === '/local/v1/addons') {
        const body = await readBody(req)
        const manifest = parseManifest(body.manifest, body.manifestUrl)
        return send(res, 200, { addons: library.saveAddon(manifest, body.manifestUrl).map(publicAddon) })
      }
      if (req.method === 'DELETE' && url.pathname.startsWith('/local/v1/addons/')) {
        library.removeAddon(decodeURIComponent(url.pathname.split('/').pop()))
        return send(res, 204)
      }
      if (req.method === 'POST' && url.pathname === '/local/v1/fetch') {
        const body = await readBody(req)
        const data = await fetchJson(body.url, { allowHttp: Boolean(options.allowHttp), allowLan: library.readSettings().consultasLan === true, timeoutMs: 12000 })
        return send(res, 200, data)
      }
      if (req.method === 'GET' && url.pathname.startsWith('/media/')) {
        const id = decodeURIComponent(url.pathname.slice('/media/'.length))
        const item = library.getItem(id)
        if (!item) return send(res, 404, { code: 'not_found', message: 'Mídia não encontrada.' })
        if (path.extname(item.path).toLowerCase() === '.mkv') return streamMkv(res, item.path)
        return streamFile(req, res, item.path)
      }
      if (req.method === 'GET') return serveStatic(res, url.pathname)
      return send(res, 404, { code: 'not_found', message: 'Rota não encontrada.' })
    } catch (error) {
      const status = error.code === 'manifest_invalid' || error.code === 'manifest_url' ? 400 : 500
      return send(res, status, { code: error.code || 'internal', message: error.message || 'Falha interna.' })
    }
  })
  const port = options.port ?? 0
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const address = server.address()
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        library,
        close: () => new Promise((done) => server.close(() => {
          library.close()
          done()
        }))
      })
    })
  })
}

function pickPaths(kind) {
  const script = kind === 'folder'
    ? `Add-Type -AssemblyName System.Windows.Forms
$d = New-Object System.Windows.Forms.FolderBrowserDialog
if ($d.ShowDialog() -eq 'OK') { Write-Output $d.SelectedPath }`
    : `Add-Type -AssemblyName System.Windows.Forms
$d = New-Object System.Windows.Forms.OpenFileDialog
$d.Multiselect = $true
$d.Filter = 'Vídeo|*.mp4;*.mkv;*.webm;*.mov;*.avi;*.m4v;*.ogv|Todos|*.*'
if ($d.ShowDialog() -eq 'OK') { $d.FileNames | ForEach-Object { Write-Output $_ } }`
  return new Promise((resolve) => {
    const child = spawn('powershell', ['-NoProfile', '-STA', '-Command', script], { windowsHide: false })
    const chunks = []
    child.stdout.on('data', (chunk) => chunks.push(chunk))
    child.on('close', () => {
      resolve(Buffer.concat(chunks).toString().split(/\r?\n/).map((line) => line.trim()).filter(Boolean))
    })
    child.on('error', () => resolve([]))
  })
}

function publicAddon(addon) {
  const { manifestUrl, manifest } = addon
  return { id: addon.id, name: addon.name, manifest, manifestUrl }
}

function defaultLibraryPath() {
  const base = process.env.LOCALAPPDATA || path.join(process.env.HOME || process.cwd(), '.local', 'share')
  return path.join(base, 'Lumus', 'library.sqlite')
}

function authorized(req) {
  if (!isLocal(req)) return false
  if (!options.sessionToken) return true
  return req.headers.authorization === `Bearer ${options.sessionToken}`
}

function routeContext(settings, cacheFull) {
  return { consentAt: settings.p2pConsentAt || null, engine: options.engine || null, cacheFull }
}

function isLocal(req) {
  const host = String(req.headers.host || '')
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return false
  const origin = req.headers.origin
  if (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) return false
  return true
}

function send(res, status, body) {
  if (status === 204) {
    res.writeHead(204)
    res.end()
    return
  }
  const payload = Buffer.from(JSON.stringify(body))
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': payload.length, 'cache-control': 'no-store' })
  res.end(payload)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 1_000_000) {
        reject(Object.assign(new Error('Corpo grande demais.'), { code: 'too_large' }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (!chunks.length) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString()))
      } catch {
        reject(Object.assign(new Error('JSON inválido.'), { code: 'json' }))
      }
    })
  })
}

function serveStatic(res, pathname) {
  const requested = pathname === '/' ? '/index.html' : pathname
  let decoded
  try {
    decoded = decodeURIComponent(requested)
  } catch {
    return send(res, 404, { code: 'not_found', message: 'Arquivo não encontrado.' })
  }
  const file = path.resolve(webRoot, `.${decoded}`)
  const relative = path.relative(webRoot, file)
  if (relative.startsWith('..') || path.isAbsolute(relative) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return send(res, 404, { code: 'not_found', message: 'Arquivo não encontrado.' })
  }
  const data = fs.readFileSync(file)
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'content-length': data.length, 'cache-control': 'no-store' })
  res.end(data)
}

let ffmpegReady
function hasFfmpeg() {
  if (ffmpegReady != null) return ffmpegReady
  const result = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', windowsHide: true })
  ffmpegReady = result.status === 0
  return ffmpegReady
}

function streamMkv(res, filePath) {
  if (!hasFfmpeg()) {
    return send(res, 415, { code: 'needs_adaptation', message: 'MKV exige adaptação. Esta instalação não redistribui o FFmpeg.' })
  }
  res.writeHead(200, { 'content-type': 'video/mp4', 'cache-control': 'no-store' })
  const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', filePath, '-c', 'copy', '-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', 'pipe:1'], { windowsHide: true })
  child.stdout.pipe(res)
  child.stderr.on('data', () => {})
  res.on('close', () => child.kill())
}

function streamFile(req, res, filePath) {
  const stat = fs.statSync(filePath)
  const type = TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream'
  const range = req.headers.range
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range)
    if (!match) {
      res.writeHead(416, { 'content-range': `bytes */${stat.size}` })
      res.end()
      return
    }
    const start = match[1] ? Number(match[1]) : 0
    const end = match[2] ? Number(match[2]) : stat.size - 1
    if (start > end || end >= stat.size) {
      res.writeHead(416, { 'content-range': `bytes */${stat.size}` })
      res.end()
      return
    }
    res.writeHead(206, {
      'content-type': type,
      'content-range': `bytes ${start}-${end}/${stat.size}`,
      'content-length': end - start + 1,
      'accept-ranges': 'bytes'
    })
    fs.createReadStream(filePath, { start, end }).pipe(res)
    return
  }
  res.writeHead(200, { 'content-type': type, 'content-length': stat.size, 'accept-ranges': 'bytes' })
  fs.createReadStream(filePath).pipe(res)
}

function openWindow(url) {
  const candidates = [
    path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe')
  ]
  const edge = candidates.find((item) => fs.existsSync(item))
  if (!edge) return
  import('node:child_process').then(({ spawn }) => {
    spawn(edge, [`--app=${url}`, '--new-window'], { detached: true, stdio: 'ignore' }).unref()
  })
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (invoked) {
  const port = Number(process.env.PORT || 47321)
  try {
    const host = await startHost({
      port,
      nativeDialog: process.env.LUMUS_NATIVE_DIALOG === '1',
      libraryPath: process.env.LUMUS_LIBRARY || undefined,
      allowPrefix: process.env.LUMUS_ALLOW_PATHS || '',
      apiBase: process.env.LUMUS_API_BASE || ''
    })
    console.log(`LUMUS_HOST_URL=${host.url}`)
    if (process.env.LUMUS_OPEN === '1') openWindow(host.url)
  } catch (error) {
    if (error?.code === 'EADDRINUSE' && process.env.LUMUS_OPEN === '1') openWindow(`http://127.0.0.1:${port}`)
    else throw error
  }
}
