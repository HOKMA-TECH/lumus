import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { PRELOAD_API } from './contract.js'
import { createNativeDialogs } from './native-dialogs.js'
import { createVault } from './vault.js'
import { attachGuards, browserWindowOptions } from './window-options.js'

const ALLOWED = new Set(PRELOAD_API)

export function createIpcHandlers(deps) {
  return async function handle(channel, payload) {
    if (!ALLOWED.has(channel)) throw Object.assign(new Error('Canal não permitido.'), { code: 'channel' })
    if (channel === 'pickFiles') return deps.dialogs.pickFiles()
    if (channel === 'pickFolder') return deps.dialogs.pickFolder()
    if (channel === 'vaultGet') return deps.vault.get(String(payload || ''))
    if (channel === 'vaultSet') {
      deps.vault.set(String(payload?.key || ''), String(payload?.value || ''))
      return true
    }
    if (channel === 'runtimeInfo') {
      return { product: 'Lumus', version: '0.1.0-rc.1', platform: process.platform, visitor: true }
    }
    if (channel === 'login') return deps.accounts.login(payload || {})
    if (channel === 'logout') return deps.accounts.logout()
    if (channel === 'profile') return deps.accounts.profile()
    throw Object.assign(new Error('Canal não permitido.'), { code: 'channel' })
  }
}

export function serializable(value) {
  return JSON.parse(JSON.stringify(value))
}

export { browserWindowOptions, attachGuards }

async function boot() {
  const electron = await import('electron')
  const { app, BrowserWindow, ipcMain, dialog, safeStorage, session } = electron
  const devHost = path.resolve(import.meta.dirname, '../../host/src/server.js')
  const packedHost = path.join(process.resourcesPath || '', 'app-mirror', 'apps', 'host', 'src', 'server.js')
  const hostEntry = fs.existsSync(devHost) ? devHost : packedHost
  const { startHost } = await import(pathToFileURL(hostEntry).href)
  const { startStreamServer } = await import('./stream-server.js')
  const { createAccountSession } = await import('./account-session.js')

  const sessionToken = crypto.randomBytes(32).toString('base64url')
  const userData = app.getPath('userData')
  const vault = createVault({ safeStorage, file: path.join(userData, 'vault.json') })
  const dialogs = createNativeDialogs({ showOpenDialog: (options) => dialog.showOpenDialog(options) })
  let engine = null
  const binary = process.env.LUMUS_STREAM_SERVER
  if (binary && fs.existsSync(binary)) {
    engine = await startStreamServer({
      command: binary,
      dataDir: path.join(userData, 'stream-server')
    })
  }
  const host = await startHost({
    sessionToken,
    libraryPath: path.join(userData, 'library.sqlite'),
    engine: engine ? { baseUrl: engine.baseUrl } : null,
    apiBase: process.env.LUMUS_API_BASE || ''
  })
  const accounts = createAccountSession({
    vault,
    apiBase: process.env.LUMUS_API_BASE || '',
    fetchImpl: globalThis.fetch
  })
  const handle = createIpcHandlers({ dialogs, vault, accounts })

  function installAuth() {
    session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['http://127.0.0.1/*'] }, (details, callback) => {
      const headers = { ...details.requestHeaders, Authorization: `Bearer ${sessionToken}` }
      callback({ requestHeaders: headers })
    })
  }

  async function open() {
    installAuth()
    const windowHandle = new BrowserWindow(browserWindowOptions(path.join(import.meta.dirname, 'preload.js')))
    attachGuards(windowHandle)
    await windowHandle.loadURL(host.url)
  }

  for (const channel of PRELOAD_API) {
    ipcMain.handle(channel, async (_event, payload) => serializable(await handle(channel, payload)))
  }

  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', async (event) => {
    event.preventDefault()
    await engine?.stop?.()
    await host.close()
    app.exit(0)
  })
  await app.whenReady()
  await open()
}

const invoked = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
if (invoked && process.versions.electron) {
  boot().catch((error) => {
    console.error(error?.code || 'desktop_failed')
    process.exit(1)
  })
}
