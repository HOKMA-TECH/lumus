import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export async function migrate(db, dir = new URL('../migrations/', import.meta.url)) {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`)
  const folder = typeof dir === 'string' ? dir : fileURLToPath(dir)
  const files = fs.readdirSync(folder).filter((name) => name.endsWith('.sql')).sort()
  for (const file of files) {
    const { rows } = await db.query('SELECT 1 FROM schema_migrations WHERE id = $1', [file])
    if (rows.length) continue
    const sql = fs.readFileSync(path.join(folder, file), 'utf8')
    const statements = sql
      .split(/;\s*\n/)
      .map((part) => part.trim())
      .filter(Boolean)
    for (const statement of statements) {
      if (statement.startsWith('GRANT ')) {
        try {
          await db.exec(statement)
        } catch (error) {
          if (!/lumus_app|does not exist/.test(String(error.message))) throw error
        }
        continue
      }
      await db.exec(statement.endsWith(';') ? statement : `${statement};`)
    }
    await db.query('INSERT INTO schema_migrations (id) VALUES ($1)', [file])
  }
}
