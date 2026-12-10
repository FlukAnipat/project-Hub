import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export function createStore(directory) {
  mkdirSync(directory, { recursive: true })
  const db = new DatabaseSync(path.join(directory, 'hub.sqlite'))
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, document TEXT NOT NULL); CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)')
  const list = () => db.prepare('SELECT document FROM projects').all().map(row => JSON.parse(row.document))
  const get = id => {
    const row = db.prepare('SELECT document FROM projects WHERE id = ?').get(id)
    return row ? JSON.parse(row.document) : null
  }
  const save = project => {
    const now = new Date().toISOString()
    const value = { ...project, id: project.id || randomUUID(), createdAt: project.createdAt || now, updatedAt: now }
    db.prepare('INSERT INTO projects (id, document) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET document = excluded.document').run(value.id, JSON.stringify(value))
    return value
  }
  return {
    list, get, save,
    remove: id => db.prepare('DELETE FROM projects WHERE id = ?').run(id),
    initialized: () => !!db.prepare("SELECT value FROM settings WHERE key = 'initialized'").get(),
    markInitialized: () => db.prepare("INSERT OR REPLACE INTO settings VALUES ('initialized', 'true')").run(),
    hasMigration: key => !!db.prepare('SELECT value FROM settings WHERE key = ?').get(key),
    markMigration: key => db.prepare("INSERT OR REPLACE INTO settings VALUES (?, 'true')").run(key),
    close: () => db.close(),
  }
}
