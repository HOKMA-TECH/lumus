import fs from 'node:fs'
import path from 'node:path'

export function createVault({ safeStorage, file, fsImpl = fs }) {
  fsImpl.mkdirSync(path.dirname(file), { recursive: true })
  function read() {
    if (!fsImpl.existsSync(file)) return {}
    return JSON.parse(fsImpl.readFileSync(file, 'utf8'))
  }
  function write(store) {
    fsImpl.writeFileSync(file, JSON.stringify(store), { encoding: 'utf8', mode: 0o600 })
  }
  return {
    set(key, value) {
      if (typeof key !== 'string' || typeof value !== 'string') {
        throw Object.assign(new Error('Valor do cofre inválido.'), { code: 'vault' })
      }
      const cipher = safeStorage.encryptString(value)
      const store = read()
      store[key] = Buffer.from(cipher).toString('base64')
      write(store)
    },
    get(key) {
      const encoded = read()[key]
      if (!encoded) return null
      return safeStorage.decryptString(Buffer.from(encoded, 'base64'))
    },
    delete(key) {
      const store = read()
      delete store[key]
      write(store)
    }
  }
}
