import crypto from 'node:crypto'
import Fastify from 'fastify'
import { PRODUCTION_ARGON, hashPassword, hashSecret, opaqueToken, readAccess, signAccess, verifyPassword } from './crypto.js'
import { migrate } from './migrate.js'

const PREFERENCE_KEYS = new Set(['autoplay', 'consultasExternas', 'idioma'])

export function createMemoryMailer() {
  const messages = []
  return {
    messages,
    async send(message) {
      messages.push({ ...message, at: new Date().toISOString() })
    }
  }
}

export async function buildApp(options) {
  const config = {
    tokenSecret: options.tokenSecret ?? 'test-secret-test-secret-test-secret',
    argon: options.argon ?? PRODUCTION_ARGON,
    accessTtlSec: options.accessTtlSec ?? 900,
    refreshTtlMs: options.refreshTtlMs ?? 30 * 24 * 60 * 60 * 1000,
    authMax: options.authMax ?? 10,
    authWindowMs: options.authWindowMs ?? 15 * 60 * 1000,
    reuseGraceMs: options.reuseGraceMs ?? 5000,
    runMigrations: options.runMigrations ?? false
  }
  const db = options.db
  const mailer = options.mailer ?? createMemoryMailer()
  if (config.runMigrations) await migrate(db, options.migrationsDir)

  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 32 * 1024,
    genReqId: (req) => req.headers['x-request-id'] || crypto.randomUUID()
  })
  app.decorate('db', db)
  app.decorate('mailer', mailer)
  const hits = new Map()
  let refreshGate = Promise.resolve()

  function requestId(req) {
    return req.id
  }

  function fail(reply, status, code, message, req) {
    return reply.code(status).send({ code, message, requestId: requestId(req) })
  }

  function limited(req, bucket) {
    const now = Date.now()
    const forwarded = req.socket?.remoteAddress === '127.0.0.1' && typeof req.headers['cf-connecting-ip'] === 'string' ? req.headers['cf-connecting-ip'] : req.ip
    const key = `${bucket}:${forwarded}`
    const recent = (hits.get(key) || []).filter((stamp) => now - stamp < config.authWindowMs)
    if (recent.length >= config.authMax) return true
    recent.push(now)
    hits.set(key, recent)
    return false
  }

  async function audit(subjectId, eventType, req) {
    await db.query(
      'INSERT INTO audit_events (id, subject_id, event_type, request_id) VALUES ($1,$2,$3,$4)',
      [crypto.randomUUID(), subjectId, eventType, requestId(req)]
    )
  }

  async function userByEmail(email) {
    const { rows } = await db.query('SELECT * FROM users WHERE email_normalizado = $1', [email])
    return rows[0] || null
  }

  function normalizeEmail(value) {
    if (typeof value !== 'string') return null
    const email = value.trim().toLowerCase()
    if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return null
    return email
  }

  function normalizeName(value) {
    if (typeof value !== 'string') return null
    const nome = value.trim()
    if (nome.length < 1 || nome.length > 80) return null
    return nome
  }

  function normalizePassword(value) {
    if (typeof value !== 'string' || value.length < 10 || value.length > 200) return null
    return value
  }

  async function issue(user, device, familyId = crypto.randomUUID()) {
    const refresh = opaqueToken()
    const sessionId = crypto.randomUUID()
    const expires = new Date(Date.now() + config.refreshTtlMs)
    await db.query(
      `INSERT INTO sessions (id, user_id, device_label, family_id, refresh_hash, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [sessionId, user.id, device, familyId, hashSecret(refresh), expires.toISOString()]
    )
    const accessToken = signAccess({ sid: sessionId, exp: Math.floor(Date.now() / 1000) + config.accessTtlSec }, config.tokenSecret)
    return { accessToken, refreshToken: refresh, expiresIn: config.accessTtlSec }
  }

  async function authUser(req, reply) {
    const header = req.headers.authorization || ''
    if (!header.startsWith('Bearer ')) {
      await fail(reply, 401, 'unauthorized', 'Sessão inválida.', req)
      return null
    }
    const payload = readAccess(header.slice(7), config.tokenSecret)
    if (!payload) {
      await fail(reply, 401, 'unauthorized', 'Sessão inválida.', req)
      return null
    }
    const { rows } = await db.query('SELECT * FROM sessions WHERE id = $1', [payload.sid])
    const session = rows[0]
    if (!session || session.revoked_at || new Date(session.expires_at).getTime() <= Date.now()) {
      await fail(reply, 401, 'unauthorized', 'Sessão inválida.', req)
      return null
    }
    const users = await db.query('SELECT * FROM users WHERE id = $1', [session.user_id])
    const user = users.rows[0]
    if (!user) {
      await fail(reply, 401, 'unauthorized', 'Sessão inválida.', req)
      return null
    }
    return { user, session }
  }

  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin
    if (typeof origin === 'string' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {
      reply.header('access-control-allow-origin', origin)
      reply.header('access-control-allow-headers', 'authorization, content-type')
      reply.header('access-control-allow-methods', 'GET,POST,PATCH,DELETE,OPTIONS')
      reply.header('vary', 'Origin')
    }
    if (req.method === 'OPTIONS') return reply.code(204).send()
  })

  app.setErrorHandler((error, req, reply) => {
    if (error.validation) return fail(reply, 400, 'validation', 'Dados inválidos.', req)
    req.log?.error?.({ err: error, requestId: requestId(req) })
    return fail(reply, error.statusCode || 500, 'internal', 'Falha interna.', req)
  })

  app.get('/v1/health/live', async () => ({ status: 'live' }))
  app.get('/health/live', async () => ({ status: 'live' }))
  app.get('/v1/health/ready', async (req, reply) => {
    try {
      await db.query('SELECT 1 AS ok')
      return { status: 'ready' }
    } catch {
      return reply.code(503).send({ code: 'not_ready', message: 'Banco indisponível.', requestId: requestId(req) })
    }
  })
  app.get('/health/ready', async (req, reply) => app.inject({ method: 'GET', url: '/v1/health/ready', headers: { 'x-request-id': requestId(req) } }).then((res) => reply.code(res.statusCode).send(res.json())))

  app.post('/v1/auth/register', async (req, reply) => {
    if (limited(req, 'register')) return fail(reply, 429, 'rate_limited', 'Muitas tentativas. Aguarde para tentar de novo.', req)
    const email = normalizeEmail(req.body?.email)
    const senha = normalizePassword(req.body?.senha)
    const nome = normalizeName(req.body?.nome)
    if (!email || !senha || !nome) return fail(reply, 400, 'validation', 'Informe nome, e-mail e uma senha com pelo menos 10 caracteres.', req)
    const existing = await userByEmail(email)
    if (!existing) {
      const id = crypto.randomUUID()
      const passwordHash = await hashPassword(senha, config.argon)
      await db.query(
        'INSERT INTO users (id, email_normalizado, password_hash, nome) VALUES ($1,$2,$3,$4)',
        [id, email, passwordHash, nome]
      )
      await db.query('INSERT INTO preferences (user_id, settings) VALUES ($1, $2::jsonb)', [id, JSON.stringify({ autoplay: false, consultasExternas: true, idioma: 'pt-BR' })])
      const token = opaqueToken()
      await db.query(
        'INSERT INTO action_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1,$2,$3,$4)',
        [hashSecret(token), id, 'verify', new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()]
      )
      await mailer.send({ to: email, subject: 'Confirme seu acesso ao Lumus', text: `Use este código único para confirmar o Lumus: ${token}` })
      await audit(id, 'register', req)
    }
    return reply.code(202).send({ status: 'accepted' })
  })

  app.post('/v1/auth/verify', async (req, reply) => {
    const token = typeof req.body?.token === 'string' ? req.body.token : ''
    const { rows } = await db.query(
      `SELECT * FROM action_tokens WHERE token_hash = $1 AND purpose = 'verify' AND used_at IS NULL AND expires_at > now()`,
      [hashSecret(token)]
    )
    const row = rows[0]
    if (!row) return fail(reply, 400, 'token_invalid', 'Código inválido ou expirado.', req)
    await db.query('UPDATE action_tokens SET used_at = now() WHERE token_hash = $1', [row.token_hash])
    await db.query('UPDATE users SET verified_at = now() WHERE id = $1 AND verified_at IS NULL', [row.user_id])
    await audit(row.user_id, 'verify', req)
    return reply.code(204).send()
  })

  app.post('/v1/auth/login', async (req, reply) => {
    if (limited(req, 'login')) return fail(reply, 429, 'rate_limited', 'Muitas tentativas. Aguarde para tentar de novo.', req)
    const email = normalizeEmail(req.body?.email)
    const senha = typeof req.body?.senha === 'string' ? req.body.senha : ''
    const device = normalizeName(req.body?.nomeDispositivo || 'Este dispositivo') || 'Este dispositivo'
    if (!email || !senha) return fail(reply, 400, 'validation', 'Informe e-mail e senha.', req)
    const user = await userByEmail(email)
    if (!user || !(await verifyPassword(senha, user.password_hash, config.argon))) {
      return fail(reply, 401, 'unauthorized', 'Sessão inválida.', req)
    }
    if (!user.verified_at) return fail(reply, 403, 'forbidden', 'Confirme o e-mail antes de entrar.', req)
    const tokens = await issue(user, device)
    await audit(user.id, 'login', req)
    return tokens
  })

  app.post('/v1/auth/refresh', async (req, reply) => {
    const token = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : ''
    if (!token) return fail(reply, 400, 'validation', 'Informe o token de renovação.', req)
    const run = refreshGate.then(() => rotate(token, req, reply))
    refreshGate = run.then(() => undefined, () => undefined)
    return run
  })

  async function rotate(token, req, reply) {
    await db.exec('BEGIN')
    try {
      const hash = hashSecret(token)
      const found = await db.query('SELECT * FROM sessions WHERE refresh_hash = $1 FOR UPDATE', [hash])
      const session = found.rows[0]
      if (session && !session.revoked_at && new Date(session.expires_at).getTime() > Date.now()) {
        const next = opaqueToken()
        await db.query('INSERT INTO consumed_refresh (token_hash, family_id) VALUES ($1,$2)', [hash, session.family_id])
        await db.query('UPDATE sessions SET refresh_hash = $1, expires_at = $2 WHERE id = $3', [
          hashSecret(next),
          new Date(Date.now() + config.refreshTtlMs).toISOString(),
          session.id
        ])
        await db.exec('COMMIT')
        const accessToken = signAccess({ sid: session.id, exp: Math.floor(Date.now() / 1000) + config.accessTtlSec }, config.tokenSecret)
        return { accessToken, refreshToken: next, expiresIn: config.accessTtlSec }
      }
      const consumed = await db.query('SELECT * FROM consumed_refresh WHERE token_hash = $1', [hash])
      if (consumed.rows[0]) {
        const age = Date.now() - new Date(consumed.rows[0].consumed_at).getTime()
        if (age > config.reuseGraceMs) {
          await db.query('UPDATE sessions SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL', [consumed.rows[0].family_id])
          await audit(session?.user_id ?? null, 'refresh_reuse', req)
        }
        await db.exec('COMMIT')
        return fail(reply, 401, 'refresh_reused', 'Sessão inválida.', req)
      }
      await db.exec('COMMIT')
      return fail(reply, 401, 'unauthorized', 'Sessão inválida.', req)
    } catch (error) {
      await db.exec('ROLLBACK')
      throw error
    }
  }

  app.post('/v1/auth/logout', async (req, reply) => {
    const token = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : ''
    if (token) {
      const { rows } = await db.query('SELECT * FROM sessions WHERE refresh_hash = $1', [hashSecret(token)])
      if (rows[0] && !rows[0].revoked_at) {
        await db.query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [rows[0].id])
        await audit(rows[0].user_id, 'logout', req)
      }
    }
    return reply.code(204).send()
  })

  app.post('/v1/auth/forgot', async (req, reply) => {
    if (limited(req, 'forgot')) return fail(reply, 429, 'rate_limited', 'Muitas tentativas. Aguarde para tentar de novo.', req)
    const email = normalizeEmail(req.body?.email)
    if (!email) return fail(reply, 400, 'validation', 'Informe um e-mail válido.', req)
    const user = await userByEmail(email)
    if (user) {
      const token = opaqueToken()
      await db.query(
        'INSERT INTO action_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1,$2,$3,$4)',
        [hashSecret(token), user.id, 'reset', new Date(Date.now() + 60 * 60 * 1000).toISOString()]
      )
      await mailer.send({ to: email, subject: 'Recuperação de acesso do Lumus', text: `Use este código único para definir uma nova senha: ${token}` })
      await audit(user.id, 'forgot', req)
    }
    return reply.code(202).send({ status: 'accepted' })
  })

  app.post('/v1/auth/reset', async (req, reply) => {
    const token = typeof req.body?.token === 'string' ? req.body.token : ''
    const senha = normalizePassword(req.body?.novaSenha)
    if (!senha) return fail(reply, 400, 'validation', 'A nova senha precisa ter pelo menos 10 caracteres.', req)
    const { rows } = await db.query(
      `SELECT * FROM action_tokens WHERE token_hash = $1 AND purpose = 'reset' AND used_at IS NULL AND expires_at > now()`,
      [hashSecret(token)]
    )
    const row = rows[0]
    if (!row) return fail(reply, 400, 'token_invalid', 'Código inválido ou expirado.', req)
    await db.query('UPDATE action_tokens SET used_at = now() WHERE token_hash = $1', [row.token_hash])
    await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [await hashPassword(senha, config.argon), row.user_id])
    await db.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [row.user_id])
    await audit(row.user_id, 'reset', req)
    return reply.code(204).send()
  })

  app.get('/v1/me', async (req, reply) => {
    const auth = await authUser(req, reply)
    if (!auth) return
    const prefs = await db.query('SELECT settings FROM preferences WHERE user_id = $1', [auth.user.id])
    return {
      id: auth.user.id,
      email: auth.user.email_normalizado,
      nome: auth.user.nome,
      verifiedAt: auth.user.verified_at,
      preferencias: prefs.rows[0]?.settings ?? {}
    }
  })

  app.patch('/v1/me', async (req, reply) => {
    const auth = await authUser(req, reply)
    if (!auth) return
    if (req.body?.nome != null) {
      const nome = normalizeName(req.body.nome)
      if (!nome) return fail(reply, 400, 'validation', 'Nome inválido.', req)
      await db.query('UPDATE users SET nome = $1 WHERE id = $2', [nome, auth.user.id])
    }
    if (req.body?.preferencias != null) {
      if (!req.body.preferencias || typeof req.body.preferencias !== 'object' || Array.isArray(req.body.preferencias)) {
        return fail(reply, 400, 'validation', 'Preferências inválidas.', req)
      }
      const unknown = Object.keys(req.body.preferencias).filter((key) => !PREFERENCE_KEYS.has(key))
      if (unknown.length) return fail(reply, 400, 'validation', 'Preferência não permitida.', req)
      const current = await db.query('SELECT settings FROM preferences WHERE user_id = $1', [auth.user.id])
      const settings = { ...(current.rows[0]?.settings ?? {}), ...req.body.preferencias }
      await db.query(
        `INSERT INTO preferences (user_id, settings, updated_at) VALUES ($1, $2::jsonb, now())
         ON CONFLICT (user_id) DO UPDATE SET settings = EXCLUDED.settings, updated_at = now()`,
        [auth.user.id, JSON.stringify(settings)]
      )
    }
    const fresh = await db.query('SELECT id, email_normalizado, nome, verified_at FROM users WHERE id = $1', [auth.user.id])
    const prefs = await db.query('SELECT settings FROM preferences WHERE user_id = $1', [auth.user.id])
    return {
      id: fresh.rows[0].id,
      email: fresh.rows[0].email_normalizado,
      nome: fresh.rows[0].nome,
      verifiedAt: fresh.rows[0].verified_at,
      preferencias: prefs.rows[0]?.settings ?? {}
    }
  })

  app.get('/v1/sessions', async (req, reply) => {
    const auth = await authUser(req, reply)
    if (!auth) return
    const { rows } = await db.query(
      `SELECT id, device_label, created_at, expires_at, revoked_at FROM sessions
       WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
      [auth.user.id]
    )
    return {
      sessions: rows.map((row) => ({
        id: row.id,
        dispositivo: row.device_label,
        criadoEm: row.created_at,
        expiraEm: row.expires_at,
        revogadaEm: row.revoked_at
      }))
    }
  })

  app.delete('/v1/sessions/:id', async (req, reply) => {
    const auth = await authUser(req, reply)
    if (!auth) return
    const { rows } = await db.query('SELECT id FROM sessions WHERE id = $1 AND user_id = $2', [req.params.id, auth.user.id])
    if (!rows[0]) return fail(reply, 404, 'not_found', 'Sessão não encontrada.', req)
    await db.query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [req.params.id])
    await audit(auth.user.id, 'session_revoke', req)
    return reply.code(204).send()
  })

  app.post('/v1/privacy/export', async (req, reply) => {
    const auth = await authUser(req, reply)
    if (!auth) return
    const id = crypto.randomUUID()
    const user = auth.user
    const prefs = await db.query('SELECT settings FROM preferences WHERE user_id = $1', [user.id])
    const sessions = await db.query(
      'SELECT id, device_label, created_at, expires_at, revoked_at FROM sessions WHERE user_id = $1',
      [user.id]
    )
    const result = {
      usuario: { id: user.id, email: user.email_normalizado, nome: user.nome, verificadoEm: user.verified_at },
      preferencias: prefs.rows[0]?.settings ?? {},
      sessoes: sessions.rows
    }
    await db.query(
      `INSERT INTO privacy_jobs (id, user_id, status, type, result, expires_at) VALUES ($1,$2,'ready','export',$3::jsonb,$4)`,
      [id, user.id, JSON.stringify(result), new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()]
    )
    await audit(user.id, 'export_requested', req)
    return reply.code(202).send({ id })
  })

  app.get('/v1/privacy/export/:id', async (req, reply) => {
    const auth = await authUser(req, reply)
    if (!auth) return
    await db.query(`UPDATE privacy_jobs SET status = 'expired', result = NULL WHERE user_id = $1 AND expires_at < now() AND status = 'ready'`, [auth.user.id])
    const { rows } = await db.query('SELECT * FROM privacy_jobs WHERE id = $1 AND user_id = $2', [req.params.id, auth.user.id])
    if (!rows[0]) return fail(reply, 404, 'not_found', 'Exportação não encontrada.', req)
    return {
      id: rows[0].id,
      status: rows[0].status,
      type: rows[0].type,
      download: rows[0].status === 'ready' ? rows[0].result : null
    }
  })

  app.delete('/v1/me', async (req, reply) => {
    const auth = await authUser(req, reply)
    if (!auth) return
    const senha = typeof req.body?.senha === 'string' ? req.body.senha : ''
    if (!(await verifyPassword(senha, auth.user.password_hash, config.argon))) {
      return fail(reply, 403, 'forbidden', 'Confirme a senha para excluir a conta.', req)
    }
    const protocol = crypto.randomUUID()
    await db.query(
      'INSERT INTO audit_events (id, subject_id, event_type, request_id) VALUES ($1,$2,$3,$4)',
      [protocol, auth.user.id, 'account_delete', requestId(req)]
    )
    await db.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [auth.user.id])
    await db.query('UPDATE audit_events SET subject_id = NULL WHERE subject_id = $1', [auth.user.id])
    await db.query('DELETE FROM users WHERE id = $1', [auth.user.id])
    return reply.code(202).send({ protocol })
  })

  return app
}
