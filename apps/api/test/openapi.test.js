import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { buildApp } from '../src/app.js'

test('OpenAPI 3.1 cobre as rotas publicadas', async () => {
  const spec = JSON.parse(fs.readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'))
  assert.equal(spec.openapi, '3.1.0')
  const pg = new PGlite()
  const app = await buildApp({
    db: { query: (text, params = []) => pg.query(text, params), exec: (text) => pg.exec(text) },
    tokenSecret: 'test-secret-test-secret-test-secret-32',
    argon: { memorySize: 256, iterations: 1, parallelism: 1 },
    runMigrations: true
  })
  for (const [route, methods] of Object.entries(spec.paths)) {
    for (const method of Object.keys(methods)) {
      const url = route.replace('{id}', '00000000-0000-0000-0000-000000000000')
      const res = await app.inject({ method: method.toUpperCase(), url, payload: method === 'post' || method === 'patch' || method === 'delete' ? {} : undefined })
      assert.notEqual(res.statusCode, 404, `${method.toUpperCase()} ${route}`)
    }
  }
  await app.close()
})
