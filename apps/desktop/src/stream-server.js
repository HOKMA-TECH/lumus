import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

const ENV_ALLOW = ['PATH', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'PATHEXT', 'COMSPEC', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA']

export function redactStreamLog(text) {
  return String(text || '')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redigido]')
    .replace(/[A-Za-z]:\\Users\\[^\\\s]+/g, '[usuario]')
    .replace(/\/home\/[^/\s]+/g, '[usuario]')
    .replace(/[a-f0-9]{40,}/gi, '[hash]')
}

export function isolatedEnv(dataDir, extra = {}) {
  const env = {}
  for (const key of ENV_ALLOW) {
    if (process.env[key]) env[key] = process.env[key]
  }
  env.LUMUS_STREAM_DATA = dataDir
  return { ...env, ...extra }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
    server.on('error', reject)
  })
}

export async function startStreamServer(options = {}) {
  const spawnImpl = options.spawnImpl ?? spawn
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const dataDir = options.dataDir
  fs.mkdirSync(dataDir, { recursive: true })
  const port = options.port ?? await freePort()
  const command = options.command
  const args = options.args ?? ['--no-tray', '--silent']
  const env = isolatedEnv(dataDir, { LUMUS_BIND: `127.0.0.1:${port}`, ...(options.env || {}) })
  let stderr = ''
  let child = null
  let restarts = 0
  let stopped = false

  function launch() {
    child = spawnImpl(command, [...args, `--bind=127.0.0.1:${port}`], {
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    child.stderr?.on('data', (chunk) => {
      stderr = redactStreamLog(`${stderr}${chunk}`).slice(-4000)
    })
    child.stdout?.on('data', () => {})
    return child
  }

  async function healthy() {
    const deadline = Date.now() + (options.readyTimeoutMs ?? 1500)
    while (Date.now() < deadline) {
      if (child.exitCode != null) return false
      try {
        const response = await fetchImpl(`http://127.0.0.1:${port}/heartbeat`, { signal: AbortSignal.timeout(200) })
        if (response.ok) return true
      } catch { /* ainda iniciando */ }
      await new Promise((resolve) => setTimeout(resolve, options.pollMs ?? 30))
    }
    return child.exitCode == null && options.assumeReady === true
  }

  async function startOnce() {
    launch()
    const ok = await healthy()
    if (ok) return
    if (restarts < 1 && !stopped) {
      restarts += 1
      try { child.kill() } catch { /* processo já encerrou */ }
      await startOnce()
      return
    }
    throw Object.assign(new Error('O motor de mídia não ficou pronto.'), { code: 'engine_unavailable', log: stderr })
  }

  await startOnce()
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    get log() { return stderr },
    get restarts() { return restarts },
    async restart() {
      await stopChild(child, options.killTimeoutMs ?? 200)
      restarts = 0
      await startOnce()
    },
    async stop() {
      stopped = true
      await stopChild(child, options.killTimeoutMs ?? 200)
    }
  }
}

function stopChild(child, timeoutMs) {
  if (!child || child.exitCode != null || child.killed) return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL') } catch { /* já encerrou */ }
    }, timeoutMs)
    child.once('exit', () => {
      clearTimeout(timer)
      resolve()
    })
    try { child.kill() } catch { resolve() }
  })
}

export function streamServerBinary(root) {
  const name = process.platform === 'win32' ? 'stream-server.exe' : 'stream-server'
  return path.join(root, 'dist', 'stream-server', name)
}
