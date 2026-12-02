import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { PRELOAD_API } from '../src/contract.js'
import { createIpcHandlers } from '../src/main.js'
import { createNativeDialogs } from '../src/native-dialogs.js'
import { createVault } from '../src/vault.js'
import { browserWindowOptions } from '../src/window-options.js'

test('cancelled native selection preserves state', async () => {
  const picker = createNativeDialogs({ showOpenDialog: async () => ({ canceled: true, filePaths: [] }) })
  assert.deepEqual(await picker.pickFiles(), [])
  assert.deepEqual(await picker.pickFolder(), [])
})

test('files and folders return canonical paths', async () => {
  const picker = createNativeDialogs({
    showOpenDialog: async (options) => ({
      canceled: false,
      filePaths: options.properties.includes('openDirectory') ? ['C:/videos'] : ['C:/videos/a.mp4']
    })
  })
  assert.deepEqual(await picker.pickFiles(), [path.resolve('C:/videos/a.mp4')])
  assert.deepEqual(await picker.pickFolder(), [path.resolve('C:/videos')])
})

test('vault stores ciphertext and the preload surface stays narrow', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumus-vault-'))
  const file = path.join(dir, 'vault.json')
  const vault = createVault({
    file,
    safeStorage: {
      encryptString: (value) => Buffer.from(`enc:${value}`),
      decryptString: (buffer) => Buffer.from(buffer).toString().slice(4)
    }
  })
  vault.set('refresh', 'segredo-plano')
  const raw = fs.readFileSync(file, 'utf8')
  assert.equal(raw.includes('segredo-plano'), false)
  assert.equal(vault.get('refresh'), 'segredo-plano')
  const preload = fs.readFileSync(path.join(import.meta.dirname, '../src/preload.js'), 'utf8')
  const contract = fs.readFileSync(path.join(import.meta.dirname, '../src/contract.js'), 'utf8')
  for (const name of PRELOAD_API) assert.match(contract, new RegExp(name))
  assert.match(preload, /PRELOAD_API/)
  assert.match(preload, /contextBridge/)
  const options = browserWindowOptions('preload.js')
  assert.equal(options.webPreferences.nodeIntegration, false)
  assert.equal(options.webPreferences.contextIsolation, true)
  assert.equal(options.webPreferences.sandbox, true)
  const handlers = createIpcHandlers({
    dialogs: { pickFiles: async () => [], pickFolder: async () => [] },
    vault,
    accounts: { login: async () => ({}), logout: async () => ({}), profile: async () => ({ visitor: true }) }
  })
  return assert.rejects(() => handlers('shell', {}), /Canal não permitido/)
})
