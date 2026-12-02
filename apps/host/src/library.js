import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

const MEDIA = new Set(['.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v', '.ogv'])

export function openLibrary(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`
    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      profile TEXT NOT NULL,
      media_key TEXT NOT NULL,
      name TEXT NOT NULL,
      path TEXT NOT NULL,
      size INTEGER,
      modified INTEGER,
      favorite INTEGER NOT NULL DEFAULT 0,
      UNIQUE(profile, media_key)
    );
    CREATE TABLE IF NOT EXISTS progress (
      profile TEXT NOT NULL,
      ref TEXT NOT NULL,
      position REAL NOT NULL,
      duration REAL,
      PRIMARY KEY(profile, ref)
    );
    CREATE TABLE IF NOT EXISTS addons (
      id TEXT PRIMARY KEY,
      profile TEXT NOT NULL,
      addon_key TEXT NOT NULL,
      name TEXT NOT NULL,
      manifest_url TEXT NOT NULL,
      manifest_json TEXT NOT NULL,
      UNIQUE(profile, addon_key)
    );
    CREATE TABLE IF NOT EXISTS settings (
      profile TEXT PRIMARY KEY,
      json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS vault (
      profile TEXT PRIMARY KEY,
      refresh_protected TEXT
    );
  `)
  return {
    listItems(profile = 'local') {
      return db.prepare('SELECT id, media_key AS key, name, path, size, modified AS lastModified, favorite FROM items WHERE profile = ? ORDER BY name').all(profile)
    },
    importFiles(files, profile = 'local', allowPrefix = '') {
      const insert = db.prepare(`INSERT INTO items (id, profile, media_key, name, path, size, modified)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(profile, media_key) DO NOTHING`)
      const added = []
      for (const file of files) {
        const resolved = path.resolve(file.path)
        if (allowPrefix && !isInside(allowPrefix, resolved)) continue
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) continue
        const stat = fs.statSync(resolved)
        const key = [resolved, stat.size, Math.trunc(stat.mtimeMs)].join('|')
        const id = crypto.randomUUID()
        const result = insert.run(id, profile, key, path.basename(resolved), resolved, stat.size, Math.trunc(stat.mtimeMs))
        if (result.changes) added.push(id)
      }
      return { added: added.length, items: this.listItems(profile) }
    },
    removeItem(id, profile = 'local') {
      const row = db.prepare('SELECT path FROM items WHERE id = ? AND profile = ?').get(id, profile)
      db.prepare('DELETE FROM items WHERE id = ? AND profile = ?').run(id, profile)
      return { removed: Boolean(row), path: row?.path || '' }
    },
    getItem(id, profile = 'local') {
      return db.prepare('SELECT * FROM items WHERE id = ? AND profile = ?').get(id, profile)
    },
    setFavorite(id, favorite, profile = 'local') {
      db.prepare('UPDATE items SET favorite = ? WHERE id = ? AND profile = ?').run(favorite ? 1 : 0, id, profile)
    },
    saveProgress(ref, position, duration, profile = 'local') {
      db.prepare(`INSERT INTO progress (profile, ref, position, duration) VALUES (?, ?, ?, ?)
        ON CONFLICT(profile, ref) DO UPDATE SET position = excluded.position, duration = excluded.duration`).run(profile, ref, position, duration ?? null)
    },
    getProgress(ref, profile = 'local') {
      return db.prepare('SELECT position, duration FROM progress WHERE profile = ? AND ref = ?').get(profile, ref) || null
    },
    listAddons(profile = 'local') {
      return db.prepare('SELECT id, addon_key AS key, name, manifest_url AS manifestUrl, manifest_json AS manifestJson FROM addons WHERE profile = ?').all(profile)
        .map((row) => ({ ...row, manifest: JSON.parse(row.manifestJson) }))
    },
    saveAddon(manifest, manifestUrl, profile = 'local') {
      const key = `${manifest.id}|${manifest.base}`
      db.prepare(`INSERT INTO addons (id, profile, addon_key, name, manifest_url, manifest_json) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(profile, addon_key) DO UPDATE SET name = excluded.name, manifest_url = excluded.manifest_url, manifest_json = excluded.manifest_json`)
        .run(crypto.randomUUID(), profile, key, manifest.name, manifestUrl, JSON.stringify(manifest))
      return this.listAddons(profile)
    },
    removeAddon(id, profile = 'local') {
      db.prepare('DELETE FROM addons WHERE id = ? AND profile = ?').run(id, profile)
    },
    readSettings(profile = 'local') {
      const row = db.prepare('SELECT json FROM settings WHERE profile = ?').get(profile)
      return row ? JSON.parse(row.json) : { autoplay: false, consultasExternas: true }
    },
    writeSettings(settings, profile = 'local') {
      db.prepare('INSERT INTO settings (profile, json) VALUES (?, ?) ON CONFLICT(profile) DO UPDATE SET json = excluded.json').run(profile, JSON.stringify(settings))
    },
    importGranted(paths, options = {}) {
      const limit = options.limit ?? 10000
      const collected = collectGranted(paths, limit, options.kind !== 'files')
      const imported = this.importFiles(collected.files.map((file) => ({ path: file })), options.profile || 'local', '')
      return {
        added: imported.added,
        skipped: collected.skipped,
        errors: collected.errors,
        items: imported.items.map(publicItem)
      }
    },
    grantConsent(at = new Date().toISOString(), profile = 'local') {
      const settings = this.readSettings(profile)
      settings.p2pConsentAt = at
      this.writeSettings(settings, profile)
      return { at }
    },
    revokeConsent(profile = 'local') {
      const settings = this.readSettings(profile)
      delete settings.p2pConsentAt
      this.writeSettings(settings, profile)
    },
    close() {
      db.close()
    }
  }
}

function publicItem(item) {
  return { id: item.id, key: item.key, name: item.name, size: item.size, lastModified: item.lastModified, favorite: item.favorite }
}

function isMedia(file) {
  return MEDIA.has(path.extname(file).toLowerCase())
}

function collectGranted(paths, limit, recurse = true) {
  const files = []
  const errors = []
  const seen = new Set()
  let skipped = 0
  for (const input of paths) {
    if (typeof input !== 'string' || !input) {
      errors.push({ code: 'missing' })
      continue
    }
    if (!fs.existsSync(input)) {
      errors.push({ code: 'missing' })
      continue
    }
    let root
    try {
      root = fs.realpathSync(input)
    } catch (error) {
      errors.push({ code: error.code === 'EACCES' || error.code === 'EPERM' ? 'denied' : 'missing' })
      continue
    }
    const pending = [root]
    while (pending.length) {
      const current = pending.pop()
      let stat
      try {
        stat = fs.lstatSync(current)
      } catch {
        errors.push({ code: 'denied' })
        continue
      }
      if (stat.isSymbolicLink()) continue
      let real
      try {
        real = fs.realpathSync(current)
      } catch {
        errors.push({ code: 'denied' })
        continue
      }
      if (!isInside(root, real)) {
        errors.push({ code: 'denied' })
        continue
      }
      if (seen.has(real)) continue
      seen.add(real)
      const directory = stat.isDirectory() || fs.statSync(real).isDirectory()
      if (directory && !recurse && current !== root) continue
      if (directory && !recurse) {
        errors.push({ code: 'denied' })
        continue
      }
      if (directory) {
        let entries
        try {
          entries = fs.readdirSync(real, { withFileTypes: true })
        } catch {
          errors.push({ code: 'denied' })
          continue
        }
        for (const entry of entries) {
          const full = path.join(real, entry.name)
          if (entry.isSymbolicLink()) {
            let linked
            try {
              linked = fs.realpathSync(full)
            } catch {
              errors.push({ code: 'denied' })
              continue
            }
            if (!isInside(root, linked)) {
              errors.push({ code: 'denied' })
              continue
            }
            pending.push(linked)
            continue
          }
          pending.push(full)
        }
        continue
      }
      if (!isMedia(real)) {
        skipped += 1
        continue
      }
      if (files.length >= limit) {
        skipped += 1
        continue
      }
      files.push(real)
    }
  }
  return { files, errors, skipped }
}

function isInside(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target))
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}
