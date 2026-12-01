import assert from 'node:assert/strict'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { buildApp, createMemoryMailer } from '../src/app.js'
import { PRODUCTION_ARGON } from '../src/crypto.js'

const argon = { memorySize: 256, iterations: 1, parallelism: 1 }

async function setup() {
  const pg = new PGlite()
  const db = {
    query: (text, params = []) => pg.query(text, params),
    exec: (text) => pg.exec(text)
  }
  const mailer = createMemoryMailer()
  const app = await buildApp({ db, mailer, argon, tokenSecret: 'test-secret-test-secret-test-secret-32', runMigrations: true, authMax: 20 })
  return { app, mailer, db }
}

async function verifiedUser(app, mailer, email = 'ada@example.com') {
  const created = await app.inject({ method: 'POST', url: '/v1/auth/register', payload: { email, senha: 'senha-segura', nome: 'Ada' } })
  assert.equal(created.statusCode, 202)
  const token = mailer.messages.at(-1).text.split(': ').pop()
  const verified = await app.inject({ method: 'POST', url: '/v1/auth/verify', payload: { token } })
  assert.equal(verified.statusCode, 204)
}

test('produção usa Argon2id com memória de 19 MiB', () => {
  assert.deepEqual(PRODUCTION_ARGON, { memorySize: 19456, iterations: 2, parallelism: 1 })
})

test('cadastro, verificação, sessão, exportação e isolamento entre usuários', async () => {
  const { app, mailer } = await setup()
  assert.equal((await app.inject({ method: 'GET', url: '/v1/health/live' })).json().status, 'live')
  assert.equal((await app.inject({ method: 'GET', url: '/v1/health/ready' })).json().status, 'ready')

  const invalid = await app.inject({ method: 'POST', url: '/v1/auth/register', payload: { email: 'ruim', senha: 'curta', nome: '' } })
  assert.equal(invalid.statusCode, 400)
  assert.equal(invalid.json().code, 'validation')

  await verifiedUser(app, mailer)
  const again = await app.inject({ method: 'POST', url: '/v1/auth/register', payload: { email: 'ada@example.com', senha: 'senha-segura', nome: 'Ada' } })
  assert.equal(again.statusCode, 202)
  assert.equal(mailer.messages.length, 1)

  const early = await app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'bruno@example.com', senha: 'senha-segura', nomeDispositivo: 'PC' } })
  await app.inject({ method: 'POST', url: '/v1/auth/register', payload: { email: 'bruno@example.com', senha: 'senha-segura', nome: 'Bruno' } })
  const before = await app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'bruno@example.com', senha: 'senha-segura', nomeDispositivo: 'PC' } })
  assert.equal(before.statusCode, 403)

  const login = await app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'Ada@Example.com', senha: 'senha-segura', nomeDispositivo: 'PC da sala' } })
  assert.equal(login.statusCode, 200)
  const ada = login.json()
  assert.equal(ada.expiresIn, 900)

  const me = await app.inject({ method: 'PATCH', url: '/v1/me', headers: { authorization: `Bearer ${ada.accessToken}` }, payload: { nome: 'Ada Lovelace', preferencias: { autoplay: true } } })
  assert.equal(me.json().nome, 'Ada Lovelace')
  assert.equal(me.json().preferencias.autoplay, true)

  const denied = await app.inject({ method: 'PATCH', url: '/v1/me', headers: { authorization: `Bearer ${ada.accessToken}` }, payload: { preferencias: { tituloAssistido: 'segredo' } } })
  assert.equal(denied.statusCode, 400)

  const refreshed = await app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken: ada.refreshToken } })
  assert.equal(refreshed.statusCode, 200)
  const replay = await app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken: ada.refreshToken } })
  assert.equal(replay.statusCode, 401)
  const still = await app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${refreshed.json().accessToken}` } })
  assert.equal(still.statusCode, 200)

  const sessions = await app.inject({ method: 'GET', url: '/v1/sessions', headers: { authorization: `Bearer ${refreshed.json().accessToken}` } })
  assert.equal(sessions.json().sessions.length, 1)
  const exported = await app.inject({ method: 'POST', url: '/v1/privacy/export', headers: { authorization: `Bearer ${refreshed.json().accessToken}` } })
  assert.equal(exported.statusCode, 202)

  await verifiedUser(app, mailer, 'bruno@example.com')
  const brunoLogin = await app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'bruno@example.com', senha: 'senha-segura', nomeDispositivo: 'Notebook' } })
  const stolen = await app.inject({
    method: 'GET',
    url: `/v1/privacy/export/${exported.json().id}`,
    headers: { authorization: `Bearer ${brunoLogin.json().accessToken}` }
  })
  assert.equal(stolen.statusCode, 404)
  const own = await app.inject({
    method: 'GET',
    url: `/v1/privacy/export/${exported.json().id}`,
    headers: { authorization: `Bearer ${refreshed.json().accessToken}` }
  })
  assert.equal(own.json().download.usuario.email, 'ada@example.com')

  const removed = await app.inject({
    method: 'DELETE',
    url: '/v1/me',
    headers: { authorization: `Bearer ${brunoLogin.json().accessToken}` },
    payload: { senha: 'senha-segura' }
  })
  assert.equal(removed.statusCode, 202)
  assert.ok(removed.json().protocol)
  const gone = await app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${brunoLogin.json().accessToken}` } })
  assert.equal(gone.statusCode, 401)
  await app.close()
})

test('recuperação revoga sessões e reutilização tardia encerra a família', async () => {
  const { app, mailer, db } = await setup()
  await verifiedUser(app, mailer)
  const login = await app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'ada@example.com', senha: 'senha-segura', nomeDispositivo: 'PC' } })
  const forgot = await app.inject({ method: 'POST', url: '/v1/auth/forgot', payload: { email: 'ninguem@example.com' } })
  assert.equal(forgot.statusCode, 202)
  await app.inject({ method: 'POST', url: '/v1/auth/forgot', payload: { email: 'ada@example.com' } })
  const token = mailer.messages.at(-1).text.split(': ').pop()
  const reset = await app.inject({ method: 'POST', url: '/v1/auth/reset', payload: { token, novaSenha: 'senha-nova-123' } })
  assert.equal(reset.statusCode, 204)
  const old = await app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken: login.json().refreshToken } })
  assert.equal(old.statusCode, 401)
  const next = await app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'ada@example.com', senha: 'senha-nova-123', nomeDispositivo: 'PC' } })
  assert.equal(next.statusCode, 200)
  const rotated = await app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken: next.json().refreshToken } })
  await db.query(`UPDATE consumed_refresh SET consumed_at = now() - interval '1 minute'`)
  const reused = await app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken: next.json().refreshToken } })
  assert.equal(reused.statusCode, 401)
  const dead = await app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken: rotated.json().refreshToken } })
  assert.equal(dead.statusCode, 401)
  const logout = await app.inject({ method: 'POST', url: '/v1/auth/logout', payload: { refreshToken: 'ausente' } })
  assert.equal(logout.statusCode, 204)
  await app.close()
})
