import pg from 'pg'
import { buildApp } from './app.js'
import { PRODUCTION_ARGON } from './crypto.js'
import { createProductionMailer } from './mailer.js'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  console.error('DATABASE_URL ausente')
  process.exit(1)
}
if (!process.env.TOKEN_SECRET || process.env.TOKEN_SECRET.length < 32) {
  console.error('TOKEN_SECRET ausente ou curto demais')
  process.exit(1)
}

const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 })
const db = {
  query: (text, params) => pool.query(text, params),
  exec: (text) => pool.query(text)
}

const migratorUrl = process.env.DATABASE_MIGRATOR_URL || databaseUrl
const migrator = new pg.Pool({ connectionString: migratorUrl, max: 1 })
const migratorDb = {
  query: (text, params) => migrator.query(text, params),
  exec: (text) => migrator.query(text)
}

const { migrate } = await import('./migrate.js')
await migrate(migratorDb)
await migrator.end()

const mailer = process.env.SMTP_URL
  ? createProductionMailer({
    url: process.env.SMTP_URL,
    from: process.env.MAIL_FROM || 'Lumus <nao-responda@localhost>'
  })
  : { async send() { return undefined } }

const app = await buildApp({
  db,
  mailer,
  tokenSecret: process.env.TOKEN_SECRET,
  argon: PRODUCTION_ARGON,
  logger: {
    level: 'info',
    redact: ['req.headers.authorization', 'req.body.senha', 'req.body.novaSenha', 'req.body.token', 'req.body.refreshToken']
  },
  runMigrations: false
})

const port = Number(process.env.PORT || 18731)
const host = process.env.BIND_HOST || '127.0.0.1'
await app.listen({ port, host })
console.log(`lumus-api ouvindo em http://${host}:${port}`)
