import assert from 'node:assert/strict'
import test from 'node:test'
import { createAccountSession } from '../src/account-session.js'

function json(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  }
}

test('refresh collapses to one request and the renderer never receives it', async () => {
  const store = {}
  const vault = {
    set(key, value) { store[key] = value },
    get(key) { return store[key] ?? null },
    delete(key) { delete store[key] }
  }
  let refreshCalls = 0
  const fetchImpl = async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : {}
    if (url.endsWith('/v1/auth/login')) return json({ accessToken: 'access-1', refreshToken: 'refresh-1', nome: 'Ada' })
    if (url.endsWith('/v1/me')) return json({ nome: 'Ada', email: 'ada@example.com' })
    if (url.endsWith('/v1/auth/refresh')) {
      refreshCalls += 1
      await new Promise((resolve) => setTimeout(resolve, 40))
      return json({ accessToken: 'access-2', refreshToken: 'refresh-2' })
    }
    if (url.endsWith('/v1/auth/logout')) return json({}, 204)
    return json({ message: 'não encontrado' }, 404)
  }
  const session = createAccountSession({ vault, apiBase: 'http://api.local', fetchImpl })
  const profile = await session.login({ email: 'ada@example.com', senha: 'senha-segura' })
  assert.equal(profile.refreshToken, undefined)
  assert.equal(store.refresh, 'refresh-1')
  store.refresh = 'refresh-1'
  const first = session.refresh()
  const second = session.refresh()
  await Promise.all([first, second])
  assert.equal(refreshCalls, 1)
  assert.equal(store.refresh, 'refresh-2')
  await session.logout()
  assert.equal(store.refresh, undefined)
})
