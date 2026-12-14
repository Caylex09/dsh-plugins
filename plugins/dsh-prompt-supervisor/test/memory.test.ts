import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, afterEach, expect, it } from 'vitest'
import { migrate, Store, scopes } from '../src/memory'

const dir = () => mkdtempSync(join(tmpdir(), 'dsh-unit-'))
let temp = dir(),
  db = new Store(temp)
afterEach(() => {
  db.close()
  rmSync(temp, { recursive: true, force: true })
  temp = dir()
  db = new Store(temp)
})
afterAll(() => {
  db.close()
  rmSync(temp, { recursive: true, force: true })
})
it('stores validated preferences across restarts and rejects stale settings', () => {
  const defaults = db.preferences()
  expect(defaults).toEqual({ mode: 'manual', revision: 0, watch: false, rules: '' })
  const next = db.preferences({
    ...defaults,
    mode: 'auto',
    route: { provider: 'p', model: 'm' },
    rules: 'Be brief',
    watch: true,
  })
  db.close()
  db = new Store(temp)
  expect(db.preferences()).toEqual(next)
  expect(() => db.preferences(defaults)).toThrow()
  expect(() => db.preferences({ ...next, rules: 'password' + '=example' })).toThrow()
  expect(() => db.preferences({ ...next, route: { provider: 'p', model: '' } })).toThrow()
  expect(db.preferences()).toEqual(next)
})
const a = scopes('a', 'first'),
  b = scopes('b', 'other'),
  again = scopes('a', 'later')
const rule = {
  type: 'decision',
  scope: 'project',
  confirmed: true,
  text: '使用 TypeScript 编译代码',
  key: '语言',
} as const
it('persists only confirmed relevant decisions in the project', () => {
  db.transaction(a, (t) => {
    t.save(rule)
    t.save({ ...rule, key: '候选', text: '编译优化' }, 'model')
  })
  db.close()
  db = new Store(temp)
  expect(db.transaction(again, (t) => t.use('编译代码'))).toHaveLength(1)
  expect(db.transaction(b, (t) => t.list())).toHaveLength(0)
  expect(db.transaction(again, (t) => t.use('unrelated'))).toHaveLength(0)
})
it('deduplicates, rejects silent conflicts and stale concurrent edits', () => {
  const item = db.transaction(a, (t) => t.save(rule))
  expect(db.transaction(a, (t) => t.save(rule)).id).toBe(item.id)
  const changed = { ...rule, text: '改为 Rust' }
  expect(() => db.transaction(a, (t) => t.save(changed))).toThrow()
  const second = new Store(temp)
  const next = second.transaction(a, (t) => t.save(changed, 'user', item))
  second.close()
  expect(() => db.transaction(a, (t) => t.remove(item.id, item.updated))).toThrow()
  db.transaction(a, (t) => t.remove(next.id, next.updated))
  expect(db.transaction(a, (t) => t.list())).toEqual([])
})
it('shares only explicit preferences and expires temporary records', () => {
  db.transaction(
    a,
    (t) => {
      t.save({ ...rule, type: 'preference', scope: 'global' })
      t.save({ ...rule, scope: 'session', type: 'temporary' })
    },
    1,
  )
  expect(db.transaction(b, (t) => t.list(), 10)).toHaveLength(1)
  expect(db.transaction(a, (t) => t.list(), 90000000)).toHaveLength(1)
  expect(() =>
    db.transaction(a, (t) => t.save({ ...rule, text: '本次仅这一次不要测试' })),
  ).toThrow()
})
it('migrates and recovers damaged rows, never promotes imported data', () => {
  const row = db.transaction(a, (t) => t.save(rule, 'import'))
  expect(row.confirmed).toBe(false)
  expect(migrate({ version: 1, items: [row] }).items[0].lastUsed).toBe(0)
  const raw = new DatabaseSync(join(temp, 'memory.sqlite'))
  raw.exec("UPDATE memory SET body='broken'")
  raw.close()
  expect(db.transaction(a, (t) => t.list())).toEqual([row])
})
it('feedback is evidence of use, not success', () => {
  db.transaction(a, (t) => {
    t.log('accepted')
    t.log('edited')
    t.log('rejected')
  })
  expect(db.transaction(again, (t) => t.data.project.history.map((h) => h.action))).toEqual([
    'accepted',
    'edited',
    'rejected',
  ])
  expect(db.transaction(a, (t) => t.list())).toEqual([])
})
