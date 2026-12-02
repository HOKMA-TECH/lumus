export function createAccountSession({ vault, apiBase, fetchImpl }) {
  let accessToken = ''
  let refreshPromise = null

  async function request(pathname, options = {}) {
    const headers = { 'content-type': 'application/json', ...(options.headers || {}) }
    if (options.token) headers.authorization = `Bearer ${options.token}`
    const response = await fetchImpl(`${apiBase}${pathname}`, {
      method: options.method || (options.body ? 'POST' : 'GET'),
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    })
    const data = response.status === 204 ? {} : await response.json()
    return { ok: response.ok, status: response.status, data }
  }

  async function refresh() {
    if (refreshPromise) return refreshPromise
    refreshPromise = (async () => {
      const refreshToken = vault.get('refresh')
      if (!refreshToken) throw Object.assign(new Error('Sessão ausente.'), { code: 'session' })
      const result = await request('/v1/auth/refresh', { body: { refreshToken } })
      if (!result.ok) {
        vault.delete('refresh')
        accessToken = ''
        throw Object.assign(new Error(result.data.message || 'Sessão encerrada.'), { code: 'session' })
      }
      vault.set('refresh', result.data.refreshToken)
      accessToken = result.data.accessToken
      return accessToken
    })().finally(() => {
      refreshPromise = null
    })
    return refreshPromise
  }

  async function withAccess(pathname, options = {}, retried = false) {
    if (!accessToken) await refresh()
    const result = await request(pathname, { ...options, token: accessToken })
    if (result.status === 401 && !retried) {
      accessToken = ''
      await refresh()
      return withAccess(pathname, options, true)
    }
    return result
  }

  return {
    async login({ email, senha, nome }) {
      const created = nome
        ? await request('/v1/auth/register', { body: { email, senha, nome } })
        : { ok: true, data: {} }
      if (nome && !created.ok && created.status !== 202) {
        throw Object.assign(new Error(created.data.message || 'Não foi possível criar a conta.'), { code: 'account' })
      }
      const result = await request('/v1/auth/login', { body: { email, senha, nomeDispositivo: 'Lumus Windows' } })
      if (!result.ok) throw Object.assign(new Error(result.data.message || 'Não foi possível entrar.'), { code: 'account' })
      vault.set('refresh', result.data.refreshToken)
      accessToken = result.data.accessToken
      const me = await request('/v1/me', { token: accessToken })
      return { nome: me.data.nome, email: me.data.email }
    },
    async logout() {
      const refreshToken = vault.get('refresh')
      if (refreshToken) await request('/v1/auth/logout', { body: { refreshToken } }).catch(() => {})
      vault.delete('refresh')
      accessToken = ''
      return { visitor: true }
    },
    async profile() {
      if (!vault.get('refresh') && !accessToken) return { visitor: true }
      const result = await withAccess('/v1/me')
      if (!result.ok) return { visitor: true }
      return { nome: result.data.nome, email: result.data.email }
    },
    refresh,
    withAccess
  }
}
