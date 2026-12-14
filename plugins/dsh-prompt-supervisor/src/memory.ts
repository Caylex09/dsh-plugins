import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { route } from './model'
import { oneOff, safe } from './prompts'

export const kinds = [
  'preference',
  'project',
  'decision',
  'failure',
  'strategy',
  'correction',
  'temporary',
] as const
const required = (n: number) => safe(n).refine((v) => v.trim().length > 0)
export const entry = z.strictObject({
  key: required(60),
  text: required(350),
  type: z.enum(kinds),
  scope: z.enum(['global', 'project', 'session']),
  confirmed: z.boolean(),
})
const record = entry.extend({
  id: z.uuid(),
  source: z.enum(['user', 'model', 'import', 'feedback']),
  created: z.number(),
  updated: z.number(),
  lastUsed: z.number(),
  expires: z.number(),
  confidence: z.number().min(0).max(1),
})
export type Memory = z.infer<typeof record>
export const feedback = z.enum(['accepted', 'edited', 'rejected', 'undo', 'passed', 'failed'])
const schema = z.strictObject({
  version: z.literal(2),
  items: z.array(record).max(300),
  history: z.array(z.strictObject({ at: z.number(), action: feedback })).max(100),
})
type Data = z.infer<typeof schema>
export function migrate(raw: unknown): Data {
  const old = z
    .object({
      version: z.literal(1),
      items: z.array(record.extend({ lastUsed: z.number().optional() })),
    })
    .safeParse(raw)
  return schema.parse(
    old.success
      ? {
          version: 2,
          items: old.data.items.map((v) => ({ ...v, lastUsed: v.lastUsed ?? 0 })),
          history: [],
        }
      : raw,
  )
}
const norm = (v: string) => v.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
const words = (v: string) =>
  new Set([
    ...(norm(v).match(/[a-z0-9_]{2,}/g) ?? []),
    ...Array.from(norm(v).matchAll(/(?=([\p{Script=Han}]{2}))/gu), (m) => m[1]),
  ])
export function relevant(items: Memory[], query: string, now = Date.now()) {
  const q = words(query)
  return items
    .filter((m) => m.confirmed && (!m.expires || m.expires > now))
    .map((m) => ({ m, score: [...words(m.key + ' ' + m.text)].filter((x) => q.has(x)).length }))
    .filter((i) => i.score > 0)
    .sort((a, b) => b.score - a.score || b.m.updated - a.m.updated)
    .slice(0, 4)
    .map((i) => i.m)
}
export const hash = (s: string) => createHash('sha256').update(s).digest('hex')
export function scopes(cwd: string, sid: string) {
  const project = cwd ? 'p:' + hash(cwd) : 's:' + hash(sid)
  return { project, session: 't:' + hash(project + ' ' + sid), global: 'global' }
}
export const preferences = z.strictObject({
  revision: z.int().nonnegative(),
  mode: z.enum(['off', 'manual', 'auto', 'opt']),
  watch: z.boolean(),
  route: route.optional(),
  rules: safe(400),
})
export type Preferences = z.infer<typeof preferences>
const defaults: Preferences = { revision: 0, mode: 'manual', watch: false, rules: '' }
export class Store {
  private db: DatabaseSync
  constructor(dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(join(dir, 'memory.sqlite'))
    this.db.exec(
      'PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS memory (scope TEXT PRIMARY KEY, body TEXT NOT NULL, backup TEXT NOT NULL)',
    )
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS preferences (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, body TEXT NOT NULL)',
    )
    this.db.prepare('INSERT OR IGNORE INTO preferences VALUES(1,0,?)').run(JSON.stringify(defaults))
  }
  preferences(next?: Preferences): Preferences {
    if (next) {
      const value = preferences.parse({ ...next, revision: next.revision + 1 })
      const result = this.db
        .prepare('UPDATE preferences SET revision=?,body=? WHERE id=1 AND revision=?')
        .run(value.revision, JSON.stringify(value), next.revision)
      if (!result.changes) throw Error('Stale preferences')
      return value
    }
    return preferences.parse(
      JSON.parse(String(this.db.prepare('SELECT body FROM preferences WHERE id=1').get()?.body)),
    )
  }
  close() {
    this.db.close()
  }
  transaction<T>(keys: ReturnType<typeof scopes>, fn: (tx: Transaction) => T, now = Date.now()): T {
    const db = this.db
    db.exec('BEGIN IMMEDIATE')
    try {
      const load = (key: string): Data => {
        const row = db.prepare('SELECT body,backup FROM memory WHERE scope=?').get(key)
        if (!row) return { version: 2, items: [], history: [] }
        try {
          return migrate(JSON.parse(String(row.body)))
        } catch {
          return migrate(JSON.parse(String(row.backup)))
        }
      }
      const tx = new Transaction(
        { global: load(keys.global), project: load(keys.project), session: load(keys.session) },
        now,
      )
      const output = fn(tx)
      for (const scope of Object.keys(keys) as (keyof typeof keys)[]) {
        const body = JSON.stringify(schema.parse(tx.data[scope]))
        db.prepare('INSERT OR REPLACE INTO memory VALUES(?,?,?)').run(keys[scope], body, body)
      }
      db.exec('COMMIT')
      return output
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
}
export class Transaction {
  constructor(
    readonly data: Record<Memory['scope'], Data>,
    private now: number,
  ) {
    for (const d of Object.values(data))
      d.items = d.items.filter((m) => !m.expires || m.expires > now)
  }
  list() {
    return Object.values(this.data).flatMap((d) => d.items)
  }
  remove(id: string, updated: number) {
    const m = this.list().find((m) => m.id === id && m.updated === updated)
    if (!m) throw Error('Refresh stale record')
    const items = this.data[m.scope].items
    items.splice(items.indexOf(m), 1)
    return m
  }
  save(
    value: z.infer<typeof entry>,
    source: Memory['source'] = 'user',
    edit?: { id: string; updated: number },
  ) {
    const v = entry.parse(value)
    if (v.scope === 'global' && v.type !== 'preference')
      throw Error('Only personal preferences can be global')
    if ((oneOff(v.text) || v.type === 'temporary') && v.scope !== 'session')
      throw Error('Use temporary scope')
    if (source === 'model' || source === 'import' || source === 'feedback') v.confirmed = false
    const previous = edit ? this.remove(edit.id, edit.updated) : undefined
    const items = this.data[v.scope].items
    const existing = items.find((m) => norm(m.key) === norm(v.key) || norm(m.text) === norm(v.text))
    if (existing) {
      if (norm(existing.text) === norm(v.text) && !edit) return existing
      throw Error('Edit the existing rule to replace it')
    }
    const item = record.parse({
      ...v,
      id: previous?.id ?? randomUUID(),
      source,
      created: previous?.created ?? this.now,
      updated: Math.max(this.now, (previous?.updated ?? 0) + 1),
      confidence: v.confirmed ? 1 : 0.4,
      lastUsed: 0,
      expires:
        v.scope === 'session' ? this.now + 86400000 : v.confirmed ? 0 : this.now + 30 * 86400000,
    })
    items.push(item)
    return item
  }
  use(query: string) {
    const all = this.list()
    // Confirmed session rules override the same project key, then global defaults.
    const rules = new Map<string, Memory>()
    for (const m of all) if (m.confirmed) rules.set(norm(m.key), m)
    const found = relevant([...rules.values()], query, this.now)
    for (const m of found) m.lastUsed = this.now
    return found
  }
  log(action: z.infer<typeof feedback>) {
    const d = this.data.project
    d.history = [...d.history.slice(-99), { at: this.now, action }]
  }
}
